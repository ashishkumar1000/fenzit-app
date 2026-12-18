/**
 * Hook tests for `useApplyOnBehalf` (the on-behalf screen's state/submit
 * orchestration — Story 17-6 D4, Epic 24 manager branch, 23-14 preview +
 * type/balance picker). Behaviour pinned:
 *  - the roster source branches on the caller: admin reads enrolments
 *    (tracked rows only), a manager reads active `team.members` and the
 *    employee-scoped type catalog; a failed roster is an honest error
 *    with reload, never an empty team;
 *  - tracker filtering + defaults (code/phone/avatar);
 *  - target balances load on employee change and re-entry, latest-wins,
 *    quiet failure; picker options strip disabled types, sort, carry the
 *    TARGET's balance caption and disable empty accrual types;
 *  - preview fires only with employee + From, carries the picked type,
 *    renders server rejections verbatim, fails open on transport, drops
 *    stale responses;
 *  - submit gates (employee + From + non-blank reason + non-rejected
 *    preview), one fresh idempotency key per tap, double-tap latch,
 *    role-specific announcement + landing, and the role-aware 404 copy;
 *  - DatePicker params are read once then cleared, and pickers pass the
 *    documented floor/return addresses.
 */
// React 19 no longer warns about state updates after unmount, so the
// unmount-safety tests track the setters directly: any wrapped setter called
// while `trackAfterUnmount` is on is recorded as a post-unmount update.
const mockStateUpdates = {
  trackAfterUnmount: false,
  afterUnmount: [] as unknown[],
};

jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const wrapped = new WeakMap();
  const trackedUseState = (init?: unknown) => {
    const [value, setValue] = actual.useState(init);
    let set = wrapped.get(setValue);
    if (!set) {
      set = (arg: unknown) => {
        if (mockStateUpdates.trackAfterUnmount) {
          mockStateUpdates.afterUnmount.push(arg);
        }
        setValue(arg);
      };
      wrapped.set(setValue, set);
    }
    return [value, set];
  };
  return { ...actual, useState: trackedUseState };
});

let mockProfile: Record<string, unknown> | null = null;
jest.mock("../../profile/useMyProfile", () => ({
  useMyProfileSnapshot: () => mockProfile,
}));

jest.mock("../../../services", () => ({
  attendanceLeaveService: {
    listCompanyLeaveTypes: jest.fn().mockResolvedValue([]),
    listMyLeaveTypes: jest.fn().mockResolvedValue([]),
    getEmployeeBalances: jest.fn().mockResolvedValue([]),
    previewOnBehalf: jest.fn(),
    applyOnBehalf: jest.fn(),
  },
  enrolmentsService: {
    list: jest.fn(),
  },
}));

jest.mock("../me/attendanceAccessStore", () => ({
  useAttendanceAccess: jest.fn(),
  refreshAttendanceAccessNow: jest.fn(),
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AccessibilityInfo } from "react-native";
import { attendanceLeaveService, enrolmentsService } from "../../../services";
import type { ApplyOnBehalfParams } from "../../../navigation/types";
import type {
  LeaveBalanceView,
  LeavePreview,
  LeaveTypeView,
} from "../../../services/resources/attendanceLeave";
import type { ApiError } from "../../../services/api/apiError";
import { refreshAttendanceAccessNow } from "../me/attendanceAccessStore";
import {
  APPLIED_ANNOUNCEMENT_PREFIX,
  EMPLOYEE_NOT_FOUND_MESSAGE,
  EMPLOYEE_NOT_SET_UP_MESSAGE,
  trackedEmployees,
  useApplyOnBehalf,
} from "./useApplyOnBehalf";
import {
  BALANCES_ERROR_MESSAGE,
  GENERIC_ERROR_MESSAGE,
  IDLE_PREVIEW,
  PREVIEW_TRANSPORT_MESSAGE,
  SUBMIT_OFFLINE_MESSAGE,
} from "./useLeaveApply";

const listCompanyLeaveTypes =
  attendanceLeaveService.listCompanyLeaveTypes as jest.Mock;
const listMyLeaveTypes = attendanceLeaveService.listMyLeaveTypes as jest.Mock;
const getEmployeeBalances =
  attendanceLeaveService.getEmployeeBalances as jest.Mock;
const previewOnBehalf = attendanceLeaveService.previewOnBehalf as jest.Mock;
const applyOnBehalf = attendanceLeaveService.applyOnBehalf as jest.Mock;
const listEnrolments = enrolmentsService.list as jest.Mock;
const refreshAccessNow = refreshAttendanceAccessNow as jest.Mock;

type Nav = {
  navigate: jest.Mock;
  setParams: jest.Mock;
  goBack: jest.Mock;
  isFocused: jest.Mock;
  addListener: jest.Mock;
  listeners: Record<string, Array<() => void>>;
};

function makeNavigation(): Nav {
  const listeners: Record<string, Array<() => void>> = {};
  return {
    navigate: jest.fn(),
    setParams: jest.fn(),
    goBack: jest.fn(),
    isFocused: jest.fn(() => true),
    listeners,
    addListener: jest.fn((event: string, cb: () => void) => {
      (listeners[event] ??= []).push(cb);
      return jest.fn();
    }),
  };
}

type Route = { params?: ApplyOnBehalfParams };
type Hook = ReturnType<typeof useApplyOnBehalf>;
let latest: Hook;

function Probe({ navigation, route }: { navigation: Nav; route: Route }) {
  latest = useApplyOnBehalf({
    navigation: navigation as never,
    route: route as never,
  });
  return null;
}

async function flush(n = 6) {
  await act(async () => {
    for (let i = 0; i < n; i++) await Promise.resolve();
  });
}

async function render(
  params: ApplyOnBehalfParams = {},
  nav: Nav = makeNavigation()
): Promise<{
  navigation: Nav;
  renderer: ReactTestRenderer.ReactTestRenderer;
  rerender: (next: Route) => Promise<void>;
}> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(<Probe navigation={nav} route={{ params }} />);
  });
  await flush();
  return {
    navigation: nav,
    renderer,
    async rerender(next) {
      await act(async () => {
        renderer.update(<Probe navigation={nav} route={next} />);
      });
      await flush();
    },
  };
}

function previewOk(workingDays = 1): LeavePreview {
  return {
    ok: true,
    workingDays,
    totalDays: workingDays,
    part: "full_day",
    dates: [],
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function rosterRow(
  employeeId: string,
  employeeName: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    employeeId,
    employeeName,
    employeeCode: "EMP-1",
    phone: "9810000001",
    attendanceStartDate: "2026-09-01",
    officeId: "o1",
    officeName: "HQ",
    attendanceAccess: "active",
    attendanceEnabled: true,
    enabledAt: null,
    onboardedAt: null,
    memberStatus: "active",
    avatarUrl: null,
    ...overrides,
  };
}

function typeRow(
  id: string,
  name: string,
  overrides: Partial<LeaveTypeView> = {}
): LeaveTypeView {
  return {
    id,
    code: null,
    name,
    accrualMode: "monthly",
    accrualDays: 1,
    carryForward: false,
    allowOverBalance: false,
    paid: true,
    enabled: true,
    configurable: true,
    createdAt: "2026-09-01T00:00:00Z",
    updatedAt: "2026-09-01T00:00:00Z",
    ...overrides,
  };
}

function balance(typeId: string, remaining: number): LeaveBalanceView {
  return {
    typeId,
    code: "x",
    name: "x",
    accrualMode: "monthly",
    accrualDays: 1,
    paid: true,
    enabled: true,
    credits: 0,
    accrued: 0,
    carryForward: 0,
    consumed: 0,
    remaining,
  };
}

function apiError(code: string, message: string, status = 422): ApiError {
  return { status, code, message };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockProfile = null;
  previewOnBehalf.mockResolvedValue(previewOk(1));
  applyOnBehalf.mockResolvedValue({
    id: "req-1",
    status: "approved",
  });
  listEnrolments.mockResolvedValue([rosterRow("e1", "Arya")]);
  listCompanyLeaveTypes.mockResolvedValue([]);
  listMyLeaveTypes.mockResolvedValue([]);
  getEmployeeBalances.mockResolvedValue([]);
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  mockProfile = null;
});

describe("trackedEmployees — the picker's D4 projection", () => {
  it("keeps only tracked rows and fills missing identity fields with safe defaults", () => {
    const result = trackedEmployees([
      {
        employeeId: "e1",
        employeeName: "Arya",
        employeeCode: "EMP-1",
        phone: "981",
        officeName: "HQ",
        attendanceStartDate: "2026-09-01",
        avatarUrl: "https://a/1.png",
      },
      {
        employeeId: "e2",
        employeeName: "Ghost",
        officeName: null,
        attendanceStartDate: null,
      },
      {
        employeeId: "e3",
        employeeName: "Suresh",
        employeeCode: null,
        phone: undefined,
        officeName: null,
        attendanceStartDate: "2026-10-01",
      },
    ]);
    expect(result).toEqual([
      {
        employeeId: "e1",
        employeeName: "Arya",
        employeeCode: "EMP-1",
        phone: "981",
        officeName: "HQ",
        avatarUrl: "https://a/1.png",
      },
      {
        employeeId: "e3",
        employeeName: "Suresh",
        employeeCode: null,
        phone: "",
        officeName: null,
        avatarUrl: null,
      },
    ]);
  });

  it("an empty roster or all-untracked roster yields an empty picker list", () => {
    expect(trackedEmployees([])).toEqual([]);
    expect(
      trackedEmployees([
        {
          employeeId: "e1",
          employeeName: "Ghost",
          officeName: "HQ",
          attendanceStartDate: null,
        },
      ])
    ).toEqual([]);
  });
});

describe("the roster source branches on the caller", () => {
  it("admin keeps tracked enrolment rows and exposes loading/error/reload", async () => {
    const pending = deferred<unknown[]>();
    listEnrolments.mockReturnValueOnce(pending.promise);
    await render();
    expect(latest.isAdmin).toBe(true);
    expect(latest.rosterLoading).toBe(true);
    expect(latest.roster).toEqual([]);

    await act(async () => {
      pending.resolve([
        rosterRow("e1", "Arya"),
        rosterRow("e2", "Ghost", { attendanceStartDate: null }),
      ]);
      await Promise.resolve();
    });
    await flush();
    expect(latest.rosterLoading).toBe(false);
    expect(latest.roster.map((r) => r.employeeId)).toEqual(["e1"]);
    expect(latest.rosterError).toBe(false);
  });

  it("a failed admin roster is an honest error, and reloadRoster recovers", async () => {
    listEnrolments.mockRejectedValueOnce(new Error("network"));
    await render();
    expect(latest.rosterError).toBe(true);
    expect(latest.roster).toEqual([]);
    expect(latest.rosterLoading).toBe(false);

    listEnrolments.mockResolvedValueOnce([rosterRow("e1", "Arya")]);
    act(() => {
      latest.reloadRoster();
    });
    expect(latest.rosterLoading).toBe(true);
    await flush();
    expect(latest.rosterError).toBe(false);
    expect(latest.roster.map((r) => r.employeeName)).toEqual(["Arya"]);
  });

  it("a manager reads ACTIVE team.members and the employee-scoped catalog only", async () => {
    mockProfile = {
      id: "u-mgr",
      role: "employee",
      team: {
        members: [
          {
            userId: "u1",
            name: "  Priya Reddy  ",
            employeeCode: "EMP-4",
            status: "active",
            avatarUrl: "https://a/p.png",
          },
          {
            userId: "u2",
            name: "",
            employeeCode: null,
            status: "active",
            avatarUrl: null,
          },
          {
            userId: "u3",
            name: "Gone",
            employeeCode: "EMP-9",
            status: "removed",
            avatarUrl: null,
          },
        ],
      },
    };
    listMyLeaveTypes.mockResolvedValue([typeRow("t1", "Sick")]);
    await render();
    expect(latest.isAdmin).toBe(false);
    expect(listEnrolments).not.toHaveBeenCalled();
    expect(listMyLeaveTypes).toHaveBeenCalled();
    expect(listCompanyLeaveTypes).not.toHaveBeenCalled();
    expect(latest.roster).toEqual([
      {
        employeeId: "u1",
        employeeName: "Priya Reddy",
        employeeCode: "EMP-4",
        phone: "",
        officeName: null,
        avatarUrl: "https://a/p.png",
      },
      {
        employeeId: "u2",
        employeeName: "Team member",
        employeeCode: null,
        phone: "",
        officeName: null,
        avatarUrl: null,
      },
    ]);
  });

  it("a manager with no team members renders an empty roster without an error", async () => {
    mockProfile = { id: "u-mgr", role: "employee", team: undefined };
    await render();
    expect(latest.roster).toEqual([]);
    expect(latest.rosterError).toBe(false);
    expect(latest.rosterLoading).toBe(false);
  });
});

describe("picked employee + picker state", () => {
  it("a deep-link employeeId+employeeName seeds the pick without opening the picker", async () => {
    await render({
      employeeId: "e1",
      employeeName: "Arya",
      officeName: "HQ",
    });
    expect(latest.employee).toEqual({
      employeeId: "e1",
      employeeName: "Arya",
      officeName: "HQ",
    });
    expect(latest.pickerVisible).toBe(false);
    expect(previewOnBehalf).not.toHaveBeenCalled();
    act(() => {
      latest.closePicker();
    });
    expect(latest.pickerVisible).toBe(false);
    // Re-opens over the current pick for a Change.
    act(() => {
      latest.reopenPicker();
    });
    expect(latest.pickerVisible).toBe(true);
  });

  it("no deep-link employee opens the picker immediately; a partial param is ignored", async () => {
    await render({ employeeId: "e1" });
    expect(latest.employee).toBeNull();
    expect(latest.pickerVisible).toBe(true);

    await render({ employeeName: "Arya" });
    expect(latest.employee).toBeNull();
  });

  it("onPickEmployee selects from the roster, closes the picker and clears the footer error", async () => {
    applyOnBehalf.mockRejectedValueOnce(apiError("LEAVE_OVERLAP", "Overlap"));
    await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    act(() => {
      latest.setReason("Family");
    });
    act(() => {
      latest.submit();
    });
    await flush();
    expect(latest.footerError).toBe("Overlap");

    await act(async () => {
      latest.onPickEmployee("e1");
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(latest.employee).toEqual({
      employeeId: "e1",
      employeeName: "Arya",
      employeeCode: "EMP-1",
      phone: "9810000001",
      officeName: "HQ",
      avatarUrl: null,
    });
    expect(latest.pickerVisible).toBe(false);
    expect(latest.footerError).toBeNull();

    // A member no longer in the roster clears the selection.
    act(() => {
      latest.onPickEmployee("missing");
    });
    expect(latest.employee).toBeNull();
  });
});

describe("the type picker + target balances (23-14)", () => {
  it("strips disabled types, sorts the catalog and carries the TARGET's balance captions", async () => {
    listCompanyLeaveTypes.mockResolvedValue([
      typeRow("t-annual", "Bereavement", {
        accrualMode: "annual",
        accrualDays: 3,
      }),
      typeRow("t-disabled", "Old", { enabled: false }),
      typeRow("t-monthly", "Earned", {
        accrualMode: "monthly",
        accrualDays: 1,
      }),
      typeRow("t-comp", "Comp-Off", { accrualMode: "none", accrualDays: 0 }),
    ]);
    getEmployeeBalances.mockResolvedValue([
      balance("t-annual", 3),
      balance("t-monthly", 5),
    ]);
    await render({
      employeeId: "e1",
      employeeName: "Arya",
    });
    await flush();
    expect(getEmployeeBalances).toHaveBeenCalledWith("e1");
    expect(latest.leaveTypePickerOptions.map((o) => o.id)).toEqual([
      "t-monthly",
      "t-comp",
      "t-annual",
    ]);
    expect(latest.leaveTypePickerOptions).toEqual([
      {
        id: "t-monthly",
        name: "Earned",
        caption: "5 days left",
        disabled: false,
      },
      {
        id: "t-comp",
        name: "Comp-Off",
        caption: "You approve each request",
        disabled: false,
      },
      {
        id: "t-annual",
        name: "Bereavement",
        caption: "3 days left",
        disabled: false,
      },
    ]);
    expect(latest.selectedTypeId).toBe("t-monthly");
    expect(latest.leaveTypeUnavailable).toBe(false);

    // Picking a valid offered type updates the selection and clears the error.
    applyOnBehalf.mockRejectedValueOnce(apiError("LEAVE_OVERLAP", "Overlap"));
    await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    act(() => {
      latest.setReason("Family");
    });
    act(() => {
      latest.submit();
    });
    await flush();
    await act(async () => {
      latest.pickLeaveType("t-comp");
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(latest.selectedTypeId).toBe("t-comp");
    expect(latest.footerError).toBeNull();

    // Picking an id that is not offered falls back to the first pickable.
    await act(async () => {
      latest.pickLeaveType("missing");
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(latest.selectedTypeId).toBe("t-monthly");
  });

  it("an accrual type with a zero/negative balance is disabled unless allow-over or Comp-Off", async () => {
    listCompanyLeaveTypes.mockResolvedValue([
      typeRow("t-zero", "Earned", { accrualMode: "monthly" }),
      typeRow("t-over", "Advance", {
        accrualMode: "annual",
        allowOverBalance: true,
      }),
      typeRow("t-comp", "Comp-Off", { accrualMode: "none" }),
    ]);
    getEmployeeBalances.mockResolvedValue([
      balance("t-zero", 0),
      balance("t-over", -2),
    ]);
    await render({ employeeId: "e1", employeeName: "Arya" });
    await flush();
    expect(
      latest.leaveTypePickerOptions.map((o) => [o.id, o.disabled, o.caption])
    ).toEqual([
      ["t-zero", true, "0 days left"],
      ["t-comp", false, "You approve each request"],
      ["t-over", false, "Overdrawn by 2"],
    ]);
    // The first PICKABLE type is the default — never the disabled one.
    expect(latest.selectedTypeId).toBe("t-comp");

    act(() => {
      latest.pickLeaveType("t-zero");
    });
    expect(latest.selectedTypeId).toBe("t-comp");
  });

  it("when every offered type is disabled the selection stays null and leaveTypeUnavailable flags", async () => {
    listCompanyLeaveTypes.mockResolvedValue([
      typeRow("t-zero", "Earned", { accrualMode: "monthly" }),
    ]);
    getEmployeeBalances.mockResolvedValue([balance("t-zero", 0)]);
    await render({ employeeId: "e1", employeeName: "Arya" });
    await flush();
    expect(latest.leaveTypePickerOptions[0].disabled).toBe(true);
    expect(latest.selectedTypeId).toBeNull();
    expect(latest.leaveTypeUnavailable).toBe(true);
  });

  it("an empty catalog is untyped (no leaveTypeUnavailable, selection null)", async () => {
    await render({ employeeId: "e1", employeeName: "Arya" });
    await flush();
    expect(latest.leaveTypePickerOptions).toEqual([]);
    expect(latest.selectedTypeId).toBeNull();
    expect(latest.leaveTypeUnavailable).toBe(false);
  });

  it("balances failure is a quiet notice and the focus listener refetches the target's balances", async () => {
    getEmployeeBalances.mockRejectedValueOnce(new Error("down"));
    const { navigation } = await render({
      employeeId: "e1",
      employeeName: "Arya",
    });
    await flush();
    expect(latest.balancesError).toBe(BALANCES_ERROR_MESSAGE);
    expect(latest.balancesLoading).toBe(false);

    getEmployeeBalances.mockResolvedValueOnce([balance("t1", 4)]);
    await act(async () => {
      for (const cb of navigation.listeners.focus ?? []) cb();
    });
    await flush();
    expect(getEmployeeBalances).toHaveBeenLastCalledWith("e1");
    expect(latest.balancesError).toBeNull();
    expect(latest.balances).toEqual([balance("t1", 4)]);
  });

  it("balances latest-wins: a stale response after a newer focus reload is dropped", async () => {
    const first = deferred<LeaveBalanceView[]>();
    getEmployeeBalances.mockReturnValueOnce(first.promise);
    const { navigation } = await render({
      employeeId: "e1",
      employeeName: "Arya",
    });
    const second = deferred<LeaveBalanceView[]>();
    getEmployeeBalances.mockReturnValueOnce(second.promise);
    await act(async () => {
      for (const cb of navigation.listeners.focus ?? []) cb();
    });
    await act(async () => {
      second.resolve([balance("t1", 9)]);
      await Promise.resolve();
    });
    await flush();
    expect(latest.balances).toEqual([balance("t1", 9)]);
    await act(async () => {
      first.resolve([balance("t1", 1)]);
      await Promise.resolve();
    });
    await flush();
    expect(latest.balances).toEqual([balance("t1", 9)]);
  });

  it("clearing the employee clears balances and error without a fetch", async () => {
    getEmployeeBalances.mockRejectedValueOnce(new Error("down"));
    await render({ employeeId: "e1", employeeName: "Arya" });
    await flush();
    expect(latest.balancesError).toBe(BALANCES_ERROR_MESSAGE);
    const callsBefore = getEmployeeBalances.mock.calls.length;
    act(() => {
      latest.onPickEmployee("missing");
    });
    await flush();
    expect(latest.employee).toBeNull();
    expect(latest.balances).toEqual([]);
    expect(latest.balancesError).toBeNull();
    expect(latest.balancesLoading).toBe(false);
    expect(getEmployeeBalances.mock.calls.length).toBe(callsBefore);
  });

  it("type picker visibility opens and closes", async () => {
    await render({ employeeId: "e1", employeeName: "Arya" });
    expect(latest.typePickerVisible).toBe(false);
    act(() => latest.openTypePicker());
    expect(latest.typePickerVisible).toBe(true);
    act(() => latest.closeTypePicker());
    expect(latest.typePickerVisible).toBe(false);
  });

  it.each(["resolve", "reject"] as const)(
    "a mount-time balances fetch settling (%s) after unmount does not update state",
    async (outcome) => {
      const errorSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {});
      try {
        const pending = deferred<LeaveBalanceView[]>();
        getEmployeeBalances.mockReturnValueOnce(pending.promise);
        const { renderer } = await render({
          employeeId: "e1",
          employeeName: "Arya",
        });
        expect(getEmployeeBalances).toHaveBeenCalledTimes(1);
        act(() => {
          renderer.unmount();
        });
        mockStateUpdates.trackAfterUnmount = true;
        if (outcome === "resolve") pending.resolve([balance("t1", 3)]);
        else pending.reject(new Error("late"));
        await flush();
        expect(mockStateUpdates.afterUnmount).toEqual([]);
        expect(errorSpy).not.toHaveBeenCalled();
      } finally {
        mockStateUpdates.trackAfterUnmount = false;
        mockStateUpdates.afterUnmount.length = 0;
        errorSpy.mockRestore();
      }
    }
  );
});

describe("the live preview (23-14)", () => {
  it("stays idle without an employee or without From", async () => {
    await render();
    expect(latest.preview).toEqual(IDLE_PREVIEW);
    expect(previewOnBehalf).not.toHaveBeenCalled();

    await render({ employeeId: "e1", employeeName: "Arya" });
    expect(previewOnBehalf).not.toHaveBeenCalled();
  });

  it("fires with the picked employee, normalized dates and the selected type", async () => {
    listCompanyLeaveTypes.mockResolvedValue([typeRow("t-sick", "Sick")]);
    getEmployeeBalances.mockResolvedValue([balance("t-sick", 5)]);
    const { rerender } = await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    expect(previewOnBehalf).toHaveBeenLastCalledWith({
      employeeId: "e1",
      startDate: "2026-10-05",
      leaveTypeId: "t-sick",
    });
    expect(latest.preview).toEqual({
      status: "ok",
      workingDays: 1,
      message: null,
    });

    // A range includes endDate and invalidates the older request.
    await rerender({
      params: {
        employeeId: "e1",
        employeeName: "Arya",
        pickedDate: "2026-10-09",
        context: "to",
      },
    });
    await flush();
    expect(previewOnBehalf).toHaveBeenLastCalledWith({
      employeeId: "e1",
      startDate: "2026-10-05",
      endDate: "2026-10-09",
      leaveTypeId: "t-sick",
    });
  });

  it("an ok:false verdict renders the server message verbatim and never refreshes access", async () => {
    previewOnBehalf.mockResolvedValueOnce({
      ok: false,
      errorCode: "ATTENDANCE_NOT_TRACKED",
      message: "Attendance is not tracked for this employee",
    });
    await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    expect(latest.preview).toEqual({
      status: "rejected",
      workingDays: null,
      message: "Attendance is not tracked for this employee",
    });
    expect(refreshAccessNow).not.toHaveBeenCalled();
  });

  it("a transport failure renders the neutral transport line and fails open (submit still posts)", async () => {
    previewOnBehalf.mockRejectedValueOnce(new Error("offline"));
    await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    expect(latest.preview).toEqual({
      status: "transport",
      workingDays: null,
      message: PREVIEW_TRANSPORT_MESSAGE,
    });
    act(() => latest.setReason("Family event"));
    expect(latest.canSubmit).toBe(true);
    act(() => latest.submit());
    await flush();
    expect(applyOnBehalf).toHaveBeenCalledWith(
      { employeeId: "e1", startDate: "2026-10-05", reason: "Family event" },
      expect.any(String)
    );
  });

  it("drops a stale preview response (latest-wins) and dims the previous count in flight", async () => {
    const first = deferred<LeavePreview>();
    previewOnBehalf.mockReturnValueOnce(first.promise);
    const { rerender } = await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    expect(latest.preview.status).toBe("loading");
    await act(async () => {
      first.resolve(previewOk(2));
      await Promise.resolve();
    });
    await flush();
    expect(latest.preview).toEqual({
      status: "ok",
      workingDays: 2,
      message: null,
    });

    // A newer date starts a second preview while the first is... no, now
    // start two overlapping requests via two date changes.
    const second = deferred<LeavePreview>();
    const third = deferred<LeavePreview>();
    previewOnBehalf
      .mockReturnValueOnce(second.promise)
      .mockReturnValueOnce(third.promise);
    await rerender({
      params: { pickedDate: "2026-10-06", context: "from" },
    });
    // In-flight keeps the previous count visible, dimmed in place.
    expect(latest.preview).toEqual({
      status: "loading",
      workingDays: 2,
      message: null,
    });
    await rerender({
      params: { pickedDate: "2026-10-07", context: "from" },
    });
    expect(previewOnBehalf).toHaveBeenCalledTimes(3);
    await act(async () => {
      third.resolve(previewOk(4));
      await Promise.resolve();
    });
    await flush();
    expect(latest.preview).toEqual({
      status: "ok",
      workingDays: 4,
      message: null,
    });
    // The older window's response arrives late — dropped, never 99.
    await act(async () => {
      second.resolve(previewOk(99));
      await Promise.resolve();
    });
    await flush();
    expect(latest.preview).toEqual({
      status: "ok",
      workingDays: 4,
      message: null,
    });
  });
});

describe("submit + error table (D4)", () => {
  async function ready(params: ApplyOnBehalfParams = {}) {
    const ctx = await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
      ...params,
    });
    await flush();
    act(() => {
      latest.setReason("  Family event  ");
    });
    return ctx;
  }

  it("gates on picked employee + From + non-blank reason + non-rejected preview", async () => {
    await render();
    act(() => latest.submit());
    expect(applyOnBehalf).not.toHaveBeenCalled();

    await ready();
    expect(latest.canSubmit).toBe(true);
    previewOnBehalf.mockResolvedValueOnce({
      ok: false,
      errorCode: "LEAVE_INSUFFICIENT_BALANCE",
      message: "Not enough balance",
    });
    const ctx = await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    act(() => latest.setReason("Family event"));
    expect(latest.preview.status).toBe("rejected");
    expect(latest.canSubmit).toBe(false);
    act(() => latest.submit());
    expect(applyOnBehalf).not.toHaveBeenCalled();
    expect(ctx.navigation.navigate).not.toHaveBeenCalled();
  });

  it("admin success announces and lands on OwnerLeave requests/all with a fresh key + picked type", async () => {
    listCompanyLeaveTypes.mockResolvedValue([typeRow("t-sick", "Sick")]);
    getEmployeeBalances.mockResolvedValue([balance("t-sick", 5)]);
    const ctx = await ready();
    act(() => latest.submit());
    latest.submit(); // double-tap while in flight
    await flush();
    expect(applyOnBehalf).toHaveBeenCalledTimes(1);
    const [body, key] = applyOnBehalf.mock.calls[0];
    expect(body).toEqual({
      employeeId: "e1",
      startDate: "2026-10-05",
      leaveTypeId: "t-sick",
      reason: "Family event",
    });
    expect(typeof key).toBe("string");
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      `${APPLIED_ANNOUNCEMENT_PREFIX} Arya`
    );
    expect(ctx.navigation.navigate).toHaveBeenCalledWith("OwnerLeave", {
      tab: "requests",
      filter: "all",
    });
  });

  it("manager success announces the waiting-for-approval line and lands on Your team Leave", async () => {
    mockProfile = {
      id: "u-mgr",
      role: "employee",
      team: {
        members: [
          {
            userId: "u1",
            name: "Priya",
            employeeCode: "EMP-4",
            status: "active",
            avatarUrl: null,
          },
        ],
      },
    };
    const ctx = await render();
    await flush();
    act(() => latest.onPickEmployee("u1"));
    await flush();
    await ctx.rerender({
      params: { pickedDate: "2026-10-05", context: "from" },
    });
    await flush();
    act(() => latest.setReason("Family event"));
    act(() => latest.submit());
    await flush();
    expect(applyOnBehalf).toHaveBeenCalledWith(
      { employeeId: "u1", startDate: "2026-10-05", reason: "Family event" },
      expect.any(String)
    );
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      `${APPLIED_ANNOUNCEMENT_PREFIX} Priya. It's waiting for approval.`
    );
    expect(ctx.navigation.navigate).toHaveBeenCalledWith("YourTeam", {
      segment: "leave",
    });
  });

  it("a measured employee-not-found 404 is role-aware (admin vs manager)", async () => {
    applyOnBehalf.mockRejectedValueOnce(
      apiError("ATTENDANCE_EMPLOYEE_NOT_FOUND", "Employee not found", 404)
    );
    await ready();
    act(() => latest.submit());
    await flush();
    expect(latest.footerError).toBe(EMPLOYEE_NOT_FOUND_MESSAGE);

    mockProfile = {
      id: "u-mgr",
      role: "employee",
      team: {
        members: [
          {
            userId: "u1",
            name: "Priya",
            employeeCode: "EMP-4",
            status: "active",
            avatarUrl: null,
          },
        ],
      },
    };
    applyOnBehalf.mockRejectedValueOnce(
      apiError("ATTENDANCE_EMPLOYEE_NOT_FOUND", "Employee not found", 404)
    );
    const ctx = await ready({});
    act(() => latest.submit());
    await flush();
    expect(latest.footerError).toBe(EMPLOYEE_NOT_SET_UP_MESSAGE);
    expect(ctx.navigation.navigate).not.toHaveBeenCalled();
  });

  it("maps offline transport errors to the FE line and falls back to the generic line", async () => {
    for (const code of ["NETWORK_ERROR", "TIMEOUT"]) {
      applyOnBehalf.mockRejectedValueOnce(apiError(code, "server text", 0));
      await ready();
      act(() => latest.submit());
      await flush();
      expect(latest.footerError).toBe(SUBMIT_OFFLINE_MESSAGE);
    }
    applyOnBehalf.mockRejectedValueOnce(apiError("UNKNOWN", ""));
    await ready();
    act(() => latest.submit());
    await flush();
    expect(latest.footerError).toBe(GENERIC_ERROR_MESSAGE);

    applyOnBehalf.mockRejectedValueOnce(apiError("LEAVE_OVERLAP", "Overlap"));
    await ready();
    act(() => latest.submit());
    await flush();
    expect(latest.footerError).toBe("Overlap");
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Overlap"
    );
  });

  it("a second tap after settle mints a new idempotency key", async () => {
    await ready();
    act(() => latest.submit());
    await flush();
    act(() => latest.submit());
    await flush();
    expect(applyOnBehalf).toHaveBeenCalledTimes(2);
    expect(applyOnBehalf.mock.calls[0][1]).not.toBe(
      applyOnBehalf.mock.calls[1][1]
    );
  });

  it("unmount mid-flight drops the response (no announce, no navigation)", async () => {
    const pending = deferred<unknown>();
    applyOnBehalf.mockReturnValueOnce(pending.promise);
    const ctx = await ready();
    act(() => latest.submit());
    act(() => ctx.renderer.unmount());
    await act(async () => {
      pending.resolve({ id: "r1" });
      await Promise.resolve();
    });
    await flush();
    expect(ctx.navigation.navigate).not.toHaveBeenCalled();
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });
});

describe("DatePicker params + picker navigation", () => {
  it("reads the return channel once, clears params, and routes from/to contexts", async () => {
    const { navigation, rerender } = await render({
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    expect(latest.from).toBe("2026-10-05");
    expect(navigation.setParams).toHaveBeenCalledWith({
      pickedDate: null,
      context: null,
    });
    // Same signature on a re-render does not re-dispatch or clear again.
    const setParamsCalls = navigation.setParams.mock.calls.length;
    await rerender({
      params: { pickedDate: "2026-10-05", context: "from" },
    });
    expect(navigation.setParams.mock.calls.length).toBe(setParamsCalls);

    await rerender({
      params: { pickedDate: "2026-10-09", context: "to" },
    });
    await flush();
    expect(latest.from).toBe("2026-10-05");
    expect(latest.to).toBe("2026-10-09");

    // Missing pickedDate/context clears the signature guard without setParams.
    const callsBefore = navigation.setParams.mock.calls.length;
    await rerender({ params: { pickedDate: null, context: null } });
    expect(navigation.setParams.mock.calls.length).toBe(callsBefore);
    // Re-picking the same To after params cleared applies again.
    act(() => latest.clearTo());
    expect(latest.to).toBeNull();
    await rerender({
      params: { pickedDate: "2026-10-09", context: "to" },
    });
    expect(latest.to).toBe("2026-10-09");
  });

  it("From opens with today-7 floor and To opens with min = From", async () => {
    jest.useFakeTimers({ now: new Date("2026-10-01T06:00:00.000Z") });
    try {
      const { navigation } = await render({
        pickedDate: "2026-10-05",
        context: "from",
      });
      await flush();
      act(() => latest.openFromPicker());
      expect(navigation.navigate).toHaveBeenCalledWith("DatePicker", {
        title: "Choose start date",
        value: "2026-10-05",
        minDate: "2026-09-24",
        returnTo: "ApplyOnBehalf",
        context: "from",
      });
      act(() => latest.openToPicker());
      expect(navigation.navigate).toHaveBeenCalledWith("DatePicker", {
        title: "Choose end date",
        value: null,
        minDate: "2026-10-05",
        returnTo: "ApplyOnBehalf",
        context: "to",
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it("form transitions update the model state and clear the footer error", async () => {
    applyOnBehalf.mockRejectedValueOnce(apiError("LEAVE_OVERLAP", "Overlap"));
    await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    await act(async () => {
      latest.changePart("first_half");
      latest.setReason("Family");
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    await act(async () => {
      latest.submit();
    });
    await flush();
    expect(latest.footerError).toBe("Overlap");
    expect(latest.part).toBe("first_half");
    await act(async () => {
      latest.clearTo();
      for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    expect(latest.footerError).toBeNull();
    expect(latest.to).toBeNull();
  });

  it("empty catalog sends no leaveTypeId in the preview/submit body", async () => {
    listCompanyLeaveTypes.mockResolvedValue([]);
    const ctx = await render({
      employeeId: "e1",
      employeeName: "Arya",
      pickedDate: "2026-10-05",
      context: "from",
    });
    await flush();
    act(() => latest.setReason("Family"));
    act(() => latest.submit());
    await flush();
    expect(previewOnBehalf).toHaveBeenLastCalledWith({
      employeeId: "e1",
      startDate: "2026-10-05",
    });
    expect(applyOnBehalf.mock.calls[0][0]).toEqual({
      employeeId: "e1",
      startDate: "2026-10-05",
      reason: "Family",
    });
    expect(ctx.navigation.navigate).toHaveBeenCalled();
  });
});

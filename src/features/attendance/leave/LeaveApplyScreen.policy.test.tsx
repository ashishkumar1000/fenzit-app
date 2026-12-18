/**
 * LeaveApplyScreen — the policy sheet + type-picker wiring (not covered by
 * the composition suite): the header ⓘ opens the employee's OWN shift &
 * location rules, fetched lazily on first open (one in-flight at a time,
 * retry re-fetches, a failed refetch keeps the sheet honest with its error
 * line), the info affordance follows the module visibility flag, and the
 * LeaveTypePickerSheet routes select/close straight to the hook.
 */
// React 19 no longer warns about state updates after unmount, so the
// unmount-safety test tracks the setters directly: any wrapped setter called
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

let mockPolicyVisible = true;
jest.mock("../../appModules", () => ({
  useModuleVisible: () => mockPolicyVisible,
}));

jest.mock("./useLeaveApply", () => ({
  useLeaveApply: jest.fn(),
}));

jest.mock("../../../services", () => ({
  attendanceMeService: {
    getSummary: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button, Sheet, Skeleton } from "../../../components/ui";
import { attendanceMeService } from "../../../services";
import type { AttendanceSummary } from "../../../services";
import { AttendanceSummaryView } from "../me/AttendanceSummaryView";
import { useLeaveApply } from "./useLeaveApply";
import LeaveApplyScreen from "./LeaveApplyScreen";
import { LeaveTypePickerSheet } from "./LeaveTypePickerSheet";

const useLeaveApplyMock = useLeaveApply as jest.Mock;
const getSummary = attendanceMeService.getSummary as jest.Mock;

type Hook = ReturnType<typeof useLeaveApply>;

function leaveState(overrides: Partial<Hook> = {}): Hook {
  return {
    today: "2026-10-01",
    from: null,
    to: null,
    part: "full_day",
    reason: "",
    setReason: jest.fn(),
    typeOptions: [{ value: "full_day", label: "Full day" }],
    resetNote: false,
    preview: { status: "idle", workingDays: null, message: null },
    canSubmit: false,
    submitting: false,
    footerError: null,
    changePart: jest.fn(),
    clearTo: jest.fn(),
    openFromPicker: jest.fn(),
    openToPicker: jest.fn(),
    leaveTypePickerOptions: [],
    typesLoading: false,
    leaveTypeUnavailable: false,
    selectedTypeId: null,
    pickLeaveType: jest.fn(),
    typePickerVisible: false,
    openTypePicker: jest.fn(),
    closeTypePicker: jest.fn(),
    balances: [],
    balancesLoading: false,
    balancesError: null,
    submit: jest.fn(),
    ...overrides,
  };
}

const SUMMARY: AttendanceSummary = {
  officeId: "o1",
  officeName: "Hero wala",
  startTime: "09:30",
  endTime: "18:00",
  lateCutOffMinutes: 15,
  weeklyOffDays: [6, 7],
  officeLatitude: 19.076,
  officeLongitude: 72.8777,
  officeRadius: null,
  today: {
    date: "2026-10-01",
    isWeeklyOff: false,
    isHoliday: false,
    holidayName: null,
    isWorkingDay: true,
    leaveState: null,
    leavePart: null,
  },
};

function makeNavigation() {
  return {
    navigate: jest.fn(),
    goBack: jest.fn(),
    setParams: jest.fn(),
    isFocused: jest.fn(() => true),
    addListener: jest.fn(() => jest.fn()),
    canGoBack: jest.fn(() => true),
  };
}

function renderScreen(state: Hook = leaveState()) {
  const navigation = makeNavigation();
  useLeaveApplyMock.mockReturnValue(state);
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <LeaveApplyScreen
        navigation={navigation as never}
        route={{ params: { today: "2026-10-01" } } as never}
      />
    );
  });
  return { root: renderer.root, renderer, navigation };
}

async function flush(n = 6) {
  await act(async () => {
    for (let i = 0; i < n; i++) await Promise.resolve();
  });
}

function infoButton(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAll(
    (n) =>
      n.props.accessibilityLabel === "View attendance rules" &&
      typeof n.props.onPress === "function"
  );
}

function policySheet(root: ReactTestRenderer.ReactTestInstance) {
  return root
    .findAllByType(Sheet)
    .find((s) => s.props.title === "Your attendance rules")!;
}

function texts(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAllByType(Text).map((t) => {
    const c = t.props.children;
    return Array.isArray(c) ? c.join("") : String(c ?? "");
  });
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

beforeEach(() => {
  jest.resetAllMocks();
  mockPolicyVisible = true;
});

describe("the policy affordance visibility (module flag)", () => {
  it("the info action renders when shift_location_policy is visible", () => {
    const { root } = renderScreen();
    expect(infoButton(root)).toHaveLength(1);
  });

  it("the info action is absent when the policy module is hidden", () => {
    mockPolicyVisible = false;
    const { root } = renderScreen();
    expect(infoButton(root)).toHaveLength(0);
  });
});

describe("the policy sheet lazy fetch", () => {
  it("does not fetch until the first open; shows the embedded summary state and caches the result", async () => {
    const pending = deferred<AttendanceSummary>();
    getSummary.mockReturnValueOnce(pending.promise);
    const { root } = renderScreen();

    expect(getSummary).not.toHaveBeenCalled();
    expect(policySheet(root).props.visible).toBe(false);

    act(() => {
      infoButton(root)[0].props.onPress();
    });
    expect(getSummary).toHaveBeenCalledTimes(1);
    expect(policySheet(root).props.visible).toBe(true);
    const view = root.findByType(AttendanceSummaryView);
    expect(view.props.embedded).toBe(true);
    expect(view.props.state.isLoading).toBe(true);
    expect(root.findAllByType(Skeleton).length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      pending.resolve(SUMMARY);
      await Promise.resolve();
    });
    await flush();
    expect(root.findByType(AttendanceSummaryView).props.state).toEqual({
      summary: SUMMARY,
      isLoading: false,
      error: null,
      isStale: false,
    });
    expect(texts(root)).toContain("Hero wala");
    expect(texts(root)).toContain("Office");

    // Closing and reopening reuses the loaded summary (no second GET).
    act(() => {
      policySheet(root).props.onClose();
    });
    expect(policySheet(root).props.visible).toBe(false);
    act(() => {
      infoButton(root)[0].props.onPress();
    });
    expect(policySheet(root).props.visible).toBe(true);
    expect(getSummary).toHaveBeenCalledTimes(1);
    expect(texts(root)).toContain("Hero wala");
  });

  it("a re-open while the first fetch is still in flight does not stack a second GET", async () => {
    const pending = deferred<AttendanceSummary>();
    getSummary.mockReturnValueOnce(pending.promise);
    const { root } = renderScreen();
    act(() => {
      infoButton(root)[0].props.onPress();
    });
    act(() => {
      policySheet(root).props.onClose();
    });
    act(() => {
      infoButton(root)[0].props.onPress();
    });
    expect(getSummary).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(SUMMARY);
      await Promise.resolve();
    });
    await flush();
    expect(texts(root)).toContain("Hero wala");
  });

  it("a failure renders the wire message and Retry re-fetches to success", async () => {
    getSummary.mockRejectedValueOnce({ message: "Rules unavailable" });
    const { root } = renderScreen();
    act(() => {
      infoButton(root)[0].props.onPress();
    });
    await flush();
    const view = root.findByType(AttendanceSummaryView);
    expect(view.props.state).toEqual({
      summary: null,
      isLoading: false,
      error: "Rules unavailable",
      isStale: false,
    });
    expect(texts(root)).toContain("Rules unavailable");

    const retry = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Retry")!;
    expect(retry).toBeDefined();
    getSummary.mockResolvedValueOnce(SUMMARY);
    await act(async () => {
      retry.props.onPress();
      await Promise.resolve();
    });
    await flush();
    expect(getSummary).toHaveBeenCalledTimes(2);
    expect(root.findByType(AttendanceSummaryView).props.state.summary).toEqual(
      SUMMARY
    );
    expect(texts(root)).toContain("Hero wala");
  });

  it("a failure without a message falls back to the friendly connection line", async () => {
    getSummary.mockRejectedValueOnce({});
    const { root } = renderScreen();
    act(() => {
      infoButton(root)[0].props.onPress();
    });
    await flush();
    expect(root.findByType(AttendanceSummaryView).props.state.error).toBe(
      "We could not load the attendance rules. Check your connection and try again."
    );
  });

  it.each(["resolve", "reject"] as const)(
    "a pending getSummary that settles (%s) after unmount does not update state",
    async (outcome) => {
      const errorSpy = jest
        .spyOn(console, "error")
        .mockImplementation(() => {});
      try {
        const pending = deferred<AttendanceSummary>();
        getSummary.mockReturnValueOnce(pending.promise);
        const { root, renderer } = renderScreen();
        act(() => {
          infoButton(root)[0].props.onPress();
        });
        expect(getSummary).toHaveBeenCalledTimes(1);
        act(() => {
          renderer.unmount();
        });
        mockStateUpdates.trackAfterUnmount = true;
        if (outcome === "resolve") pending.resolve(SUMMARY);
        else pending.reject({ message: "Rules unavailable" });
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

describe("the LeaveTypePickerSheet wiring", () => {
  it("a select calls pickLeaveType and closes the sheet; dismissing only closes", () => {
    const pickLeaveType = jest.fn();
    const closeTypePicker = jest.fn();
    const { root } = renderScreen(
      leaveState({
        typePickerVisible: true,
        pickLeaveType,
        closeTypePicker,
      })
    );
    const picker = root.findByType(LeaveTypePickerSheet);
    expect(picker.props.visible).toBe(true);
    act(() => {
      picker.props.onSelect("lt-sick");
    });
    expect(pickLeaveType).toHaveBeenCalledWith("lt-sick");
    expect(closeTypePicker).toHaveBeenCalledTimes(1);

    act(() => {
      picker.props.onClose();
    });
    expect(closeTypePicker).toHaveBeenCalledTimes(2);
    expect(pickLeaveType).toHaveBeenCalledTimes(1);
  });
});

/**
 * RosterScreen — behavioural gaps beyond the main roster suite:
 *  - header back falls back to MainTabs when there is nothing to pop;
 *  - pull-to-refresh refreshes both truths, announces completion and is
 *    re-entrancy guarded;
 *  - the reassign sheet's date field opens DatePicker with its floor and
 *    adopts the returned date; the sheet stays open on a failed write and
 *    closes only after a committed one;
 *  - a never-enrolled row that already carries an office enables directly;
 *  - 409 OFFICE_ARCHIVED triggers the host's office refresh;
 *  - a picker return for an unknown employee is ignored;
 *  - cancel-start on a row with no upcoming start opens no confirmation.
 */
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual("react");
  return {
    useFocusEffect: (cb: () => void) => {
      React.useEffect(() => cb(), [cb]);
    },
  };
});

jest.mock("../../../services", () => ({
  enrolmentsService: {
    list: jest.fn(),
    enable: jest.fn(),
    reassign: jest.fn(),
    disable: jest.fn(),
  },
  officesService: {
    list: jest.fn(),
  },
}));

// Pin the IST "today" so the fixed fixtures below never race IST midnight.
jest.mock("../../../utils", () => ({
  ...jest.requireActual("../../../utils"),
  istTodayDate: () => "2026-10-15",
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AccessibilityInfo, Text } from "react-native";
import { ConfirmDialog } from "../../../components/ui";
import RosterScreen from "./RosterScreen";
import { EnrolmentRow } from "./EnrolmentRow";
import { ReassignOfficeSheet } from "./ReassignOfficeSheet";
import { enrolmentsService, officesService } from "../../../services";
import type { EnrolmentOverview, EnrolmentWriteState } from "../../../services";
import type { Office } from "../../../types/office";

const listMock = enrolmentsService.list as unknown as jest.Mock;
const enableMock = enrolmentsService.enable as unknown as jest.Mock;
const reassignMock = enrolmentsService.reassign as unknown as jest.Mock;
const officesListMock = officesService.list as unknown as jest.Mock;

/** Fixed IST dates aligned with the mocked `istTodayDate` above. */
const TODAY = "2026-10-15";
const FUTURE = "2026-11-04";

function officeRow(overrides: Partial<Office> = {}): Office {
  return {
    id: "o1",
    name: "HQ",
    latitude: 12.97,
    longitude: 77.59,
    radiusM: 100,
    archivedAt: null,
    rule: null,
    nextRule: null,
    ...overrides,
  };
}

function row(overrides: Partial<EnrolmentOverview> = {}): EnrolmentOverview {
  return {
    employeeId: "e1",
    employeeName: "Priya",
    phone: "+919000000000",
    attendanceEnabled: true,
    attendanceAccess: "active",
    attendanceStartDate: null,
    enabledAt: null,
    onboardedAt: null,
    officeId: null,
    officeName: null,
    memberStatus: "active",
    ...overrides,
  };
}

function writeState(overrides: Partial<EnrolmentWriteState> = {}) {
  return {
    attendanceEnabled: true,
    attendanceAccess: "active" as const,
    attendanceStartDate: TODAY,
    enabledAt: `${TODAY}T10:00:00Z`,
    onboardedAt: null,
    officeId: "o1",
    officeName: "HQ",
    ...overrides,
  };
}

const PRIYA = row();
const RAMESH = row({
  employeeId: "e2",
  employeeName: "Ramesh",
  attendanceStartDate: TODAY,
  officeId: "o1",
  officeName: "HQ",
});
const ARJUN = row({
  employeeId: "e3",
  employeeName: "Arjun",
  attendanceStartDate: FUTURE,
  officeId: "o2",
  officeName: "Branch",
});
const OFFICES = [
  officeRow({ id: "o1", name: "HQ" }),
  officeRow({ id: "o2", name: "Branch" }),
];

type Screen = {
  navigation: Record<string, jest.Mock>;
  renderer: ReactTestRenderer.ReactTestRenderer;
  readonly root: ReactTestRenderer.ReactTestInstance;
};

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(() => {
  act(() => mounted.forEach((r) => r.unmount()));
  mounted.length = 0;
  jest.restoreAllMocks();
});

async function flush(times = 8) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

function build(
  navigation: Record<string, jest.Mock>,
  params?: Record<string, unknown>
) {
  return (
    <RosterScreen
      navigation={navigation as never}
      route={{ params } as never}
    />
  );
}

function renderScreen(opts: { canGoBack?: boolean } = {}): Screen {
  const navigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
    setParams: jest.fn(),
    canGoBack: jest.fn().mockReturnValue(opts.canGoBack ?? true),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(build(navigation));
  });
  mounted.push(renderer);
  return {
    navigation,
    renderer,
    get root() {
      return renderer.root;
    },
  };
}

async function renderLoaded(opts: { canGoBack?: boolean } = {}) {
  const screen = renderScreen(opts);
  await act(async () => {
    await flush();
  });
  return screen;
}

function pressable(root: ReactTestRenderer.ReactTestInstance, label: string) {
  return root.find((n) => n.props?.accessibilityLabel === label);
}

function hasText(root: ReactTestRenderer.ReactTestInstance, part: string) {
  return (
    root.findAll((n) => {
      if (n.type !== Text) return false;
      const c = n.props.children;
      const flat = Array.isArray(c) ? c.map(String).join("") : String(c ?? "");
      return flat.includes(part);
    }).length > 0
  );
}

function dialogVisible(root: ReactTestRenderer.ReactTestInstance) {
  return (
    root.findAllByType(ConfirmDialog).find((d) => d.props.visible === true) ??
    null
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  listMock.mockResolvedValue([PRIYA, RAMESH, ARJUN]);
  officesListMock.mockResolvedValue(OFFICES);
  enableMock.mockResolvedValue(writeState({}));
  reassignMock.mockResolvedValue(writeState({}));
});

describe("RosterScreen navigation fallback", () => {
  it("back navigates to MainTabs when there is no history to pop", async () => {
    const screen = await renderLoaded({ canGoBack: false });
    const back = screen.root
      .findAll(
        (n) =>
          n.props?.label === "Go back" && typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => back.props.onPress());

    expect(screen.navigation.goBack).not.toHaveBeenCalled();
    expect(screen.navigation.navigate).toHaveBeenCalledWith("MainTabs");
  });

  it("back pops normally when history exists", async () => {
    const screen = await renderLoaded({ canGoBack: true });
    const back = screen.root
      .findAll(
        (n) =>
          n.props?.label === "Go back" && typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => back.props.onPress());
    expect(screen.navigation.goBack).toHaveBeenCalledTimes(1);
    expect(screen.navigation.navigate).not.toHaveBeenCalled();
  });
});

describe("RosterScreen pull-to-refresh", () => {
  it("refreshes the roster and offices, then announces completion", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => {});
    const screen = await renderLoaded();
    const rc = screen.root.find(
      (n) => typeof n.props?.onRefresh === "function"
    );

    await act(async () => {
      await rc.props.onRefresh();
      await flush();
    });

    expect(listMock).toHaveBeenCalledTimes(2);
    expect(officesListMock).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenCalledWith("Team roster updated");
  });

  it("a second pull while the first is still refreshing is ignored", async () => {
    let resolveRefresh!: (rows: EnrolmentOverview[]) => void;
    listMock
      .mockResolvedValueOnce([PRIYA, RAMESH, ARJUN])
      .mockImplementationOnce(
        () => new Promise<EnrolmentOverview[]>((r) => (resolveRefresh = r))
      );
    const screen = await renderLoaded();
    const rc = () =>
      screen.root.find((n) => typeof n.props?.onRefresh === "function");

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = rc().props.onRefresh();
      // Same-tick double pull: the ref latch must block this before re-render.
      second = rc().props.onRefresh();
    });
    // RefreshControl flips refreshing=true after the first render.
    await act(async () => {
      await Promise.resolve();
    });
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(officesListMock).toHaveBeenCalledTimes(2);
    await act(async () => {
      await rc().props.onRefresh();
    });
    expect(listMock).toHaveBeenCalledTimes(2);
    expect(officesListMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh([PRIYA, RAMESH, ARJUN]);
      await Promise.all([first, second]);
      await flush();
    });
  });
});

describe("RosterScreen direct enable + office archived refresh", () => {
  it("a never row that already carries an office enables directly with its picked start", async () => {
    listMock.mockResolvedValue([
      row({
        employeeId: "e1",
        employeeName: "Priya",
        attendanceStartDate: null,
        officeId: "o1",
        officeName: "HQ",
      }),
      RAMESH,
    ]);
    const screen = await renderLoaded();

    // Pre-pick a start date through the picker return channel.
    await act(async () => {
      screen.renderer.update(
        build(screen.navigation, {
          pickedDate: FUTURE,
          context: "start:e1",
        })
      );
      await flush();
    });

    const toggle = pressable(screen.root, "Track attendance for Priya");
    await act(async () => {
      toggle.props.onPress();
      await flush();
    });

    expect(enableMock).toHaveBeenCalledWith("e1", "o1", FUTURE);
  });

  it("a 409 OFFICE_ARCHIVED write refreshes the offices and shows the row error", async () => {
    listMock.mockResolvedValue([
      row({
        employeeId: "e1",
        employeeName: "Priya",
        attendanceStartDate: null,
        officeId: "o1",
        officeName: "HQ",
      }),
    ]);
    enableMock.mockRejectedValue({
      code: "ATTENDANCE_OFFICE_ARCHIVED",
      message: "archived",
      status: 409,
    });
    const screen = await renderLoaded();
    expect(officesListMock).toHaveBeenCalledTimes(1);

    const toggle = pressable(screen.root, "Track attendance for Priya");
    await act(async () => {
      toggle.props.onPress();
      await flush();
    });

    expect(officesListMock).toHaveBeenCalledTimes(2);
    expect(hasText(screen.root, "Couldn't save this change. Try again.")).toBe(
      true
    );
  });
});

describe("RosterScreen reassign sheet date + settle", () => {
  it("the date field opens DatePicker with the sheet floor and adopts the returned date", async () => {
    const screen = await renderLoaded();
    const change = pressable(screen.root, "Change office for Ramesh");
    await act(async () => {
      change.props.onPress();
      await flush();
    });

    const sheet = screen.root.findByType(ReassignOfficeSheet);
    act(() => sheet.props.onPickDate());
    expect(screen.navigation.navigate).toHaveBeenCalledWith("DatePicker", {
      title: "Starting",
      value: TODAY,
      today: TODAY,
      minDate: TODAY,
      returnTo: "AttendanceEnrolments",
      context: "reassign",
    });

    await act(async () => {
      screen.renderer.update(
        build(screen.navigation, {
          pickedDate: FUTURE,
          context: "reassign",
        })
      );
      await flush();
    });

    const updated = screen.root.findByType(ReassignOfficeSheet);
    expect(updated.props.effectiveFrom).toBe(FUTURE);
    expect(updated.props.visible).toBe(true);
    expect(screen.navigation.setParams).toHaveBeenCalledWith({
      pickedDate: null,
      context: null,
    });
  });

  it("a failed reassign keeps the sheet open for retry and shows the row error", async () => {
    reassignMock.mockRejectedValue({ code: "X", message: "failed" });
    const screen = await renderLoaded();
    const change = pressable(screen.root, "Change office for Ramesh");
    await act(async () => {
      change.props.onPress();
      await flush();
    });

    const sheet = screen.root.findByType(ReassignOfficeSheet);
    await act(async () => {
      sheet.props.onConfirm("o2", TODAY);
      await flush();
    });

    expect(screen.root.findByType(ReassignOfficeSheet).props.visible).toBe(
      true
    );
    expect(hasText(screen.root, "Couldn't save this change. Try again.")).toBe(
      true
    );
  });

  it("a committed reassign closes the sheet", async () => {
    const screen = await renderLoaded();
    const change = pressable(screen.root, "Change office for Ramesh");
    await act(async () => {
      change.props.onPress();
      await flush();
    });
    const sheet = screen.root.findByType(ReassignOfficeSheet);
    await act(async () => {
      sheet.props.onConfirm("o2", TODAY);
      await flush();
    });
    expect(screen.root.findByType(ReassignOfficeSheet).props.visible).toBe(
      false
    );
    expect(screen.root.findByType(ReassignOfficeSheet).props.employeeName).toBe(
      null
    );
  });

  it("closing the reassign sheet resets its state", async () => {
    const screen = await renderLoaded();
    const change = pressable(screen.root, "Change office for Ramesh");
    await act(async () => {
      change.props.onPress();
      await flush();
    });
    const sheet = screen.root.findByType(ReassignOfficeSheet);
    act(() => sheet.props.onClose());
    expect(screen.root.findByType(ReassignOfficeSheet).props.visible).toBe(
      false
    );
  });
});

describe("RosterScreen picker return edge cases", () => {
  it("a picked start for an unknown employee is swallowed safely", async () => {
    const screen = await renderLoaded();
    await act(async () => {
      screen.renderer.update(
        build(screen.navigation, {
          pickedDate: FUTURE,
          context: "start:missing",
        })
      );
      await flush();
    });
    expect(enableMock).not.toHaveBeenCalled();
    expect(screen.navigation.setParams).toHaveBeenCalled();
  });

  it("an upcoming row with no office does not fire an enable on picked start", async () => {
    listMock.mockResolvedValue([
      {
        ...ARJUN,
        officeId: null,
        officeName: null,
      },
    ]);
    const screen = await renderLoaded();
    await act(async () => {
      screen.renderer.update(
        build(screen.navigation, {
          pickedDate: FUTURE,
          context: "start:e3",
        })
      );
      await flush();
    });
    expect(enableMock).not.toHaveBeenCalled();
  });

  it("a repeated render with the same picker params dispatches only once", async () => {
    const screen = await renderLoaded();
    const params = { pickedDate: FUTURE, context: "reassign" };
    await act(async () => {
      screen.renderer.update(build(screen.navigation, params));
      await flush();
    });
    await act(async () => {
      screen.renderer.update(build(screen.navigation, { ...params }));
      await flush();
    });
    expect(screen.navigation.setParams).toHaveBeenCalledTimes(1);
  });

  it("cancel-start on a row with no upcoming start opens no confirmation", async () => {
    const screen = await renderLoaded();
    const covered = screen.root
      .findAllByType(EnrolmentRow)
      .find((n) => n.props.row.employeeId === "e2");
    await act(async () => {
      covered!.props.onCancelStart();
      await flush();
    });
    expect(dialogVisible(screen.root)).toBeNull();
  });
});

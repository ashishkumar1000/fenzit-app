/**
 * AttendanceTabScreen `stackHosted` (plan 28-20): a tracked admin/viewer's
 * pushed "My attendance". Hosted that way it has a Back header, carries the
 * punch block only while active, never touches the tab-state intro latch,
 * and leaves via goBack. As a tab (default) none of that changes.
 */
jest.mock("@react-navigation/native", () => ({ useFocusEffect: jest.fn() }));
jest.mock("./attendanceAccessStore", () => ({
  useAttendanceAccess: jest.fn(),
  refreshAttendanceAccessOnFocus: jest.fn(),
  refreshAttendanceAccessNow: jest.fn(),
}));
jest.mock("./useAttendanceSummary", () => ({
  useAttendanceSummary: jest.fn(),
}));
jest.mock("../today/PunchSection", () => ({
  PunchSection: function PunchSection() {
    return null;
  },
}));
jest.mock("../../../services", () => ({
  ...jest.requireActual("../../../services"),
  attendanceLeaveService: {
    listMyLeave: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ScrollView, Text } from "react-native";
import { attendanceLeaveService } from "../../../services";
import { useAttendanceAccess } from "./attendanceAccessStore";
import { useAttendanceSummary } from "./useAttendanceSummary";
import { PunchSection } from "../today/PunchSection";
import ScreenHeader from "../offices/ScreenHeader";
import AttendanceTabScreen from "./AttendanceTabScreen";
import { resetAppModulesStoreForTests } from "../../appModules/visibilityStore";

const accessMock = useAttendanceAccess as jest.Mock;
const summaryMock = useAttendanceSummary as jest.Mock;

const snapshot = (a: string) => ({
  status: "ready",
  access: {
    attendanceEnabled: true,
    attendanceAccess: a,
    attendanceStartDate: null,
    attendanceEndedOn: null,
    enabledAt: "2026-09-28T10:00:00Z",
    onboardedAt: "2026-09-28T10:00:00Z",
    officeId: "o1",
    officeName: "HQ",
  },
});

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(access: string, stackHosted: boolean) {
  const navigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
    isFocused: jest.fn(() => true),
    addListener: jest.fn(() => jest.fn()),
    getParent: jest.fn(() => null),
  };
  accessMock.mockReturnValue(snapshot(access));
  summaryMock.mockReturnValue({
    state: { summary: null, isLoading: true, error: null, isStale: false },
    refresh: jest.fn(),
    refreshNow: jest.fn(() => Promise.resolve()),
  });
  const el = () => (
    <AttendanceTabScreen
      navigation={navigation as never}
      route={{} as never}
      stackHosted={stackHosted}
    />
  );
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(el());
  });
  mounted.push(renderer);
  return { renderer, navigation, root: renderer.root, el };
}

const headerTexts = (r: ReactTestRenderer.ReactTestInstance) =>
  r.findAllByType(Text).map((t) => t.props.children);

beforeEach(() => {
  jest.resetAllMocks();
  (attendanceLeaveService.listMyLeave as jest.Mock).mockReturnValue(
    new Promise(() => undefined)
  );
});
afterEach(() => {
  act(() => mounted.forEach((r) => r.unmount()));
  mounted.length = 0;
  resetAppModulesStoreForTests();
});

describe("stackHosted", () => {
  it("shows a Back header titled 'My attendance' wired to goBack, and no bare 'Attendance' title", () => {
    const { root, navigation } = render("active", true);
    const header = root.findByType(ScreenHeader);
    expect(header.props.title).toBe("My attendance");
    header.props.onBack();
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(headerTexts(root)).not.toContain("Attendance");
  });

  it("does not register the tab-state listener (the intro latch is not reset by the host's stack)", () => {
    const { navigation } = render("active", true);
    expect(navigation.addListener).not.toHaveBeenCalled();
  });

  it("carries the check-in block while active", () => {
    expect(
      render("active", true).root.findAllByType(PunchSection)
    ).toHaveLength(1);
  });

  it.each(["upcoming", "history_only"])(
    "no check-in block while %s",
    (state) => {
      expect(render(state, true).root.findAllByType(PunchSection)).toHaveLength(
        0
      );
    }
  );

  it("a pull-to-refresh with the punch block mounted does not throw", async () => {
    const { root } = render("active", true);
    const control = root.findByType(ScrollView).props.refreshControl;
    expect(control).toBeDefined();
    await act(async () => control.props.onRefresh());
  });

  it("access flipping to none while focused goes Back, never to Today", async () => {
    const { renderer, navigation, el } = render("active", true);
    accessMock.mockReturnValue(snapshot("none"));
    await act(async () => {
      renderer.update(el());
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).not.toHaveBeenCalledWith("Today");
  });
});

describe("as a tab (default)", () => {
  it("keeps the 'Attendance' title, no Back header, no punch block, and the state listener", () => {
    const { root, navigation } = render("active", false);
    expect(root.findAllByType(ScreenHeader)).toHaveLength(0);
    expect(headerTexts(root)).toContain("Attendance");
    expect(root.findAllByType(PunchSection)).toHaveLength(0);
    expect(navigation.addListener).toHaveBeenCalledWith(
      "state",
      expect.any(Function)
    );
  });

  it("access flipping to none while focused goes to Today", async () => {
    const { renderer, navigation, el } = render("active", false);
    accessMock.mockReturnValue(snapshot("none"));
    await act(async () => {
      renderer.update(el());
    });
    expect(navigation.navigate).toHaveBeenCalledWith("Today");
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

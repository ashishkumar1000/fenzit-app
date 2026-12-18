/**
 * NotificationsScreen date-grouping wiring (2026-11 revamp). The pure bucketing
 * is `notificationDaySections.test.ts`'s job; this pins the SCREEN seam — that
 * the inbox actually renders day headings, in order, above the cards they
 * belong to. Without it, swapping the SectionList back to a flat list would
 * leave every other notification test green while the grouping silently
 * disappeared.
 */
jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock("../auth/useAuth", () => ({
  useAuth: () => ({ session: { role: "company_admin", tenantId: "t1" } }),
}));

jest.mock("./useNotifications", () => ({
  useNotifications: jest.fn(),
  loadNotifications: jest.fn(),
  loadUnreadCount: jest.fn(),
  loadMoreNotifications: jest.fn(),
  markAllNotificationsRead: jest.fn(),
  markNotificationRead: jest.fn(),
}));

jest.mock("./useJobTemplateCache", () => ({
  useJobTemplateCache: () => ({ getTemplate: () => null, updateTrigger: 0 }),
}));

jest.mock("../../services/attendanceAccessEvents", () => ({
  ...jest.requireActual("../../services/attendanceAccessEvents"),
  isAttendanceReachable: jest.fn(() => true),
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { SectionList } from "react-native";
import { useNotifications } from "./useNotifications";
import NotificationsScreen from "./NotificationsScreen";
import type { ApiNotification } from "../../services";

const useNotificationsMock = useNotifications as jest.Mock;

/**
 * A notification `daysAgo` before now, at IST NOON. The inbox buckets by IST
 * calendar day (the app-wide date rule), so the fixture must build IST days:
 * the old "today at 12:00 UTC" sat at 17:30 IST of the previous UTC date for
 * the first 5½ hours of every IST day, so from 00:00 to 05:30 IST the
 * "today" card filed under Yesterday (found at the 2026-12-02 rollover).
 */
function notice(id: string, daysAgo: number): ApiNotification {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  // IST noon is 06:30 UTC on the same IST date.
  const at = new Date(
    Date.UTC(
      istNow.getUTCFullYear(),
      istNow.getUTCMonth(),
      istNow.getUTCDate() - daysAgo,
      6,
      30,
      0,
      0
    )
  );
  return {
    id,
    jobId: null,
    eventType: "attendance.reminder_not_checked_in",
    entityType: "attendance",
    entityId: "o1",
    payload: {
      notCheckedInCount: daysAgo === 0 ? 2 : 38,
      officeName: "Mysuru Branch",
    },
    readAt: null,
    createdAt: at.toISOString(),
  } as unknown as ApiNotification;
}

function mockStore(items: ApiNotification[]) {
  useNotificationsMock.mockReturnValue({
    items,
    isLoading: false,
    isLoadingMore: false,
    error: null,
    mutationError: null,
    hasLoaded: true,
    hasMore: false,
    loadUnreadCount: jest.fn(),
    refresh: jest.fn().mockResolvedValue(undefined),
    markNotificationRead: jest.fn(),
  });
}

function renderScreen() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <NotificationsScreen
        navigation={{ navigate: jest.fn(), goBack: jest.fn() } as never}
        route={{} as never}
      />
    );
  });
  mounted.push(renderer);
  return renderer.root;
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  jest.clearAllMocks();
});

describe("the inbox date spine", () => {
  it("renders one heading per non-empty day section, in order", () => {
    mockStore([notice("n-today", 0), notice("n-old", 12)]);
    const root = renderScreen();

    const sections = root.findByType(SectionList).props.sections as {
      title: string;
      data: { key: string }[];
    }[];
    expect(sections.map((s) => s.title)).toEqual(["Today", "Earlier"]);
    // The oldest card did not get filed with the newest.
    expect(sections[0].data.map((c) => c.key)).toEqual(["n-today"]);
    expect(sections[1].data.map((c) => c.key)).toEqual(["n-old"]);
  });

  it("omits a heading when its day has no cards", () => {
    mockStore([notice("n-today", 0)]);
    const root = renderScreen();
    const sections = root.findByType(SectionList).props.sections as {
      title: string;
    }[];
    expect(sections.map((s) => s.title)).toEqual(["Today"]);
  });
});

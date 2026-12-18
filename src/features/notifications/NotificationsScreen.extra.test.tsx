/**
 * NotificationsScreen extra paths not covered by the base screen suites:
 *   - loading state + header back;
 *   - pull-to-refresh (local spinner + forced badge) and pagination footer;
 *   - mutation-error banner dismissal;
 *   - the leave / job-assigned / job-approval card renderers and their tap
 *     routing (including the inert `job.approver_removed` card that still
 *     marks read, the leave guard no-op, and the viewer manager queue).
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import {
  ActivityIndicator,
  RefreshControl,
  SectionList,
  Text,
} from "react-native";

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
}));

let mockSession: {
  role: "company_admin" | "employee" | "viewer";
  tenantId: string;
} = {
  role: "company_admin",
  tenantId: "t1",
};
jest.mock("../auth/useAuth", () => ({
  useAuth: () => ({ session: mockSession }),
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
  isAttendanceReachable: jest.fn(),
}));

import { useFocusEffect } from "@react-navigation/native";
import { useAuth } from "../auth/useAuth";
import { isAttendanceReachable } from "../../services/attendanceAccessEvents";
import NotificationsScreen from "./NotificationsScreen";
import { useNotifications } from "./useNotifications";
import { GenericNotificationCard } from "./components/GenericNotificationCard";
import { NotificationCard } from "./components/NotificationCard";
import { NotificationFilterBar } from "./components/NotificationFilterBar";
import { PushPermissionCard } from "../push/PushPermissionCard";
import { InlineError, IconButton } from "../../components/ui";
import type { ApiNotification } from "../../services";

const useNotificationsMock = useNotifications as jest.Mock;
const isReachableMock = isAttendanceReachable as jest.Mock;
const useNotificationsModule = require("./useNotifications") as {
  loadMoreNotifications: jest.Mock;
  markNotificationRead: jest.Mock;
};

type Store = {
  items: ApiNotification[];
  isLoading: boolean;
  isLoadingMore: boolean;
  error: string | null;
  mutationError: string | null;
  hasLoaded: boolean;
  hasMore: boolean;
  loadUnreadCount: jest.Mock;
  refresh: jest.Mock;
  markNotificationRead: jest.Mock;
  markAllNotificationsRead: jest.Mock;
};

function makeStore(overrides: Partial<Store> = {}): Store {
  return {
    items: [],
    isLoading: false,
    isLoadingMore: false,
    error: null,
    mutationError: null,
    hasLoaded: true,
    hasMore: false,
    loadUnreadCount: jest.fn(),
    refresh: jest.fn().mockResolvedValue(undefined),
    markNotificationRead: jest.fn(),
    markAllNotificationsRead: jest.fn(),
    ...overrides,
  };
}

function row(
  id: string,
  overrides: Partial<ApiNotification> = {}
): ApiNotification {
  return {
    id,
    jobId: `job-${id}`,
    eventType: "on_my_way",
    entityType: null,
    entityId: null,
    payload: {
      job_number: `JB-${id}`,
      step: "on_my_way",
      technician_name: "Priya",
    },
    readAt: null,
    createdAt: "2026-11-20T08:00:00.000Z",
    ...overrides,
  };
}

type Renderer = ReactTestRenderer.ReactTestRenderer;
let mounted: Renderer[] = [];

async function mount(store: Store) {
  useNotificationsMock.mockReturnValue(store);
  let renderer!: Renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      React.createElement(Screen, {
        navigation: mockNavigation,
        route: {},
      } as never)
    );
  });
  mounted.push(renderer);
  return renderer;
}

const mockNavigation = { navigate: jest.fn(), goBack: jest.fn() };
const Screen = NotificationsScreen as unknown as React.FC<{
  navigation: typeof mockNavigation;
  route: unknown;
}>;

function cardWithKind(
  renderer: Renderer,
  kind: string
): ReactTestRenderer.ReactTestInstance {
  const found = renderer.root
    .findAllByType(GenericNotificationCard)
    .find((c) => c.props.card.kind === kind);
  if (!found) throw new Error(`no ${kind} card rendered`);
  return found;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSession = { role: "company_admin", tenantId: "t1" };
  (useFocusEffect as jest.Mock).mockImplementation(() => undefined);
  isReachableMock.mockReturnValue(true);
});

afterEach(async () => {
  for (const r of mounted.splice(0)) {
    await act(async () => {
      r.unmount();
    });
  }
});

describe("screen chrome and states", () => {
  it("header back button calls navigation.goBack", async () => {
    const renderer = await mount(makeStore());
    const back = renderer.root
      .findAllByType(IconButton)
      .find((b) => b.props.label === "Go back");
    expect(back).toBeDefined();

    await act(async () => {
      back?.props.onPress();
    });
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("loading state shows the spinner and hides the list + permission card", async () => {
    const store = makeStore({ isLoading: true, hasLoaded: false });
    const renderer = await mount(store);

    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
    expect(renderer.root.findAllByType(SectionList)).toHaveLength(0);
    expect(renderer.root.findAllByType(InlineError)).toHaveLength(0);
    expect(renderer.root.findAllByType(PushPermissionCard)).toHaveLength(0);
    expect(renderer.root.findAllByType(NotificationFilterBar)).toHaveLength(0);
  });

  it("pull-to-refresh drives the local spinner, store refresh and a forced badge refetch", async () => {
    let finishRefresh!: () => void;
    const store = makeStore({
      items: [row("n1")],
      refresh: jest.fn(
        () =>
          new Promise<void>((res) => {
            finishRefresh = res;
          })
      ),
    });
    const renderer = await mount(store);

    const refreshControl = () => renderer.root.findByType(RefreshControl);
    expect(refreshControl().props.refreshing).toBe(false);

    await act(async () => {
      refreshControl().props.onRefresh();
      await Promise.resolve();
    });
    expect(store.refresh).toHaveBeenCalledTimes(1);
    expect(store.loadUnreadCount).toHaveBeenCalledWith({ force: true });
    expect(refreshControl().props.refreshing).toBe(true);

    await act(async () => {
      finishRefresh();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(refreshControl().props.refreshing).toBe(false);
  });

  it("scroll end requests the next page and the footer spinner shows only while paging", async () => {
    const paging = await mount(
      makeStore({ items: [row("n1")], isLoadingMore: true, hasMore: true })
    );
    const list = paging.root.findByType(SectionList);
    const footer = list.props.ListFooterComponent;
    expect(React.isValidElement(footer)).toBe(true);
    expect(paging.root.findAllByType(ActivityIndicator)).toHaveLength(1);
    await act(async () => {
      list.props.onEndReached();
    });
    expect(useNotificationsModule.loadMoreNotifications).toHaveBeenCalledTimes(
      1
    );

    const idle = await mount(
      makeStore({ items: [row("n1")], isLoadingMore: false, hasMore: true })
    );
    expect(
      idle.root.findByType(SectionList).props.ListFooterComponent
    ).toBeUndefined();
    expect(idle.root.findAllByType(ActivityIndicator)).toHaveLength(0);
  });

  it("dismissing the mutation-error banner hides it until a new error arrives", async () => {
    const store = makeStore({
      items: [row("n1")],
      mutationError: "Could not save",
    });
    const renderer = await mount(store);
    expect(renderer.root.findAllByType(InlineError)).toHaveLength(1);

    await act(async () => {
      renderer.root.findByType(InlineError).props.onDismiss();
    });
    expect(renderer.root.findAllByType(InlineError)).toHaveLength(0);
    expect(renderer.root.findAllByType(NotificationCard)).toHaveLength(1);

    // A fresh mutation failure after the dismissal shows the banner again.
    useNotificationsMock.mockReturnValue(
      makeStore({ items: [row("n1")], mutationError: "Second failure" })
    );
    await act(async () => {
      renderer.update(
        React.createElement(Screen, {
          navigation: mockNavigation,
          route: {},
        } as never)
      );
    });
    const banners = renderer.root.findAllByType(InlineError);
    expect(banners).toHaveLength(1);
    expect(banners[0].props.message).toBe("Second failure");
    expect(renderer.root.findAllByType(NotificationCard)).toHaveLength(1);
  });
});

describe("job.assigned cards", () => {
  it("technician tap marks the row read and opens TechJobDetail", async () => {
    mockSession = { role: "employee", tenantId: "t1" };
    const store = makeStore({
      items: [
        row("n-assign", {
          eventType: "job.assigned",
          jobId: "job-9",
          payload: {
            job_number: "JOB-9",
            customer_name: "Sharma Electronics",
          },
        }),
      ],
    });
    const renderer = await mount(store);

    const card = cardWithKind(renderer, "job-assigned");
    expect(card.props.card.title).toBe("New job assigned");
    expect(
      renderer.root.findAllByType(Text).map((t) => t.props.children)
    ).toEqual(expect.arrayContaining(["New job assigned"]));

    await act(async () => {
      card.props.onPress();
    });
    expect(store.markNotificationRead).toHaveBeenCalledWith("n-assign");
    expect(mockNavigation.navigate).toHaveBeenCalledWith("TechJobDetail", {
      jobId: "job-9",
    });
  });

  it("owner tap routes through the shared job-card decision to JobDetail", async () => {
    const store = makeStore({
      items: [
        row("n-assign", {
          eventType: "job.assigned",
          jobId: "job-9",
          payload: { job_number: "JOB-9" },
        }),
      ],
    });
    const renderer = await mount(store);

    await act(async () => {
      cardWithKind(renderer, "job-assigned").props.onPress();
    });
    expect(mockNavigation.navigate).toHaveBeenCalledWith("JobDetail", {
      jobId: "job-9",
    });
  });
});

describe("job approval cards", () => {
  it("a tappable approval card navigates to the role's job viewer and marks read", async () => {
    const store = makeStore({
      items: [
        row("n-approved", {
          eventType: "job.approved",
          jobId: "job-a",
          payload: { job_number: "JB-1", customer_name: "Asha" },
        }),
      ],
    });
    const renderer = await mount(store);
    const card = cardWithKind(renderer, "job-approval");
    expect(card.props.card.title).toBe("Your job was approved");

    await act(async () => {
      card.props.onPress();
    });
    expect(store.markNotificationRead).toHaveBeenCalledWith("n-approved");
    expect(mockNavigation.navigate).toHaveBeenCalledWith("JobDetail", {
      jobId: "job-a",
    });
  });

  it("job.approver_removed is inert (no navigation) but still marks read", async () => {
    const store = makeStore({
      items: [
        row("n-removed", {
          eventType: "job.approver_removed",
          jobId: "job-left",
          payload: { job_number: "JB-2" },
        }),
      ],
    });
    const renderer = await mount(store);
    const card = cardWithKind(renderer, "job-approval");
    expect(card.props.card.tappable).toBe(false);

    await act(async () => {
      card.props.onPress();
    });
    expect(store.markNotificationRead).toHaveBeenCalledWith("n-removed");
    expect(mockNavigation.navigate).not.toHaveBeenCalled();
  });
});

describe("leave cards", () => {
  it("owner leave.applied opens the Pending requests queue and marks read", async () => {
    const store = makeStore({
      items: [
        row("n-leave", {
          jobId: null,
          eventType: "leave.applied",
          entityType: "leave",
          entityId: "req-1",
          payload: {
            employeeName: "Asha",
            startDate: "2026-10-05",
            endDate: "2026-10-09",
          },
        }),
      ],
    });
    const renderer = await mount(store);
    const card = cardWithKind(renderer, "leave");

    await act(async () => {
      card.props.onPress();
    });
    expect(store.markNotificationRead).toHaveBeenCalledWith("n-leave");
    expect(mockNavigation.navigate).toHaveBeenCalledWith("OwnerLeave", {
      tab: "requests",
      filter: "pending",
    });
  });

  it("employee leave card is guard-consulted first and rides the Attendance tab when reachable", async () => {
    mockSession = { role: "employee", tenantId: "t1" };
    const store = makeStore({
      items: [
        row("n-approved", {
          jobId: null,
          eventType: "leave.approved",
          entityType: "leave",
          entityId: "req-2",
          payload: { startDate: "2026-10-05", endDate: "2026-10-05" },
        }),
      ],
    });
    const renderer = await mount(store);

    isReachableMock.mockReturnValue(false);
    await act(async () => {
      cardWithKind(renderer, "leave").props.onPress();
    });
    expect(store.markNotificationRead).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).not.toHaveBeenCalled();

    isReachableMock.mockReturnValue(true);
    await act(async () => {
      cardWithKind(renderer, "leave").props.onPress();
    });
    expect(store.markNotificationRead).toHaveBeenCalledWith("n-approved");
    expect(mockNavigation.navigate).toHaveBeenCalledWith("TechnicianTabs", {
      screen: "Attendance",
    });
  });

  it("a viewer manager's leave card routes to the team leave queue, not the owner console", async () => {
    mockSession = { role: "viewer", tenantId: "t1" };
    const store = makeStore({
      items: [
        row("n-leave", {
          jobId: null,
          eventType: "leave.applied",
          entityType: "leave",
          entityId: "req-1",
          payload: {
            employeeName: "Asha",
            startDate: "2026-10-05",
            endDate: "2026-10-09",
          },
        }),
      ],
    });
    const renderer = await mount(store);

    await act(async () => {
      cardWithKind(renderer, "leave").props.onPress();
    });
    expect(mockNavigation.navigate).toHaveBeenCalledWith("YourTeam", {
      segment: "leave",
    });
    expect(store.markNotificationRead).toHaveBeenCalledWith("n-leave");
  });
});

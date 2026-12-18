/**
 * TechJobsScreen — uncovered behaviour: empty-state copy for every
 * scope × filter combination, segment changes (including Pending and the
 * no-op re-tap), pull-to-refresh, failed-load Retry, the dismissible stale
 * banner, list footer/end-reached wiring, the unread bell badge, the
 * notification/job-card navigation, and the history deep link without a
 * filter.
 */
import React from "react";
import ReactTestRenderer from "react-test-renderer";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
} from "react-native";

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetParams = jest.fn();
const focusEffects: Array<() => void> = [];
let mockRouteParams: Record<string, unknown> | undefined = undefined;

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: (effect: () => void) => {
    focusEffects.push(effect);
  },
}));

jest.mock("react-native-svg", () => {
  const passthrough = (
    props: Record<string, unknown> & { children?: React.ReactNode }
  ) => props.children ?? null;
  return new Proxy(
    { __esModule: true },
    {
      get: (_target, prop) => {
        if (prop === "__esModule") return true;
        if (prop === "default") return passthrough;
        return passthrough;
      },
    }
  );
});

jest.mock("../jobs/useJobs", () => ({ useJobs: jest.fn() }));
jest.mock("../customers", () => ({ useCustomers: () => ({ customers: [] }) }));
jest.mock("../profile", () => ({
  loadMyProfile: jest.fn(),
  useMyProfile: jest.fn(),
}));
const mockLoadUnreadCount = jest.fn();
let mockUnreadCount: number | null = null;
jest.mock("../notifications", () => ({
  useNotifications: () => ({
    unreadCount: mockUnreadCount,
    loadUnreadCount: (...args: unknown[]) => mockLoadUnreadCount(...args),
  }),
}));
const mockModuleVisible = jest.fn((_key: string): boolean => false);
jest.mock("../appModules", () => ({
  useModuleVisible: (key: string) => mockModuleVisible(key),
}));
jest.mock("../../hooks", () => ({
  useNow: () => "2026-11-13T10:00:00.000Z",
}));

import TechJobsScreen from "./TechJobsScreen";
import { PendingJobsRow } from "./components/PendingJobsRow";
import { useJobs } from "../jobs/useJobs";
import { useMyProfile, loadMyProfile } from "../profile";
import {
  Button,
  EmptyState,
  InlineError,
  SegmentedControl,
} from "../../components/ui";
import type { ApiJob, JobFilter, JobScope } from "../jobs/types";

const useJobsMock = useJobs as jest.Mock;
const useMyProfileMock = useMyProfile as jest.Mock;
const loadMyProfileMock = loadMyProfile as jest.Mock;

const makeJob = (overrides: Partial<ApiJob> = {}): ApiJob => ({
  id: "j-1",
  jobNumber: "JB-2026-0001",
  tenantId: "t1",
  customerId: "c1",
  technicianId: "t1",
  serviceLocation: "Chennai",
  skill: { id: "s-1", name: "Plumbing" },
  scheduledStart: "2026-11-13T10:00:00.000Z",
  scheduledEnd: null,
  status: "scheduled",
  currentStep: null,
  priority: "normal",
  requireCompletionPhoto: false,
  requireCompletionSignature: false,
  description: null,
  notesForTechnician: null,
  createdAt: "2026-11-13T09:00:00.000Z",
  completedAt: null,
  updatedAt: "2026-11-13T09:00:00.000Z",
  ...overrides,
});

function useJobsReturn(overrides: Record<string, unknown> = {}) {
  return {
    jobs: [makeJob()],
    filter: "all" as JobFilter,
    scope: "today" as JobScope,
    isLoading: false,
    isLoadingMore: false,
    error: null as string | null,
    loadJobs: jest.fn(),
    loadMoreJobs: jest.fn(),
    refresh: jest.fn().mockResolvedValue(undefined),
    setFilter: jest.fn(),
    ...overrides,
  };
}

function profileReturn(overrides: Record<string, unknown> = {}) {
  return {
    profile: {
      id: "u-2",
      name: "Amit Sharma",
      jobCounts: {
        today: 1,
        upcoming: 2,
        overdue: 0,
        completed: 0,
        cancelled: 0,
        pending: 0,
      },
      ...overrides,
    },
  };
}

const rendered: ReactTestRenderer.ReactTestRenderer[] = [];

function elementContainsType(node: unknown, type: unknown): boolean {
  if (!React.isValidElement(node)) return false;
  if (node.type === type) return true;
  const children = (node.props as { children?: React.ReactNode }).children;
  return React.Children.toArray(children).some((child) =>
    elementContainsType(child, type)
  );
}

async function mountScreen(): Promise<ReactTestRenderer.ReactTestRenderer> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      React.createElement(TechJobsScreen, {
        navigation: {
          navigate: mockNavigate,
          goBack: mockGoBack,
          setParams: mockSetParams,
        },
        route: { key: "History", name: "History", params: mockRouteParams },
      } as never)
    );
  });
  rendered.push(renderer);
  return renderer;
}

afterEach(() => {
  ReactTestRenderer.act(() => {
    while (rendered.length) rendered.pop()!.unmount();
  });
  focusEffects.length = 0;
  mockRouteParams = undefined;
  mockUnreadCount = null;
  mockModuleVisible.mockReturnValue(false);
  jest.clearAllMocks();
});

describe("TechJobsScreen — empty states per scope and filter", () => {
  it.each([
    [
      "today",
      "all",
      "No jobs today",
      "Jobs scheduled for today will show up here.",
    ],
    [
      "today",
      "scheduled",
      "No jobs today",
      "Jobs booked for today will show up here.",
    ],
    [
      "today",
      "in_progress",
      "No jobs today",
      "Jobs you have started will show up here.",
    ],
    [
      "today",
      "completed",
      "No jobs today",
      "Jobs you have marked complete will show up here.",
    ],
    [
      "today",
      "cancelled",
      "No jobs today",
      "Jobs called off before completion will show up here.",
    ],
    [
      "today",
      "rejected",
      "No jobs today",
      "Jobs scheduled for today will show up here.",
    ],
    [
      "today",
      "pending_approval",
      "No jobs today",
      "Jobs scheduled for today will show up here.",
    ],
    [
      "upcoming",
      "all",
      "No upcoming jobs",
      "Jobs booked for tomorrow or later will show up here.",
    ],
    [
      "overdue",
      "all",
      "Nothing overdue",
      "Jobs past their date that were never finished will show up here.",
    ],
    [
      "all",
      "pending_approval",
      "Nothing waiting for approval",
      "Jobs you create wait here until the owner approves them.",
    ],
    [
      "history",
      "completed",
      "No history yet",
      "Jobs you have marked complete will show up here.",
    ],
    [
      "history",
      "cancelled",
      "No history yet",
      "Jobs called off before completion will show up here.",
    ],
    [
      "history",
      "rejected",
      "No history yet",
      "Jobs the owner declined will show up here.",
    ],
    [
      "history",
      "all",
      "No history yet",
      "Jobs you finished, or that were cancelled or declined, will show up here.",
    ],
    [
      "history",
      "in_progress",
      "No history yet",
      "Jobs you finished, or that were cancelled or declined, will show up here.",
    ],
  ] as Array<[JobScope, JobFilter, string, string]>)(
    "%s / %s → %s",
    async (scope, filter, title, description) => {
      useJobsMock.mockReturnValue(useJobsReturn({ jobs: [], scope, filter }));
      useMyProfileMock.mockReturnValue(profileReturn());
      const renderer = await mountScreen();
      const empty = renderer.root.findByType(EmptyState);
      expect(empty.props.title).toBe(title);
      expect(empty.props.description).toBe(description);
    }
  );

  it("an empty list drops the list padding (EmptyState brings its own inset)", async () => {
    useJobsMock.mockReturnValue(useJobsReturn({ jobs: [] }));
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const list = renderer.root.findByType(FlatList);
    const flat = StyleSheet.flatten(
      list.props.contentContainerStyle as never
    ) as Record<string, unknown>;
    expect(flat.flexGrow).toBe(1);
    expect(flat.paddingHorizontal).toBe(0);
  });
});

describe("TechJobsScreen — scope changes", () => {
  it("re-tapping the current segment is a no-op; Pending loads scope all + pending filter", async () => {
    const loadJobs = jest.fn();
    useJobsMock.mockReturnValue(
      useJobsReturn({ scope: "today", filter: "scheduled", loadJobs })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const control = renderer.root.findByType(SegmentedControl);

    control.props.onChange("today");
    expect(loadJobs).not.toHaveBeenCalled();

    control.props.onChange("pending");
    expect(loadJobs).toHaveBeenCalledWith("all", "pending_approval");

    control.props.onChange("upcoming");
    expect(loadJobs).toHaveBeenLastCalledWith("upcoming", "all");
  });

  it("leaving Pending resets the illegal pending filter to all for a day scope", async () => {
    const loadJobs = jest.fn();
    useJobsMock.mockReturnValue(
      useJobsReturn({
        scope: "all",
        filter: "pending_approval",
        loadJobs,
      })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const control = renderer.root.findByType(SegmentedControl);

    // Pending is the current effective segment while scope is all.
    control.props.onChange("pending");
    expect(loadJobs).not.toHaveBeenCalled();

    control.props.onChange("today");
    expect(loadJobs).toHaveBeenCalledWith("today", "all");
  });

  it("Today → History keeps a History-valid chip", async () => {
    const loadJobs = jest.fn();
    useJobsMock.mockReturnValue(
      useJobsReturn({ scope: "today", filter: "completed", loadJobs })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    renderer.root.findByType(SegmentedControl).props.onChange("history");
    expect(loadJobs).toHaveBeenCalledWith("history", "completed");
  });
});

describe("TechJobsScreen — loading, failures and refresh", () => {
  it("shows the spinner while loading, and no empty state", async () => {
    useJobsMock.mockReturnValue(useJobsReturn({ isLoading: true, jobs: [] }));
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
    expect(renderer.root.findAllByType(EmptyState)).toHaveLength(0);
  });

  it("a first-load failure replaces the empty state with the error + Retry that forces profile", async () => {
    const refresh = jest.fn().mockResolvedValue(undefined);
    useJobsMock.mockReturnValue(
      useJobsReturn({
        jobs: [],
        isLoading: false,
        error: "Network down",
        refresh,
      })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();

    expect(renderer.root.findAllByType(EmptyState)).toHaveLength(0);
    expect(renderer.root.findByType(InlineError).props.message).toBe(
      "Network down"
    );
    const retry = renderer.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Retry");
    expect(retry).toBeDefined();
    await ReactTestRenderer.act(async () => {
      retry!.props.onPress();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(loadMyProfileMock).toHaveBeenCalledWith({ force: true });
  });

  it("a failed refresh with rows shows a dismissible banner; a new error re-shows it", async () => {
    const store = useJobsReturn({ error: "Stale rows" });
    useJobsMock.mockReturnValue(store);
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const banner = renderer.root.findByType(InlineError);
    expect(banner.props.message).toBe("Stale rows");
    ReactTestRenderer.act(() => {
      banner.props.onDismiss();
    });
    expect(renderer.root.findAllByType(InlineError)).toHaveLength(0);

    useJobsMock.mockReturnValue({ ...store, error: "New failure" });
    await ReactTestRenderer.act(async () => {
      renderer.update(
        React.createElement(TechJobsScreen, {
          navigation: {
            navigate: mockNavigate,
            goBack: mockGoBack,
            setParams: mockSetParams,
          },
          route: { key: "History", name: "History", params: undefined },
        } as never)
      );
    });
    expect(renderer.root.findByType(InlineError).props.message).toBe(
      "New failure"
    );
  });

  it("pull-to-refresh keeps its local spinner until refresh settles and forces the profile", async () => {
    let resolveRefresh!: () => void;
    const refresh = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    useJobsMock.mockReturnValue(useJobsReturn({ refresh }));
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const control = renderer.root.findByType(RefreshControl);
    expect(control.props.refreshing).toBe(false);
    ReactTestRenderer.act(() => {
      control.props.onRefresh();
    });
    expect(renderer.root.findByType(RefreshControl).props.refreshing).toBe(
      true
    );
    expect(loadMyProfileMock).toHaveBeenCalledWith({ force: true });
    await ReactTestRenderer.act(async () => {
      resolveRefresh();
    });
    expect(renderer.root.findByType(RefreshControl).props.refreshing).toBe(
      false
    );
  });

  it("end-of-list loadMore fires and the loading-more footer shows a spinner only while loading more", async () => {
    const loadMoreJobs = jest.fn();
    useJobsMock.mockReturnValue(
      useJobsReturn({ loadMoreJobs, isLoadingMore: false })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    const idle = await mountScreen();
    const idleList = idle.root.findByType(FlatList);
    expect(idleList.props.ListFooterComponent).toBeUndefined();
    idleList.props.onEndReached();
    expect(loadMoreJobs).toHaveBeenCalledTimes(1);

    useJobsMock.mockReturnValue(
      useJobsReturn({ loadMoreJobs, isLoadingMore: true })
    );
    const loading = await mountScreen();
    const loadingList = loading.root.findByType(FlatList);
    expect(
      elementContainsType(
        loadingList.props.ListFooterComponent,
        ActivityIndicator
      )
    ).toBe(true);
  });
});

describe("TechJobsScreen — header, navigation and deep link", () => {
  it("the bell shows the unread badge (capped at 99+) and opens Notifications", async () => {
    mockUnreadCount = 120;
    useJobsMock.mockReturnValue(useJobsReturn());
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const allText = renderer.root
      .findAllByType(Text)
      .map((t) =>
        Array.isArray(t.props.children)
          ? t.props.children.join("")
          : String(t.props.children)
      )
      .join(" ");
    expect(allText).toContain("99+");

    const bell = renderer.root
      .findAllByProps({ label: "Notifications" })
      .find((n) => typeof n.props.onPress === "function");
    ReactTestRenderer.act(() => {
      bell!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("Notifications");
  });

  it("the badge hides when there is no unread count (0 or null)", async () => {
    useJobsMock.mockReturnValue(useJobsReturn());
    useMyProfileMock.mockReturnValue(profileReturn());
    for (const count of [0, null]) {
      mockUnreadCount = count;
      const renderer = await mountScreen();
      const bell = renderer.root
        .findAllByProps({ label: "Notifications" })
        .find((n) => typeof n.props.onPress === "function");
      expect(bell!.findAllByType(Text)).toHaveLength(0);
    }
  });

  it("pressing a job card navigates to the job detail", async () => {
    const job = makeJob();
    useJobsMock.mockReturnValue(useJobsReturn({ jobs: [job] }));
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const card = renderer.root.findAll(
      (n) => n.props.job?.id === "j-1" && typeof n.props.onPress === "function"
    )[0];
    expect(card).toBeDefined();
    ReactTestRenderer.act(() => {
      card.props.onPress(job);
    });
    expect(mockNavigate).toHaveBeenCalledWith("TechJobDetail", {
      jobId: "j-1",
    });
  });

  it("a History deep link without a filter keeps the current valid filter and clears params", async () => {
    const loadJobs = jest.fn();
    useJobsMock.mockReturnValue(
      useJobsReturn({ scope: "today", filter: "completed", loadJobs })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    mockRouteParams = { scope: "history" };
    await mountScreen();
    await ReactTestRenderer.act(async () => {
      focusEffects.splice(0).forEach((effect) => effect());
    });
    expect(loadJobs).toHaveBeenCalledWith("history", "completed");
    expect(loadJobs).toHaveBeenCalledWith();
    expect(mockSetParams).toHaveBeenCalledWith({
      scope: undefined,
      filter: undefined,
    });
    expect(loadMyProfileMock).toHaveBeenCalled();
    expect(mockLoadUnreadCount).toHaveBeenCalled();
  });

  it("a Pending scope renders the JobCards with the upcoming meta", async () => {
    useJobsMock.mockReturnValue(
      useJobsReturn({ scope: "all", filter: "pending_approval" })
    );
    useMyProfileMock.mockReturnValue(profileReturn());
    const renderer = await mountScreen();
    const card = renderer.root.findAll((n) => n.props.job?.id === "j-1")[0];
    expect(card.props.scope).toBe("upcoming");
    expect(renderer.root.findByType(PendingJobsRow).props.active).toBe(true);
  });
});

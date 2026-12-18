/**
 * JobsScreen — remaining screen wiring not covered by the root Jobs suite:
 *
 *  - the history empty-state copy for the cancelled and rejected filters;
 *  - the header back chevron: pops when there is history, otherwise lands on
 *    MainTabs;
 *  - the Pending segment's row tap forwards the job id to JobDetail;
 *  - pressing the already-selected segment is a no-op (no duplicate load);
 *  - a null profile still renders with a zero overdue badge;
 *  - loading the next page shows the list footer spinner.
 */
let mockCanWrite = true;
let mockIsAdmin = true;
let mockProfile: {
  technicians: Array<{ id: string; name: string; avatarUrl?: string | null }>;
  jobCounts: {
    today: number;
    upcoming: number;
    overdue: number;
    completed: number;
    cancelled: number;
  };
} | null = {
  technicians: [],
  jobCounts: {
    today: 0,
    upcoming: 0,
    overdue: 0,
    completed: 0,
    cancelled: 0,
  },
};

jest.mock("../auth/useRole", () => ({
  ...jest.requireActual("../auth/useRole"),
  useCanWrite: () => mockCanWrite,
  useSessionRole: () => (mockIsAdmin ? "company_admin" : "viewer"),
  isAdminRole: (role: string) => role === "company_admin",
}));

jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return {
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
  };
});

jest.mock("../../hooks", () => ({
  useNow: () => Date.now(),
}));

jest.mock("../../services", () => ({
  jobService: { list: jest.fn(), create: jest.fn() },
}));

jest.mock("../notifications", () => ({
  useNotifications: () => ({
    unreadCount: null,
    loadUnreadCount: jest.fn(),
  }),
}));

jest.mock("../profile", () => ({
  useMyProfile: () => ({
    profile: mockProfile,
    isLoading: false,
    error: null,
  }),
  loadMyProfile: jest.fn(),
}));

jest.mock("../customers", () => ({
  useCustomers: () => ({
    customers: [],
    isLoading: false,
    error: null,
    hasLoaded: true,
  }),
}));

jest.mock("./useApprovalQueue", () => ({
  useApprovalQueue: () => ({
    items: [],
    nextCursor: null,
    hasMore: false,
    isLoading: false,
    isLoadingMore: false,
    error: null,
    hasLoaded: true,
    lastLoadedAt: 0,
    employeeId: null,
    olderThanHours: null,
    refresh: jest.fn(),
    loadMore: jest.fn(),
  }),
  loadApprovalQueue: jest.fn(),
  setQueueFilter: jest.fn(),
  clearApprovalQueue: jest.fn(),
  removeApprovalQueueItem: jest.fn(),
}));

jest.mock("./components/PendingQueue", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    PendingQueue: (props: { onOpenJob: (id: string) => void }) =>
      ReactLib.createElement(View, { testID: "pending-queue", ...props }),
  };
});

jest.mock("../push/PushEnableCard", () => ({
  PushEnableCard: () => null,
  PUSH_CARD_CLEARANCE: 0,
}));

import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { FlatList, Text } from "react-native";
import JobsScreen from "./JobsScreen";
import { clearJobs } from "./useJobs";
import { SegmentedControl } from "../../components/ui";
import { StatusFilterBar } from "./components/StatusFilterBar";
import { jobService } from "../../services";
import type { ApiJob, Paginated } from "../../services";

const list = jobService.list as jest.Mock;

function makeJob(id: string): ApiJob {
  return {
    id,
    jobNumber: `JB-2026-${id}`,
    tenantId: "t1",
    customerId: "cust-1",
    technicianId: "tech-1",
    serviceLocation: "Chennai",
    skill: { id: "s-1", name: "Plumbing" },
    scheduledStart: "2026-09-03T10:00:00Z",
    scheduledEnd: null,
    status: "completed",
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: `Description ${id}`,
    notesForTechnician: null,
    createdAt: "2026-09-03T09:00:00Z",
    completedAt: "2026-09-03T11:00:00Z",
    updatedAt: "2026-09-03T11:00:00Z",
  };
}

function page(jobs: ApiJob[], nextCursor: string | null): Paginated<ApiJob> {
  return { data: jobs, nextCursor, hasMore: nextCursor !== null };
}

const mounted: ReactTestRenderer[] = [];

async function mountScreen(
  navigation: Record<string, unknown> = {
    navigate: jest.fn(),
    setParams: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn(() => true),
  }
) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <JobsScreen
        navigation={navigation as never}
        route={{ params: undefined } as never}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, navigation };
}

function renderedText(root: ReactTestInstance): string[] {
  const out: string[] = [];
  const collect = (children: unknown) => {
    if (typeof children === "string" || typeof children === "number") {
      out.push(String(children));
    } else if (Array.isArray(children)) {
      children.forEach(collect);
    }
  };
  root.findAllByType(Text).forEach((node) => {
    if (typeof node.props.children === "string") out.push(node.props.children);
    else collect(node.props.children);
  });
  return out;
}

beforeEach(() => {
  jest.clearAllMocks();
  clearJobs();
  mockCanWrite = true;
  mockIsAdmin = true;
  mockProfile = {
    technicians: [],
    jobCounts: {
      today: 0,
      upcoming: 0,
      overdue: 0,
      completed: 0,
      cancelled: 0,
    },
  };
  list.mockResolvedValue(page([], null));
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("empty history states", () => {
  it("shows cancelled-specific and rejected-specific empty history copy", async () => {
    const { root } = await mountScreen();
    await act(async () => {
      root.findByType(SegmentedControl).props.onChange("history");
    });
    const bar = () => root.findByType(StatusFilterBar);
    await act(async () => {
      bar().props.onChange("cancelled");
    });
    let copy = renderedText(root).join(" ");
    expect(copy).toContain("No history yet");
    expect(copy).toContain(
      "Jobs called off before completion will show up here."
    );

    await act(async () => {
      bar().props.onChange("rejected");
    });
    copy = renderedText(root).join(" ");
    expect(copy).toContain("No history yet");
    expect(copy).toContain("Jobs declined on review will show up here.");
  });
});

describe("header and segment wiring", () => {
  it("back pops when there is history", async () => {
    const canGoBack = jest.fn(() => true);
    const goBack = jest.fn();
    const { root } = await mountScreen({
      navigate: jest.fn(),
      setParams: jest.fn(),
      goBack,
      canGoBack,
    });
    const back = root.findAll(
      (node) =>
        node.props.label === "Go back" &&
        typeof node.props.onPress === "function"
    )[0]!;
    act(() => {
      back.props.onPress();
    });
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it("back lands on MainTabs at the root stack", async () => {
    const navigate = jest.fn();
    const { root } = await mountScreen({
      navigate,
      setParams: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn(() => false),
    });
    const back = root.findAll(
      (node) =>
        node.props.label === "Go back" &&
        typeof node.props.onPress === "function"
    )[0]!;
    act(() => {
      back.props.onPress();
    });
    expect(navigate).toHaveBeenCalledWith("MainTabs");
  });

  it("Pending queue row taps open JobDetail with the job id", async () => {
    const navigate = jest.fn();
    const { root } = await mountScreen({
      navigate,
      setParams: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn(() => true),
    });
    await act(async () => {
      root.findByType(SegmentedControl).props.onChange("pending");
    });
    const queue = root.findByProps({ testID: "pending-queue" });
    act(() => {
      queue.props.onOpenJob("q-42");
    });
    expect(navigate).toHaveBeenCalledWith("JobDetail", { jobId: "q-42" });
  });

  it("selecting the already active segment does not fire another jobs load", async () => {
    const { root } = await mountScreen();
    const callsBefore = list.mock.calls.length;
    await act(async () => {
      root.findByType(SegmentedControl).props.onChange("today");
    });
    expect(list.mock.calls.length).toBe(callsBefore);
  });

  it("renders harmlessly when the profile is null (zero overdue badge)", async () => {
    mockProfile = null;
    const { root } = await mountScreen();
    const options = root.findByType(SegmentedControl).props.options as Array<{
      value: string;
      badge?: number;
    }>;
    expect(options.find((o) => o.value === "overdue")?.badge).toBeUndefined();
    expect(renderedText(root).join(" ")).toContain("No jobs yet");
  });
});

describe("pagination footer", () => {
  it("shows the footer spinner while the next page is loading", async () => {
    let resolveNext!: (value: Paginated<ApiJob>) => void;
    list
      .mockResolvedValueOnce(page([makeJob("a")], "cursor-1"))
      .mockReturnValueOnce(
        new Promise<Paginated<ApiJob>>((resolve) => {
          resolveNext = resolve;
        })
      );
    const { root } = await mountScreen();
    const flatList = () => root.findByType(FlatList);
    expect(flatList().props.ListFooterComponent).toBeUndefined();

    act(() => {
      void flatList().props.onEndReached();
    });
    await act(async () => {
      await Promise.resolve();
    });
    // Re-render after the store flips isLoadingMore; footer becomes a spinner.
    await act(async () => {
      expect(root.findByType(FlatList).props.ListFooterComponent).toBeDefined();
    });

    await act(async () => {
      resolveNext(page([makeJob("b")], null));
    });
    expect(root.findByType(FlatList).props.ListFooterComponent).toBeUndefined();
  });
});

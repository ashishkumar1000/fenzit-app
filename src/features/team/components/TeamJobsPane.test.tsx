/**
 * TeamJobsPane — the Jobs segment's wiring (Epic 24, 24-5): the decision
 * matrix, the RejectJobSheet flow (a failure keeps the sheet open with the
 * typed reason and the error inside), and the announced count.
 */
import { act, create } from "react-test-renderer";
import type ReactTestRenderer from "react-test-renderer";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
} from "react-native";
import { Button, InlineError, Skeleton } from "../../../components/ui";
import type { ApiJob } from "../../../services";
import { RejectJobSheet } from "../../jobDetail/components/RejectJobSheet";
import { TeamJobApprovalCard } from "./TeamJobApprovalCard";
import { TeamJobsPane } from "./TeamJobsPane";

let mockQueue: Record<string, unknown> = {};

jest.mock("../useTeamJobQueue", () => ({
  useTeamJobQueue: () => mockQueue,
}));

function makeQueue(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    items: [],
    loading: false,
    error: null,
    refreshing: false,
    loadingMore: false,
    loadMoreError: false,
    notice: null,
    actionError: null,
    busyId: null,
    clearNotice: jest.fn(),
    clearActionError: jest.fn(),
    retry: jest.fn(),
    onRefresh: jest.fn(),
    loadMore: jest.fn(),
    decide: jest.fn().mockResolvedValue({ ok: true }),
    ...overrides,
  };
}

function makeJob(overrides: Partial<ApiJob> = {}): ApiJob {
  return {
    id: "j1",
    jobNumber: "JB-2026-0007",
    tenantId: "t1",
    customerId: "c1",
    customer: { id: "c1", name: "Asha Rao" },
    technicianId: null,
    serviceLocation: "12 Anna Nagar",
    scheduledStart: "2026-12-07T04:30:00.000Z",
    scheduledEnd: "2026-12-07T05:30:00.000Z",
    status: "pending_approval",
    completedAt: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
    createdBy: "u-riya",
    skill: { id: "s1", name: "Plumbing" },
    decision: { canDecide: true, reason: null },
    ...overrides,
  } as ApiJob;
}

const team = {
  managerId: "u-owner",
  managerName: "PQA Owner Ashok Rao",
  chain: [],
  headcount: 1,
  directReports: 1,
  members: [
    {
      userId: "u-riya",
      name: "Riya Nair",
      employeeCode: "EMP-004",
      status: "active",
      avatarUrl: null,
    },
  ],
};

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function renderPane(
  options: {
    team?: typeof team;
    onCountChange?: jest.Mock;
    onOpenJob?: jest.Mock;
  } = {}
): Promise<ReactTestRenderer.ReactTestRenderer> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <TeamJobsPane
        team={options.team ?? team}
        enabled
        onCountChange={options.onCountChange}
        onOpenJob={options.onOpenJob ?? jest.fn()}
      />
    );
  });
  mounted.push(renderer);
  return renderer;
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
});

function texts(renderer: ReactTestRenderer.ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children.join("")
        : String(node.props.children ?? "")
    );
}

beforeEach(() => {
  mockQueue = makeQueue();
});

it("names the creator from the directory and approves inline", async () => {
  const decide = jest.fn().mockResolvedValue({ ok: true });
  const job = makeJob();
  mockQueue = makeQueue({ items: [job], decide });
  const renderer = await renderPane();

  const card = renderer.root.findAllByType(TeamJobApprovalCard)[0];
  expect(card.props.fromName).toBe("Riya Nair");

  await act(async () => {
    card.props.onApprove();
  });
  expect(decide).toHaveBeenCalledWith(job, "approve");
});

it("a row someone closer owns is read-only and offers no decline", async () => {
  mockQueue = makeQueue({
    items: [
      makeJob({ decision: { canDecide: false, reason: "higher_manager" } }),
    ],
  });
  const renderer = await renderPane();

  const card = renderer.root.findAllByType(TeamJobApprovalCard)[0];
  expect(card.props.readOnlyNote).toBe("Someone closer to Riya decides this.");
  expect(card.props.onApprove).toBeUndefined();
  expect(card.props.onDecline).toBeUndefined();
});

it("opens the reject sheet from the card", async () => {
  mockQueue = makeQueue({ items: [makeJob()] });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(TeamJobApprovalCard)[0].props.onDecline();
  });

  const sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  expect(sheet.props.visible).toBe(true);
  expect(sheet.props.employeeName).toBe("Riya Nair");
});

it("a failed decline keeps the sheet open with the typed reason and the error inside", async () => {
  const decide = jest.fn().mockResolvedValue({
    ok: false,
    kind: "error",
    message: "Couldn't reach the server.",
  });
  mockQueue = makeQueue({ items: [makeJob()], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(TeamJobApprovalCard)[0].props.onDecline();
  });
  await act(async () => {
    renderer.root
      .findAllByType(RejectJobSheet)[0]
      .props.onConfirm("Overbooked");
  });

  expect(decide).toHaveBeenCalledWith(
    expect.objectContaining({ id: "j1" }),
    "reject",
    "Overbooked"
  );
  const sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  expect(sheet.props.visible).toBe(true);
  expect(sheet.props.error).toBe("Couldn't reach the server.");
});

it("a successful decline closes the sheet", async () => {
  const decide = jest.fn().mockResolvedValue({ ok: true });
  mockQueue = makeQueue({ items: [makeJob()], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(TeamJobApprovalCard)[0].props.onDecline();
  });
  await act(async () => {
    renderer.root.findAllByType(RejectJobSheet)[0].props.onConfirm("");
  });

  expect(renderer.root.findAllByType(RejectJobSheet)[0].props.visible).toBe(
    false
  );
});

it("announces the actionable count for the segment label", async () => {
  mockQueue = makeQueue({
    items: [
      makeJob({ id: "j1" }),
      makeJob({
        id: "j2",
        decision: { canDecide: false, reason: "higher_manager" },
      }),
    ],
  });
  const onCountChange = jest.fn();
  await renderPane({ onCountChange });

  expect(onCountChange).toHaveBeenLastCalledWith(1);
});

it("a failed refresh with rows on screen keeps them and shows the stale banner", async () => {
  mockQueue = makeQueue({
    items: [makeJob()],
    error: "Couldn't load job requests.",
  });
  const renderer = await renderPane();

  expect(renderer.root.findAllByType(TeamJobApprovalCard)).toHaveLength(1);
  expect(
    renderer.root.findAllByType(InlineError).map((e) => e.props.message)
  ).toContain("Couldn't load job requests.");
});

it("shows a skeleton and announces a null count while the first page loads", async () => {
  const onCountChange = jest.fn();
  mockQueue = makeQueue({ loading: true, items: [makeJob()] });
  const renderer = await renderPane({ onCountChange });

  expect(renderer.root.findAllByType(Skeleton)).toHaveLength(1);
  expect(renderer.root.findAllByType(FlatList)).toHaveLength(0);
  expect(onCountChange).toHaveBeenLastCalledWith(null);
});

it("a failed first load shows the error and a working Retry", async () => {
  const retry = jest.fn();
  mockQueue = makeQueue({
    items: [],
    error: "Couldn't load job requests.",
    retry,
  });
  const renderer = await renderPane();

  expect(
    renderer.root.findAllByType(InlineError).map((e) => e.props.message)
  ).toContain("Couldn't load job requests.");
  const retryButton = renderer.root
    .findAllByType(Button)
    .find((button) => button.props.children === "Retry");
  expect(retryButton).toBeDefined();
  act(() => {
    retryButton!.props.onPress();
  });
  expect(retry).toHaveBeenCalledTimes(1);
});

it("shows the empty state when no job is waiting", async () => {
  mockQueue = makeQueue({ items: [] });
  const renderer = await renderPane();

  expect(texts(renderer)).toContain("Nothing waiting for you");
  expect(texts(renderer)).toContain(
    "Jobs your team submits for approval will show up here."
  );
});

it("renders the load-more footer states and wires Retry to loadMore", async () => {
  const loadMore = jest.fn().mockResolvedValue(undefined);
  mockQueue = makeQueue({
    items: [makeJob()],
    loadingMore: true,
    loadMore,
  });
  const loadingRenderer = await renderPane();
  expect(
    loadingRenderer.root.findAllByType(ActivityIndicator).length
  ).toBeGreaterThan(0);

  mockQueue = makeQueue({
    items: [makeJob()],
    loadMoreError: true,
    loadMore,
  });
  const errorRenderer = await renderPane();
  expect(texts(errorRenderer)).toContain("Couldn't load more jobs.");
  const retry = errorRenderer.root
    .findAllByType(Button)
    .find((button) => button.props.children === "Retry");
  expect(retry).toBeDefined();
  await act(async () => {
    retry!.props.onPress();
  });
  expect(loadMore).toHaveBeenCalledTimes(1);
});

it("wires onEndReached and pull-to-refresh to the queue", async () => {
  const loadMore = jest.fn().mockResolvedValue(undefined);
  const onRefresh = jest.fn();
  mockQueue = makeQueue({ items: [makeJob()], loadMore, onRefresh });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findByType(FlatList).props.onEndReached();
  });
  expect(loadMore).toHaveBeenCalledTimes(1);
  await act(async () => {
    renderer.root.findByType(RefreshControl).props.onRefresh();
  });
  expect(onRefresh).toHaveBeenCalledTimes(1);
});

it("shows the notice and action-error banners with their dismiss handlers", async () => {
  const clearNotice = jest.fn();
  const clearActionError = jest.fn();
  mockQueue = makeQueue({
    items: [makeJob()],
    notice: "This job was already handled",
    actionError: "Not allowed",
    clearNotice,
    clearActionError,
  });
  const renderer = await renderPane();

  const errors = renderer.root.findAllByType(InlineError);
  const notice = errors.find(
    (e) => e.props.message === "This job was already handled"
  );
  const action = errors.find((e) => e.props.message === "Not allowed");
  expect(notice).toBeDefined();
  expect(action).toBeDefined();
  act(() => {
    notice!.props.onDismiss();
  });
  expect(clearNotice).toHaveBeenCalledTimes(1);
  act(() => {
    action!.props.onDismiss();
  });
  expect(clearActionError).toHaveBeenCalledTimes(1);
});

it("falls back to neutral names, passes busy state, and opens the job on press", async () => {
  const onOpenJob = jest.fn();
  const teamWithBlank = {
    ...team,
    members: [
      {
        userId: "u-blank",
        name: "   ",
        employeeCode: "EMP-010",
        status: "active",
        avatarUrl: null,
      },
    ],
  };
  mockQueue = makeQueue({
    items: [
      makeJob({ id: "j-null", createdBy: null }),
      makeJob({
        id: "j-unknown",
        createdBy: "u-missing",
        customer: { id: "c", name: "  " },
      }),
      makeJob({ id: "j-blank", createdBy: "u-blank" }),
    ],
    busyId: "j-null",
  });
  const renderer = await renderPane({ team: teamWithBlank, onOpenJob });
  const cards = renderer.root.findAllByType(TeamJobApprovalCard);

  expect(cards.map((card) => card.props.fromName)).toEqual([
    "Team member",
    "Team member",
    "Team member",
  ]);
  expect(cards[1].props.customerName).toBe("Customer");
  expect(cards[0].props.approving).toBe(true);
  expect(cards[1].props.approving).toBe(false);

  act(() => {
    cards[0].props.onPress();
  });
  expect(onOpenJob).toHaveBeenCalledWith("j-null");
});

it("a row without a server decision offers no actions and no read-only note", async () => {
  mockQueue = makeQueue({
    items: [makeJob({ decision: undefined })],
  });
  const renderer = await renderPane();
  const card = renderer.root.findAllByType(TeamJobApprovalCard)[0];

  expect(card.props.readOnlyNote).toBeNull();
  expect(card.props.onApprove).toBeUndefined();
  expect(card.props.onDecline).toBeUndefined();
});

it("a handled rejection closes the sheet and clears the stale action error", async () => {
  const clearActionError = jest.fn();
  const decide = jest.fn().mockResolvedValue({
    ok: false,
    kind: "handled",
    message: "This job was already handled",
  });
  mockQueue = makeQueue({ items: [makeJob()], decide, clearActionError });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(TeamJobApprovalCard)[0].props.onDecline();
  });
  await act(async () => {
    renderer.root
      .findAllByType(RejectJobSheet)[0]
      .props.onConfirm("Overbooked");
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(decide).toHaveBeenCalledWith(
    expect.objectContaining({ id: "j1" }),
    "reject",
    "Overbooked"
  );
  expect(clearActionError).toHaveBeenCalledTimes(1);
  expect(renderer.root.findAllByType(RejectJobSheet)[0].props.visible).toBe(
    false
  );
});

it("blocks closing while a rejection is submitting, keeps a failure open, then closes", async () => {
  let resolveDecide!: (result: {
    ok: false;
    kind: "error";
    message: string;
  }) => void;
  const decide = jest.fn(
    () =>
      new Promise<{ ok: false; kind: "error"; message: string }>((resolve) => {
        resolveDecide = resolve;
      })
  );
  mockQueue = makeQueue({ items: [makeJob()], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(TeamJobApprovalCard)[0].props.onDecline();
  });
  let sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  act(() => {
    sheet.props.onConfirm("Overbooked");
  });
  sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  expect(sheet.props.submitting).toBe(true);
  expect(sheet.props.visible).toBe(true);

  // A close request mid-write is swallowed.
  act(() => {
    sheet.props.onClose();
  });
  sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  expect(sheet.props.visible).toBe(true);

  await act(async () => {
    resolveDecide({
      ok: false,
      kind: "error",
      message: "Couldn't reach the server.",
    });
    await Promise.resolve();
    await Promise.resolve();
  });
  sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  expect(sheet.props.visible).toBe(true);
  expect(sheet.props.submitting).toBe(false);
  expect(sheet.props.error).toBe("Couldn't reach the server.");

  act(() => {
    sheet.props.onClose();
  });
  sheet = renderer.root.findAllByType(RejectJobSheet)[0];
  expect(sheet.props.visible).toBe(false);
  expect(sheet.props.error).toBeNull();

  // With no rejecting row, a stray confirm is ignored.
  act(() => {
    sheet.props.onConfirm("ignored");
  });
  expect(decide).toHaveBeenCalledTimes(1);
});

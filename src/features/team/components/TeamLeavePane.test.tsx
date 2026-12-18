/**
 * TeamLeavePane — the Leave segment's wiring (Epic 24, 24-5): the queue's
 * four postures, the per-row decision matrix (inline Approve, Decline →
 * the sheet's reason stage), the read-only note, and the announced count.
 */
import { act, create } from "react-test-renderer";
import type ReactTestRenderer from "react-test-renderer";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
} from "react-native";
import { InlineError, Button, Skeleton } from "../../../components/ui";
import { LeaveRequestCard } from "../../attendance/leave/LeaveRequestCard";
import { LeaveDetailSheet } from "../../attendance/leave/LeaveDetailSheet";
import type { LeaveRequestRow } from "../../../services";
import { TeamLeavePane } from "./TeamLeavePane";

let mockQueue: Record<string, unknown> = {};

jest.mock("../useTeamLeaveQueue", () => ({
  useTeamLeaveQueue: () => mockQueue,
}));

jest.mock("../useTeammatesOff", () => ({
  useTeammatesOff: () => ({ line: null }),
}));

jest.mock("../../attendance/leave/useDetailBalances", () => ({
  useDetailBalances: () => ({ balances: [], loading: false, error: null }),
}));

jest.mock("../../attendance/leave/LeaveBalancesCard", () => ({
  LeaveBalancesCard: () => null,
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

function makeRow(overrides: Partial<LeaveRequestRow> = {}): LeaveRequestRow {
  return {
    id: "r1",
    employeeId: "u-riya",
    employeeName: "Riya Nair",
    employeeCode: "EMP-004",
    startDate: "2026-12-07",
    endDate: "2026-12-07",
    part: "full_day",
    reason: "Family event",
    status: "pending",
    workingDays: 1,
    totalDays: 1,
    leaveTypeName: "Casual leave",
    decision: { canDecide: true, reason: null },
    dates: [],
    ...overrides,
  } as LeaveRequestRow;
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function renderPane(
  onCountChange = jest.fn()
): Promise<ReactTestRenderer.ReactTestRenderer> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <TeamLeavePane myId="u-me" enabled onCountChange={onCountChange} />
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
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children)
    );
}

beforeEach(() => {
  mockQueue = makeQueue();
});

it("a failed first load shows the error and Retry", async () => {
  const retry = jest.fn();
  mockQueue = makeQueue({ error: "Couldn't load leave requests.", retry });
  const renderer = await renderPane();

  expect(renderer.root.findAllByType(InlineError)).toHaveLength(1);
  expect(texts(renderer)).toContain("Couldn't load leave requests.");
  const retryButton = renderer.root
    .findAllByType(Button)
    .find((button) => button.props.children === "Retry");
  expect(retryButton).toBeDefined();
  retryButton!.props.onPress();
  expect(retry).toHaveBeenCalled();
});

it("a failed refresh with rows on screen keeps them and says why they may be stale", async () => {
  mockQueue = makeQueue({
    items: [makeRow()],
    error: "Couldn't load leave requests.",
  });
  const renderer = await renderPane();

  expect(renderer.root.findAllByType(LeaveRequestCard)).toHaveLength(1);
  expect(texts(renderer)).toContain("Couldn't load leave requests.");
});

it("approves inline with the row instance", async () => {
  const decide = jest.fn().mockResolvedValue({ ok: true });
  const row = makeRow();
  mockQueue = makeQueue({ items: [row], decide });
  const renderer = await renderPane();

  const card = renderer.root.findAllByType(LeaveRequestCard)[0];
  await act(async () => {
    card.props.onApprove();
  });

  expect(decide).toHaveBeenCalledWith(row, "approve");
});

it("Decline opens the detail sheet at the reason stage", async () => {
  mockQueue = makeQueue({ items: [makeRow()] });
  const renderer = await renderPane();

  const card = renderer.root.findAllByType(LeaveRequestCard)[0];
  await act(async () => {
    card.props.onDecline();
  });

  const sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(true);
  expect(sheet.props.openStage).toBe("reject");
});

it("a row someone closer owns is carded read-only and opens the plain detail", async () => {
  mockQueue = makeQueue({
    items: [
      makeRow({ decision: { canDecide: false, reason: "higher_manager" } }),
    ],
  });
  const renderer = await renderPane();

  const card = renderer.root.findAllByType(LeaveRequestCard)[0];
  expect(card.props.readOnlyNote).toBe("Someone closer to Riya decides this.");
  expect(card.props.onApprove).toBeUndefined();
  expect(card.props.onDecline).toBeUndefined();

  await act(async () => {
    card.props.onPress();
  });
  expect(renderer.root.findAllByType(LeaveDetailSheet)[0].props.openStage).toBe(
    "detail"
  );
});

it("announces the actionable count for the segment label", async () => {
  mockQueue = makeQueue({
    items: [
      makeRow({ id: "r1" }),
      makeRow({
        id: "r2",
        decision: { canDecide: false, reason: "higher_manager" },
      }),
    ],
  });
  const onCountChange = jest.fn();
  await renderPane(onCountChange);

  expect(onCountChange).toHaveBeenLastCalledWith(1);
});

it("shows a skeleton and announces a null count while the first page loads", async () => {
  const onCountChange = jest.fn();
  mockQueue = makeQueue({ loading: true, items: [makeRow()] });
  const renderer = await renderPane(onCountChange);

  expect(renderer.root.findAllByType(Skeleton)).toHaveLength(1);
  expect(renderer.root.findAllByType(FlatList)).toHaveLength(0);
  expect(onCountChange).toHaveBeenLastCalledWith(null);
});

it("shows the empty state when no leave request is waiting", async () => {
  mockQueue = makeQueue({ items: [] });
  const renderer = await renderPane();

  const copy = texts(renderer);
  expect(copy).toContain("Nothing waiting for you");
  expect(copy).toContain("Leave requests from your team will show up here.");
});

it("renders the load-more footer in both loading and error states and wires its Retry", async () => {
  const loadMore = jest.fn().mockResolvedValue(undefined);
  mockQueue = makeQueue({
    items: [makeRow()],
    loadingMore: true,
    loadMore,
  });
  const loadingRenderer = await renderPane();
  expect(
    loadingRenderer.root.findAllByType(ActivityIndicator).length
  ).toBeGreaterThan(0);

  mockQueue = makeQueue({
    items: [makeRow()],
    loadMoreError: true,
    loadMore,
  });
  const errorRenderer = await renderPane();
  expect(texts(errorRenderer)).toContain("Couldn't load more requests.");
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
  mockQueue = makeQueue({ items: [makeRow()], loadMore, onRefresh });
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
    items: [makeRow()],
    notice: "This request was already handled",
    actionError: "Not allowed",
    clearNotice,
    clearActionError,
  });
  const renderer = await renderPane();

  const errors = renderer.root.findAllByType(InlineError);
  const notice = errors.find(
    (e) => e.props.message === "This request was already handled"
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

it("approves from the detail sheet and closes it on success", async () => {
  const decide = jest.fn().mockResolvedValue({ ok: true });
  const row = makeRow();
  mockQueue = makeQueue({ items: [row], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  let sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(true);

  await act(async () => {
    sheet.props.onApprove();
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(decide).toHaveBeenCalledWith(row, "approve", undefined);
  sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(false);
  expect(sheet.props.actionState).toEqual({ kind: "idle" });
});

it("declines from the detail sheet with the typed reason", async () => {
  const decide = jest.fn().mockResolvedValue({ ok: true });
  const row = makeRow();
  mockQueue = makeQueue({ items: [row], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  const sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  await act(async () => {
    sheet.props.onReject("Family emergency");
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(decide).toHaveBeenCalledWith(row, "reject", "Family emergency");
  expect(renderer.root.findAllByType(LeaveDetailSheet)[0].props.visible).toBe(
    false
  );
});

it("a failed write keeps the sheet open with the error state", async () => {
  const decide = jest.fn().mockResolvedValue({
    ok: false,
    kind: "error",
    message: "Not allowed",
  });
  mockQueue = makeQueue({ items: [makeRow()], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  const sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  await act(async () => {
    sheet.props.onApprove();
    await Promise.resolve();
    await Promise.resolve();
  });

  const after = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(after.props.visible).toBe(true);
  expect(after.props.actionState).toEqual({
    kind: "error",
    message: "Not allowed",
  });
});

it("an already-handled write shows the notice and Dismiss closes the sheet", async () => {
  const decide = jest.fn().mockResolvedValue({
    ok: false,
    kind: "handled",
    message: "This request was already handled",
  });
  mockQueue = makeQueue({ items: [makeRow()], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  let sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  await act(async () => {
    sheet.props.onApprove();
    await Promise.resolve();
    await Promise.resolve();
  });
  sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(true);
  expect(sheet.props.actionState).toEqual({ kind: "handled" });

  act(() => {
    sheet.props.onDismissHandled();
  });
  sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(false);
  expect(sheet.props.actionState).toEqual({ kind: "idle" });
});

it("the sheet close resets the reason stage and action state", async () => {
  mockQueue = makeQueue({ items: [makeRow()] });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onDecline();
  });
  let sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.openStage).toBe("reject");

  act(() => {
    sheet.props.onClose();
  });
  sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(false);
  expect(sheet.props.openStage).toBe("detail");
  expect(sheet.props.actionState).toEqual({ kind: "idle" });
});

it("latches one write at a time and ignores approvals when no detail is open", async () => {
  let resolveDecide!: (result: { ok: true }) => void;
  const decide = jest.fn(
    () =>
      new Promise<{ ok: true }>((resolve) => {
        resolveDecide = resolve;
      })
  );
  const row = makeRow();
  mockQueue = makeQueue({ items: [row], decide });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  let sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  act(() => {
    sheet.props.onApprove();
  });
  sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  act(() => {
    sheet.props.onApprove();
  });
  expect(decide).toHaveBeenCalledTimes(1);

  await act(async () => {
    resolveDecide({ ok: true });
    await Promise.resolve();
    await Promise.resolve();
  });
  sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.visible).toBe(false);

  // With the sheet closed there is no detail to write against.
  act(() => {
    sheet.props.onApprove();
  });
  expect(decide).toHaveBeenCalledTimes(1);
});

it("titles the balances slot with the employee first name", async () => {
  mockQueue = makeQueue({ items: [makeRow({ employeeName: "Riya Nair" })] });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  const sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.balancesSlot.props.title).toBe("Riya's leave balances");
});

it("falls back to the neutral balances title when the employee name is blank", async () => {
  mockQueue = makeQueue({ items: [makeRow({ employeeName: "" })] });
  const renderer = await renderPane();

  await act(async () => {
    renderer.root.findAllByType(LeaveRequestCard)[0].props.onPress();
  });
  const sheet = renderer.root.findAllByType(LeaveDetailSheet)[0];
  expect(sheet.props.balancesSlot.props.title).toBe("Leave balances");
});

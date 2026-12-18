/**
 * Tests for `useTeamLeaveQueue` (Epic 24, story 24-5): the subtree read goes
 * out with `status: 'pending'` and the caller's own rows never reach the
 * list; a failed first page is an error + Retry while a failed refresh keeps
 * the rows; load-more appends de-duplicated pages and a failure keeps them;
 * approve/reject remove the row, and a 409 becomes the shipped
 * "already handled" notice plus a refetch (never a dead row).
 */
import React from "react";
import { AccessibilityInfo } from "react-native";
import { act, create } from "react-test-renderer";
import { attendanceLeaveService } from "../../services";
import type { LeaveRequestRow } from "../../services";
import {
  ALREADY_HANDLED_NOTICE,
  LEAVE_QUEUE_ERROR,
  useTeamLeaveQueue,
} from "./useTeamLeaveQueue";

jest
  .spyOn(AccessibilityInfo, "announceForAccessibility")
  .mockImplementation(() => undefined);

const listOwnerLeave = jest.spyOn(attendanceLeaveService, "listOwnerLeave");
const approveLeave = jest.spyOn(attendanceLeaveService, "approveLeave");
const rejectLeave = jest.spyOn(attendanceLeaveService, "rejectLeave");

function row(
  overrides: Partial<LeaveRequestRow> & { id: string; employeeId: string }
): LeaveRequestRow {
  return {
    startDate: "2026-12-15",
    endDate: "2026-12-15",
    part: "full_day",
    reason: "Family event",
    status: "pending",
    workingDays: 1,
    totalDays: 1,
    createdBy: overrides.employeeId,
    createdAt: "2026-11-27T00:00:00Z",
    dates: [{ date: "2026-12-15", state: "pending" }],
    employeeName: "Someone",
    ...overrides,
  } as LeaveRequestRow;
}

type Queue = ReturnType<typeof useTeamLeaveQueue>;
let queue: Queue;

function Probe(props: { myId: string | null; enabled: boolean }) {
  queue = useTeamLeaveQueue(props);
  return null;
}

async function mount(props: { myId?: string | null; enabled?: boolean } = {}) {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(
      <Probe myId={props.myId ?? "me"} enabled={props.enabled ?? true} />
    );
  });
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
  listOwnerLeave.mockResolvedValue({
    data: [],
    nextCursor: null,
    hasMore: false,
  });
});

describe("useTeamLeaveQueue — read", () => {
  it("reads the pending subtree page and filters the caller own rows out", async () => {
    listOwnerLeave.mockResolvedValue({
      data: [
        row({ id: "mine", employeeId: "me" }),
        row({ id: "theirs", employeeId: "other" }),
      ],
      nextCursor: null,
      hasMore: false,
    });

    await mount({ myId: "me" });

    expect(listOwnerLeave).toHaveBeenCalledWith({
      status: "pending",
      limit: 20,
    });
    expect(queue.items.map((item) => item.id)).toEqual(["theirs"]);
    expect(queue.loading).toBe(false);
  });

  it("does not read when the segment has never been opened", async () => {
    await mount({ enabled: false });
    expect(listOwnerLeave).not.toHaveBeenCalled();
  });

  it("a failed first page is an error with a working Retry; a failed refresh keeps the rows", async () => {
    listOwnerLeave.mockRejectedValueOnce(new Error("offline"));
    await mount();
    expect(queue.error).toBe(LEAVE_QUEUE_ERROR);
    expect(queue.items).toEqual([]);

    listOwnerLeave.mockResolvedValueOnce({
      data: [row({ id: "kept", employeeId: "other" })],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      queue.retry();
    });
    expect(queue.error).toBeNull();
    expect(queue.items.map((item) => item.id)).toEqual(["kept"]);

    listOwnerLeave.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      queue.onRefresh();
    });
    expect(queue.error).toBe(LEAVE_QUEUE_ERROR);
    expect(queue.items.map((item) => item.id)).toEqual(["kept"]);
  });

  it("load-more appends the next page without duplicates and keeps rows on failure", async () => {
    listOwnerLeave
      .mockResolvedValueOnce({
        data: [row({ id: "a", employeeId: "o1" })],
        nextCursor: "c1",
        hasMore: true,
      })
      .mockResolvedValueOnce({
        data: [
          row({ id: "a", employeeId: "o1" }),
          row({ id: "b", employeeId: "o2" }),
        ],
        nextCursor: "c2",
        hasMore: true,
      })
      .mockRejectedValueOnce(new Error("offline"));

    await mount();
    expect(queue.items.map((item) => item.id)).toEqual(["a"]);

    await act(async () => {
      await queue.loadMore();
    });
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      cursor: "c1",
      limit: 20,
    });
    expect(queue.items.map((item) => item.id)).toEqual(["a", "b"]);
    expect(queue.loadingMore).toBe(false);

    listOwnerLeave.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await queue.loadMore();
    });
    expect(queue.loadMoreError).toBe(true);
    expect(queue.items.map((item) => item.id)).toEqual(["a", "b"]);
  });
});

describe("useTeamLeaveQueue — decisions", () => {
  const theirs = row({ id: "req-1", employeeId: "other" });

  async function mountWithRow() {
    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
  }

  it("approve removes the decided row", async () => {
    approveLeave.mockResolvedValue(theirs);
    await mountWithRow();

    let result!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      result = await queue.decide(theirs, "approve");
    });

    expect(approveLeave).toHaveBeenCalledWith("req-1");
    expect(result).toEqual({ ok: true });
    expect(queue.items).toEqual([]);
  });

  it("decline sends the trimmed reason, and no reason when it is blank", async () => {
    rejectLeave.mockResolvedValue(theirs);
    await mountWithRow();

    await act(async () => {
      await queue.decide(theirs, "reject", "  Understaffed that day  ");
    });
    expect(rejectLeave).toHaveBeenLastCalledWith(
      "req-1",
      "Understaffed that day"
    );

    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      queue.retry();
    });
    await act(async () => {
      await queue.decide(theirs, "reject", "   ");
    });
    expect(rejectLeave).toHaveBeenLastCalledWith("req-1", undefined);
  });

  it("a 409 becomes the already-handled notice, drops the row and re-reads the page", async () => {
    await mountWithRow();
    approveLeave.mockRejectedValue({
      status: 409,
      code: "LEAVE_NOT_PENDING",
      message: "x",
    });
    // The refetch answers the server's true state — the row is no longer pending.
    listOwnerLeave.mockResolvedValue({
      data: [],
      nextCursor: null,
      hasMore: false,
    });

    let result!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      result = await queue.decide(theirs, "approve");
    });

    expect(result).toEqual({
      ok: false,
      kind: "handled",
      message: ALREADY_HANDLED_NOTICE,
    });
    expect(queue.notice).toBe(ALREADY_HANDLED_NOTICE);
    expect(queue.items).toEqual([]);
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);
  });

  it("any other refusal keeps the row and surfaces the server message", async () => {
    await mountWithRow();
    approveLeave.mockRejectedValue({
      status: 403,
      code: "FORBIDDEN",
      message: "Not allowed",
    });

    let result!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      result = await queue.decide(theirs, "approve");
    });

    expect(result).toEqual({
      ok: false,
      kind: "error",
      message: "Not allowed",
    });
    expect(queue.actionError).toBe("Not allowed");
    expect(queue.items.map((item) => item.id)).toEqual(["req-1"]);
  });
});

describe("useTeamLeaveQueue — refresh and guards", () => {
  it("announces a successful refresh, and a failed refresh keeps rows without announcing", async () => {
    listOwnerLeave.mockResolvedValue({
      data: [row({ id: "req-1", employeeId: "other" })],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();

    await act(async () => {
      queue.onRefresh();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Leave requests updated"
    );

    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();
    listOwnerLeave.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      queue.onRefresh();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.error).toBe(LEAVE_QUEUE_ERROR);
    expect(queue.items.map((item) => item.id)).toEqual(["req-1"]);
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it("ignores refresh while the first page is loading or one is in flight", async () => {
    let resolveFirst!: (value: {
      data: LeaveRequestRow[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    listOwnerLeave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );
    await mount();
    expect(queue.loading).toBe(true);
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);

    act(() => {
      queue.onRefresh();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst({ data: [], nextCursor: null, hasMore: false });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.loading).toBe(false);

    let resolveRefresh!: (value: {
      data: LeaveRequestRow[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    listOwnerLeave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );
    act(() => {
      queue.onRefresh();
    });
    expect(queue.refreshing).toBe(true);
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);

    act(() => {
      queue.onRefresh();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh({ data: [], nextCursor: null, hasMore: false });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.refreshing).toBe(false);
  });

  it("loadMore is a no-op without a cursor and guards a concurrent call", async () => {
    listOwnerLeave.mockResolvedValue({
      data: [row({ id: "a", employeeId: "o1" })],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
    await act(async () => {
      await queue.loadMore();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);

    listOwnerLeave.mockResolvedValue({
      data: [row({ id: "b", employeeId: "o2" })],
      nextCursor: "c1",
      hasMore: true,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });

    let resolvePage!: (value: {
      data: LeaveRequestRow[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    listOwnerLeave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePage = resolve;
        })
    );
    let pending!: Promise<void>;
    act(() => {
      pending = queue.loadMore();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(3);
    act(() => {
      queue.loadMore();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(3);

    await act(async () => {
      resolvePage({
        data: [row({ id: "c", employeeId: "o3" })],
        nextCursor: null,
        hasMore: false,
      });
      await pending;
    });
    expect(queue.items.map((item) => item.id)).toEqual(["b", "c"]);
  });

  it("a failed load-more sets the footer retry flag and keeps rows", async () => {
    listOwnerLeave.mockResolvedValue({
      data: [row({ id: "a", employeeId: "o1" })],
      nextCursor: "c1",
      hasMore: true,
    });
    await mount();

    listOwnerLeave.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await queue.loadMore();
    });
    expect(queue.loadMoreError).toBe(true);
    expect(queue.items.map((item) => item.id)).toEqual(["a"]);
  });

  it("drops a stale load-more response and a stale load-more failure", async () => {
    listOwnerLeave.mockResolvedValue({
      data: [row({ id: "a", employeeId: "o1" })],
      nextCursor: "c1",
      hasMore: true,
    });
    await mount();

    let resolveMore!: (value: {
      data: LeaveRequestRow[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    listOwnerLeave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMore = resolve;
        })
    );
    let pending!: Promise<void>;
    act(() => {
      pending = queue.loadMore();
    });
    listOwnerLeave.mockResolvedValueOnce({
      data: [row({ id: "b", employeeId: "o2" })],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      resolveMore({
        data: [row({ id: "stale", employeeId: "o3" })],
        nextCursor: null,
        hasMore: false,
      });
      await pending;
    });
    expect(queue.items.map((item) => item.id)).toEqual(["b"]);

    listOwnerLeave.mockResolvedValueOnce({
      data: [row({ id: "c", employeeId: "o2" })],
      nextCursor: "c2",
      hasMore: true,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    let rejectMore!: (error: unknown) => void;
    listOwnerLeave.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectMore = reject;
        })
    );
    let pendingFail!: Promise<void>;
    act(() => {
      pendingFail = queue.loadMore();
    });
    listOwnerLeave.mockResolvedValueOnce({
      data: [row({ id: "d", employeeId: "o2" })],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      rejectMore(new Error("stale failure"));
      await pendingFail;
    });
    expect(queue.items.map((item) => item.id)).toEqual(["d"]);
    expect(queue.loadMoreError).toBe(false);
  });

  it("a decision in flight blocks a second decision until it settles", async () => {
    const theirs = row({ id: "req-1", employeeId: "other" });
    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    await mount();

    let resolveApprove!: (value: LeaveRequestRow) => void;
    approveLeave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve;
        })
    );
    let first!: Promise<Awaited<ReturnType<Queue["decide"]>>>;
    act(() => {
      first = queue.decide(theirs, "approve");
    });
    let second!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      second = await queue.decide(theirs, "approve");
    });
    expect(second).toEqual({
      ok: false,
      kind: "error",
      message: "A decision is already in progress.",
    });
    expect(approveLeave).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveApprove(theirs);
      await first;
    });
    expect(queue.items).toEqual([]);
  });

  it("clears the already-handled notice and action error through their callbacks", async () => {
    const theirs = row({ id: "req-1", employeeId: "other" });
    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    await mount();

    approveLeave.mockRejectedValueOnce({
      status: 409,
      code: "LEAVE_NOT_PENDING",
      message: "x",
    });
    listOwnerLeave.mockResolvedValue({
      data: [],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      await queue.decide(theirs, "approve");
      await Promise.resolve();
    });
    expect(queue.notice).toBe(ALREADY_HANDLED_NOTICE);
    act(() => {
      queue.clearNotice();
    });
    expect(queue.notice).toBeNull();

    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    approveLeave.mockRejectedValueOnce({
      status: 403,
      code: "FORBIDDEN",
      message: "Not allowed",
    });
    await act(async () => {
      await queue.decide(theirs, "approve");
    });
    expect(queue.actionError).toBe("Not allowed");
    act(() => {
      queue.clearActionError();
    });
    expect(queue.actionError).toBeNull();
  });
});

describe("useTeamLeaveQueue — unmount safety", () => {
  it("a decision settling after unmount does not announce", async () => {
    const theirs = row({ id: "req-1", employeeId: "other" });
    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    const tree = await mount();
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();

    let resolveApprove!: (value: LeaveRequestRow) => void;
    approveLeave.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveApprove = resolve;
        })
    );
    let decision!: Promise<Awaited<ReturnType<Queue["decide"]>>>;
    act(() => {
      decision = queue.decide(theirs, "approve");
    });
    act(() => {
      tree.unmount();
    });
    await act(async () => {
      resolveApprove(theirs);
      await decision;
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it("a failed decision after unmount does not announce", async () => {
    const theirs = row({ id: "req-1", employeeId: "other" });
    listOwnerLeave.mockResolvedValue({
      data: [theirs],
      nextCursor: null,
      hasMore: false,
    });
    const tree = await mount();
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();

    let rejectApprove!: (error: unknown) => void;
    approveLeave.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectApprove = reject;
        })
    );
    let decision!: Promise<Awaited<ReturnType<Queue["decide"]>>>;
    act(() => {
      decision = queue.decide(theirs, "approve");
    });
    act(() => {
      tree.unmount();
    });
    await act(async () => {
      rejectApprove({
        status: 403,
        code: "FORBIDDEN",
        message: "Not allowed",
      });
      await decision;
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });
});

/**
 * Tests for `useTeamJobQueue` (Epic 24, story 24-5): the read is the pending
 * approval list narrowed with `teamOnly` (a viewer's company-wide read grant
 * must never widen it), load-more appends without duplicates, and a decision
 * removes the row — a `JOB_NOT_PENDING` 409 becomes the shipped
 * "already handled" notice plus a refetch, a transport failure gets the
 * offline line, anything else keeps the row and says why.
 */
import React from "react";
import { AccessibilityInfo } from "react-native";
import { act, create } from "react-test-renderer";
import { jobService } from "../../services";
import type { ApiJob } from "../../services";
import {
  JOB_ALREADY_HANDLED_NOTICE,
  JOB_QUEUE_ERROR,
  useTeamJobQueue,
} from "./useTeamJobQueue";

jest
  .spyOn(AccessibilityInfo, "announceForAccessibility")
  .mockImplementation(() => undefined);

const list = jest.spyOn(jobService, "list");
const decidePending = jest.spyOn(jobService, "decidePending");

function job(overrides: Partial<ApiJob> & { id: string }): ApiJob {
  return {
    jobNumber: "JB-2026-0001",
    tenantId: "t1",
    customerId: "c1",
    technicianId: "u1",
    serviceLocation: "HQ Whitefield",
    skill: null,
    scheduledStart: "2026-12-10T04:30:00Z",
    scheduledEnd: null,
    status: "pending_approval",
    createdBy: "u1",
    createdAt: "2026-11-27T00:00:00Z",
    ...overrides,
  } as ApiJob;
}

type Queue = ReturnType<typeof useTeamJobQueue>;
let queue: Queue;

function Probe(props: { enabled: boolean }) {
  queue = useTeamJobQueue(props);
  return null;
}

async function mount(props: { enabled?: boolean } = {}) {
  let tree!: ReturnType<typeof create>;
  await act(async () => {
    tree = create(<Probe enabled={props.enabled ?? true} />);
  });
  return tree;
}

beforeEach(() => {
  jest.clearAllMocks();
  list.mockResolvedValue({ data: [], nextCursor: null, hasMore: false });
});

describe("useTeamJobQueue — read", () => {
  it("asks for pending employee jobs in the caller branch only", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });

    await mount();

    expect(list).toHaveBeenCalledWith({
      scope: "all",
      status: ["pending_approval"],
      teamOnly: true,
      limit: 20,
    });
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);
  });

  it("does not read while the segment is closed", async () => {
    await mount({ enabled: false });
    expect(list).not.toHaveBeenCalled();
  });

  it("a failed first page is an error with Retry, and a refresh failure keeps the rows", async () => {
    list.mockRejectedValueOnce(new Error("offline"));
    await mount();
    expect(queue.error).toBe(JOB_QUEUE_ERROR);

    list.mockResolvedValueOnce({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });
    await act(async () => {
      queue.retry();
    });
    expect(queue.error).toBeNull();
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);

    list.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      queue.onRefresh();
    });
    expect(queue.error).toBe(JOB_QUEUE_ERROR);
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);
  });

  it("load-more passes the cursor and never duplicates a row", async () => {
    list
      .mockResolvedValueOnce({
        data: [job({ id: "j1" })],
        nextCursor: "c1",
        hasMore: true,
      })
      .mockResolvedValueOnce({
        data: [job({ id: "j1" }), job({ id: "j2" })],
        nextCursor: null,
        hasMore: false,
      });

    await mount();
    await act(async () => {
      await queue.loadMore();
    });

    expect(list).toHaveBeenLastCalledWith({
      scope: "all",
      status: ["pending_approval"],
      teamOnly: true,
      cursor: "c1",
      limit: 20,
    });
    expect(queue.items.map((item) => item.id)).toEqual(["j1", "j2"]);
  });
});

describe("useTeamJobQueue — decisions", () => {
  const pending = job({ id: "j1" });

  async function mountWithRow() {
    list.mockResolvedValue({
      data: [pending],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
  }

  it("approve removes the decided job", async () => {
    decidePending.mockResolvedValue({ ...pending, status: "scheduled" });
    await mountWithRow();

    let result!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      result = await queue.decide(pending, "approve");
    });

    expect(decidePending).toHaveBeenCalledWith("j1", "approve", undefined);
    expect(result).toEqual({ ok: true });
    expect(queue.items).toEqual([]);
  });

  it("decline passes the reason through and drops the row", async () => {
    decidePending.mockResolvedValue({ ...pending, status: "cancelled" });
    await mountWithRow();

    await act(async () => {
      await queue.decide(pending, "reject", "Slot is wrong");
    });

    expect(decidePending).toHaveBeenCalledWith("j1", "reject", "Slot is wrong");
    expect(queue.items).toEqual([]);
  });

  it("a JOB_NOT_PENDING 409 becomes the already-handled notice plus a refetch", async () => {
    await mountWithRow();
    decidePending.mockRejectedValue({
      status: 409,
      code: "JOB_NOT_PENDING",
      message: "x",
    });
    list.mockResolvedValue({ data: [], nextCursor: null, hasMore: false });

    let result!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      result = await queue.decide(pending, "approve");
    });

    expect(result).toEqual({
      ok: false,
      kind: "handled",
      message: JOB_ALREADY_HANDLED_NOTICE,
    });
    expect(queue.notice).toBe(JOB_ALREADY_HANDLED_NOTICE);
    expect(queue.items).toEqual([]);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("a transport failure says offline; any other refusal keeps the row and says why", async () => {
    await mountWithRow();
    decidePending.mockRejectedValueOnce({
      status: 0,
      code: "NETWORK_ERROR",
      message: "x",
    });

    let offline!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      offline = await queue.decide(pending, "approve");
    });
    expect(offline).toEqual({
      ok: false,
      kind: "error",
      message:
        "Couldn't reach the server. Check your connection and try again.",
    });
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);

    decidePending.mockRejectedValueOnce({
      status: 403,
      code: "FORBIDDEN",
      message: "Not your job",
    });
    await act(async () => {
      await queue.decide(pending, "reject");
    });
    expect(queue.actionError).toBe("Not your job");
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);
  });
});

describe("useTeamJobQueue — refresh and guards", () => {
  it("announces a successful refresh, and a failed refresh keeps rows without announcing", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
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
      "Job requests updated"
    );

    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();
    list.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      queue.onRefresh();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.error).toBe(JOB_QUEUE_ERROR);
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it("ignores refresh while the first page is loading or a refresh is already in flight", async () => {
    let resolveFirst!: (value: {
      data: ApiJob[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve;
        })
    );
    await mount();
    expect(list).toHaveBeenCalledTimes(1);
    expect(queue.loading).toBe(true);

    act(() => {
      queue.onRefresh();
    });
    expect(list).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst({ data: [], nextCursor: null, hasMore: false });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.loading).toBe(false);

    let resolveRefresh!: (value: {
      data: ApiJob[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );
    act(() => {
      queue.onRefresh();
    });
    expect(queue.refreshing).toBe(true);
    expect(list).toHaveBeenCalledTimes(2);

    act(() => {
      queue.onRefresh();
    });
    expect(list).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh({ data: [], nextCursor: null, hasMore: false });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.refreshing).toBe(false);
  });

  it("loadMore is a no-op without a cursor and guards a concurrent call", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
    await act(async () => {
      await queue.loadMore();
    });
    expect(list).toHaveBeenCalledTimes(1);

    list.mockResolvedValue({
      data: [job({ id: "j2" })],
      nextCursor: "c1",
      hasMore: true,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(queue.items.map((item) => item.id)).toEqual(["j2"]);

    let resolvePage!: (value: {
      data: ApiJob[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePage = resolve;
        })
    );
    let pending!: Promise<void>;
    act(() => {
      pending = queue.loadMore();
    });
    expect(list).toHaveBeenCalledTimes(3);
    act(() => {
      queue.loadMore();
    });
    expect(list).toHaveBeenCalledTimes(3);

    await act(async () => {
      resolvePage({
        data: [job({ id: "j3" })],
        nextCursor: null,
        hasMore: false,
      });
      await pending;
    });
    expect(queue.items.map((item) => item.id)).toEqual(["j2", "j3"]);
  });

  it("a failed load-more sets the footer retry flag and keeps rows", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: "c1",
      hasMore: true,
    });
    await mount();

    list.mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      await queue.loadMore();
    });
    expect(queue.loadMoreError).toBe(true);
    expect(queue.items.map((item) => item.id)).toEqual(["j1"]);
  });

  it("drops a stale load-more response and a stale load-more failure", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: "c1",
      hasMore: true,
    });
    await mount();

    let resolveMore!: (value: {
      data: ApiJob[];
      nextCursor: null;
      hasMore: false;
    }) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveMore = resolve;
        })
    );
    let pending!: Promise<void>;
    act(() => {
      pending = queue.loadMore();
    });
    list.mockResolvedValueOnce({
      data: [job({ id: "j2" })],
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
        data: [job({ id: "stale" })],
        nextCursor: null,
        hasMore: false,
      });
      await pending;
    });
    expect(queue.items.map((item) => item.id)).toEqual(["j2"]);
    expect(queue.loadingMore).toBe(false);

    // Fresh load with a stale rejection from the next page.
    list.mockResolvedValueOnce({
      data: [job({ id: "j3" })],
      nextCursor: "c2",
      hasMore: true,
    });
    await act(async () => {
      queue.retry();
      await Promise.resolve();
      await Promise.resolve();
    });
    let rejectMore!: (error: unknown) => void;
    list.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectMore = reject;
        })
    );
    let pendingFail!: Promise<void>;
    act(() => {
      pendingFail = queue.loadMore();
    });
    list.mockResolvedValueOnce({
      data: [job({ id: "j4" })],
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
    expect(queue.items.map((item) => item.id)).toEqual(["j4"]);
    expect(queue.loadMoreError).toBe(false);
  });

  it("a decision in flight blocks a second decision until it settles", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
    const pending = job({ id: "j1" });

    let resolveDecide!: (value: ApiJob) => void;
    decidePending.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDecide = resolve;
        })
    );
    let first!: Promise<Awaited<ReturnType<Queue["decide"]>>>;
    act(() => {
      first = queue.decide(pending, "approve");
    });
    let second!: Awaited<ReturnType<Queue["decide"]>>;
    await act(async () => {
      second = await queue.decide(pending, "approve");
    });
    expect(second).toEqual({
      ok: false,
      kind: "error",
      message: "A decision is already in progress.",
    });
    expect(decidePending).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveDecide({ ...pending, status: "scheduled" });
      await first;
    });
    expect(queue.items).toEqual([]);
  });

  it("falls back to the generic failure copy and lets the banners be cleared", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });
    await mount();
    const pending = job({ id: "j1" });

    decidePending.mockRejectedValueOnce({ status: 500, code: "INTERNAL" });
    await act(async () => {
      await queue.decide(pending, "approve");
    });
    expect(queue.actionError).toBe("Couldn't save the decision.");
    act(() => {
      queue.clearActionError();
    });
    expect(queue.actionError).toBeNull();

    decidePending.mockRejectedValueOnce({
      status: 409,
      code: "JOB_NOT_PENDING",
      message: "x",
    });
    list.mockResolvedValue({ data: [], nextCursor: null, hasMore: false });
    await act(async () => {
      await queue.decide(pending, "approve");
      await Promise.resolve();
    });
    expect(queue.notice).toBe(JOB_ALREADY_HANDLED_NOTICE);
    act(() => {
      queue.clearNotice();
    });
    expect(queue.notice).toBeNull();
  });
});

describe("useTeamJobQueue — unmount safety", () => {
  it("a decision settling after unmount does not announce", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });
    const tree = await mount();
    const pending = job({ id: "j1" });
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();

    decidePending.mockRejectedValueOnce({
      status: 403,
      code: "FORBIDDEN",
      message: "No",
    });
    let decision!: Promise<Awaited<ReturnType<Queue["decide"]>>>;
    act(() => {
      decision = queue.decide(pending, "approve");
    });
    act(() => {
      tree.unmount();
    });
    await act(async () => {
      await decision;
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it("a successful decision after unmount does not announce", async () => {
    list.mockResolvedValue({
      data: [job({ id: "j1" })],
      nextCursor: null,
      hasMore: false,
    });
    const tree = await mount();
    const pending = job({ id: "j1" });
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();

    let resolveDecide!: (value: ApiJob) => void;
    decidePending.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDecide = resolve;
        })
    );
    let decision!: Promise<Awaited<ReturnType<Queue["decide"]>>>;
    act(() => {
      decision = queue.decide(pending, "reject", "Overbooked");
    });
    act(() => {
      tree.unmount();
    });
    await act(async () => {
      resolveDecide({ ...pending, status: "cancelled" });
      await decision;
    });
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });
});

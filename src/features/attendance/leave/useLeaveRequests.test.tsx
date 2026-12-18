/**
 * Hook tests for `useLeaveRequests` — the Requests pane's data engine.
 * Requirements pinned:
 *  - the entering filter loads first page (status filter omitted for All)
 *    + silent-failure /summary counts;
 *  - focus refetches only a loaded filter, never interleaves an in-flight
 *    load-more (marks stale instead), and foregrounding marks all filters
 *    stale while silently reloading the visible one;
 *  - a committed search needle resets every filter's epoch and refetches
 *    the active one; typing is debounced 500 ms and blank input commits at
 *    once; repeated/trimmed/capped needles behave;
 *  - the per-filter epoch drops stale first-page/load-more/refresh
 *    responses (never overwriting a fresher needle's world);
 *  - load-more uses only the active filter's own cursor, keeps rows and
 *    cursor on failure so retry is possible;
 *  - pull-to-refresh resets the active filter only, announces success,
 *    is inert while another fetch is in flight, and scopes its failure.
 */
jest.mock("../../../services", () => ({
  attendanceLeaveService: {
    listOwnerLeave: jest.fn(),
    leaveSummary: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AppState, AccessibilityInfo } from "react-native";
import { attendanceLeaveService } from "../../../services";
import type { LeaveRequestRow } from "../../../services/resources/attendanceLeave";
import type { LeaveCounts } from "./requestsModel";
import { useLeaveRequests } from "./useLeaveRequests";

const listOwnerLeave = attendanceLeaveService.listOwnerLeave as jest.Mock;
const leaveSummary = attendanceLeaveService.leaveSummary as jest.Mock;

type Nav = {
  addListener: jest.Mock;
  focus: Array<() => void>;
};

function makeNavigation(): Nav {
  const focus: Array<() => void> = [];
  return {
    focus,
    addListener: jest.fn((event: string, cb: () => void) => {
      if (event === "focus") focus.push(cb);
      return jest.fn();
    }),
  };
}

type Hook = ReturnType<typeof useLeaveRequests>;
let latest: Hook;
let currentNavigation: Nav | undefined;

function Probe({
  navigation,
  initialFilter,
}: {
  navigation: Nav;
  initialFilter?: Parameters<typeof useLeaveRequests>[1];
}) {
  latest = useLeaveRequests(navigation as never, initialFilter ?? "pending");
  return null;
}

async function flush(n = 6) {
  await act(async () => {
    for (let i = 0; i < n; i++) await Promise.resolve();
  });
}

function row(id: string, overrides: Partial<LeaveRequestRow> = {}) {
  return {
    id,
    employeeId: "e1",
    employeeName: "Arya",
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    part: "full_day",
    reason: "Family",
    status: "pending",
    workingDays: 1,
    totalDays: 1,
    createdBy: "e1",
    createdAt: "2026-09-29T06:00:00Z",
    dates: [],
    ...overrides,
  } as LeaveRequestRow;
}

function page(
  items: LeaveRequestRow[],
  nextCursor: string | null = null,
  hasMore = nextCursor !== null
) {
  return { data: items, nextCursor, hasMore };
}

const COUNTS: LeaveCounts = {
  pending: 2,
  approved: 3,
  revoked: 1,
  cancelled: 0,
  rejected: 0,
};

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let appStateListeners: Array<(state: string) => void> = [];
const appStateRemove = jest.fn();

async function render(initialFilter?: Parameters<typeof useLeaveRequests>[1]) {
  const navigation = makeNavigation();
  currentNavigation = navigation;
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <Probe navigation={navigation} initialFilter={initialFilter} />
    );
  });
  await flush();
  return { navigation, renderer };
}

beforeEach(() => {
  jest.resetAllMocks();
  currentNavigation = undefined;
  appStateListeners = [];
  appStateRemove.mockReset();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    listener: (state: string) => void
  ) => {
    appStateListeners.push(listener);
    return { remove: appStateRemove };
  }) as never);
  jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => undefined);
  listOwnerLeave.mockResolvedValue(page([row("r1")], "CUR-1"));
  leaveSummary.mockResolvedValue({ counts: COUNTS });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("first load + counts", () => {
  it("loads the entering filter (status omitted for All) and the summary counts", async () => {
    await render();
    expect(listOwnerLeave).toHaveBeenCalledWith({
      status: "pending",
      limit: 20,
    });
    expect(leaveSummary).toHaveBeenCalledTimes(1);
    expect(latest.activeFilter).toBe("pending");
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["r1"]);
    expect(latest.state.pages.pending.loaded).toBe(true);
    expect(latest.state.pages.pending.loading).toBe(false);
    expect(latest.state.counts).toEqual(COUNTS);

    listOwnerLeave.mockResolvedValueOnce(
      page([row("a1", { status: "approved" })], null)
    );
    await render("all");
    expect(listOwnerLeave).toHaveBeenLastCalledWith({ limit: 20 });
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["a1"]);
  });

  it("a failed first page sets that filter's error + refreshFailed, and a retry recovers", async () => {
    listOwnerLeave.mockRejectedValueOnce(new Error("down"));
    await render();
    expect(latest.state.pages.pending.error).toBe(true);
    expect(latest.state.pages.pending.loading).toBe(false);
    expect(latest.refreshFailed).toBe("pending");

    listOwnerLeave.mockResolvedValueOnce(page([row("r2")], null));
    act(() => latest.fetchFirst("pending"));
    await flush();
    expect(latest.state.pages.pending.error).toBe(false);
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["r2"]);
    expect(latest.refreshFailed).toBeNull();
  });

  it("a failed summary is silent (counts stay null; the list is never blocked)", async () => {
    leaveSummary.mockRejectedValueOnce(new Error("summary down"));
    await render();
    expect(latest.state.counts).toBeNull();
    expect(latest.state.pages.pending.items).toHaveLength(1);
    expect(latest.state.pages.pending.error).toBe(false);
  });
});

describe("focus + AppState refetch", () => {
  it("focus refetches a loaded filter and always refreshes counts", async () => {
    const ctx = await render();
    listOwnerLeave.mockResolvedValueOnce(page([row("r9")], null));
    await act(async () => {
      for (const cb of ctx.navigation.focus) cb();
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["r9"]);
    expect(leaveSummary.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("focus during an in-flight fetch marks stale and does NOT interleave a first page", async () => {
    const pending = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pending.promise);
    const ctx = await render();
    expect(latest.state.pages.pending.loading).toBe(true);
    const callsBefore = listOwnerLeave.mock.calls.length;
    await act(async () => {
      for (const cb of ctx.navigation.focus) cb();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(callsBefore);
    expect(latest.state.stale.pending).toBe(true);
    await act(async () => {
      pending.resolve(page([row("r1")], null));
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["r1"]);
  });

  it("foregrounding marks every filter stale and only silent-refetches the visible loaded filter", async () => {
    await render();
    listOwnerLeave.mockResolvedValueOnce(page([row("r2")], null));
    await act(async () => {
      appStateListeners.forEach((cb) => cb("active"));
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);
    expect(latest.state.stale.all).toBe(true);
    expect(latest.state.stale.pending).toBe(false); // refetched, fresh again
    expect(latest.state.stale.approved).toBe(true);
    expect(leaveSummary).toHaveBeenCalledTimes(2);

    // Non-active transitions are ignored.
    await act(async () => {
      appStateListeners.forEach((cb) => cb("background"));
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);
  });

  it("unmount removes the AppState subscription", async () => {
    const { renderer } = await render();
    act(() => renderer.unmount());
    expect(appStateRemove).toHaveBeenCalledTimes(1);
  });

  it("focus on a never-loaded filter does not fetch it, and a stale LOADED filter refetches on switch", async () => {
    await render();
    const ctx = currentNavigation!;
    // The all filter has never loaded: focus refreshes counts only for it.
    listOwnerLeave.mockClear();
    await act(async () => {
      for (const cb of ctx.focus) cb();
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenCalledTimes(1); // pending refetch, all untouched
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      limit: 20,
    });

    // Load "all", switch away, mark stale, then switch back → refetch.
    listOwnerLeave.mockResolvedValueOnce(page([row("a0")], null));
    await act(async () => {
      latest.switchFilter("all");
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.pages.all.loaded).toBe(true);
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["a0"]);

    act(() => latest.switchFilter("pending"));
    const callsBeforeStale = listOwnerLeave.mock.calls.length;
    act(() => latest.dispatch({ type: "markStale" }));
    listOwnerLeave.mockResolvedValueOnce(page([row("a1")], null));
    await act(async () => {
      latest.switchFilter("all");
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenCalledTimes(callsBeforeStale + 1);
    expect(listOwnerLeave).toHaveBeenLastCalledWith({ limit: 20 });
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["a1"]);
  });
});

describe("search needle commit", () => {
  it("typing is debounced 500 ms; a second keystroke replaces the pending commit", async () => {
    jest.useFakeTimers();
    await render();
    act(() => {
      latest.searchInput("s");
      latest.searchInput("si");
      latest.searchInput("sick");
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);
    listOwnerLeave.mockResolvedValueOnce(page([row("r2")], null));
    await act(async () => {
      jest.advanceTimersByTime(499);
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      q: "sick",
      limit: 20,
    });
    expect(latest.state.q).toBe("sick");
  });

  it("a blank/whitespace input commits immediately (clearing the box is not laggy) and cancels a pending timer", async () => {
    jest.useFakeTimers();
    await render();
    // Commit a non-blank needle first so clearing it is a real q change.
    act(() => latest.searchInput("sick"));
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      q: "sick",
      limit: 20,
    });
    expect(latest.state.q).toBe("sick");
    const callsAfterSearch = listOwnerLeave.mock.calls.length;

    // A pending debounce followed by whitespace-only input commits "" at once.
    act(() => latest.searchInput("sick leave"));
    listOwnerLeave.mockResolvedValueOnce(page([row("r1")], null));
    await act(async () => {
      latest.searchInput("   ");
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenCalledTimes(callsAfterSearch + 1);
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      limit: 20,
    });
    expect(latest.state.q).toBe("");
    // The cancelled pending "sick leave" timer must not fire later.
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(callsAfterSearch + 1);
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      limit: 20,
    });
  });

  it("trims and caps the committed needle at 100 chars; the same needle is a no-op", async () => {
    jest.useFakeTimers();
    await render();
    const long = "x".repeat(130);
    listOwnerLeave.mockResolvedValue(page([], null));
    act(() => latest.searchInput(`  ${long}  `));
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "pending",
      q: "x".repeat(100),
      limit: 20,
    });
    const calls = listOwnerLeave.mock.calls.length;
    act(() => latest.searchInput(`  ${long}  `));
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    expect(listOwnerLeave).toHaveBeenCalledTimes(calls);
  });

  it("a committed q resets every filter's page and drops older responses", async () => {
    jest.useFakeTimers();
    const pendingInitial = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pendingInitial.promise);
    await render();
    // Start an all-filter fetch while its page is loading via consumeFilter.
    const pendingAll = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pendingAll.promise);
    await act(async () => {
      latest.consumeFilter("all");
      await Promise.resolve();
    });
    // Commit a needle while both are in flight.
    listOwnerLeave.mockResolvedValueOnce(page([row("new")], null));
    act(() => latest.searchInput("  sick  "));
    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
    });
    await flush();
    // The old in-flight responses resolve late and must be dropped.
    await act(async () => {
      pendingInitial.resolve(page([row("old")], null));
      pendingAll.resolve(page([row("old-all")], null));
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.q).toBe("sick");
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["new"]);
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual([]);
  });
});

describe("filter switching + load-more", () => {
  it("switchFilter ignores the active pill, fetches an unloaded filter", async () => {
    await render();
    act(() => latest.switchFilter("pending"));
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);

    listOwnerLeave.mockResolvedValueOnce(page([row("a1")], null));
    await act(async () => {
      latest.switchFilter("approved");
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      status: "approved",
      limit: 20,
    });
    expect(latest.activeFilter).toBe("approved");

    // Loaded fresh filter → no new fetch.
    act(() => latest.switchFilter("pending"));
    expect(listOwnerLeave).toHaveBeenCalledTimes(2);
  });

  it("switching to a filter that is currently loading does not race a second first-page fetch", async () => {
    await render();
    const pending = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pending.promise);
    await act(async () => {
      latest.consumeFilter("approved");
      await Promise.resolve();
    });
    expect(latest.state.pages.approved.loading).toBe(true);
    const calls = listOwnerLeave.mock.calls.length;
    await act(async () => {
      latest.switchFilter("approved");
      await Promise.resolve();
    });
    expect(latest.activeFilter).toBe("approved");
    expect(listOwnerLeave).toHaveBeenCalledTimes(calls);
    await act(async () => {
      pending.resolve(page([row("a1")], null));
      await Promise.resolve();
    });
    await flush();
  });

  it("load-more uses only the active filter's own cursor and appends the next page", async () => {
    listOwnerLeave
      .mockResolvedValueOnce(page([row("p1")], "P-CUR"))
      .mockResolvedValueOnce(page([row("a1")], "A-CUR"))
      .mockResolvedValueOnce(page([row("a2")], null));
    await render();
    await act(async () => {
      latest.switchFilter("all");
      await Promise.resolve();
    });
    await flush();
    await act(async () => {
      latest.loadMore();
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      cursor: "A-CUR",
      limit: 20,
    });
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["a1", "a2"]);
    expect(latest.state.pages.all.endReached).toBe(true);
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["p1"]);
  });

  it("load-more guards on no cursor / endReached / loading, and keeps cursor+rows on failure", async () => {
    listOwnerLeave.mockResolvedValueOnce(page([row("r1")], null));
    await render();
    act(() => latest.loadMore());
    expect(listOwnerLeave).toHaveBeenCalledTimes(1);

    listOwnerLeave.mockResolvedValueOnce(page([row("r1")], "CUR-1"));
    await act(async () => {
      latest.fetchFirst("pending");
      await Promise.resolve();
    });
    await flush();
    listOwnerLeave.mockRejectedValueOnce(new Error("down"));
    await act(async () => {
      latest.loadMore();
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["r1"]);
    expect(latest.state.pages.pending.cursor).toBe("CUR-1");
    expect(latest.state.pages.pending.error).toBe(false);
    listOwnerLeave.mockResolvedValueOnce(page([row("r2")], null));
    await act(async () => {
      latest.loadMore();
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual([
      "r1",
      "r2",
    ]);
    // No more cursor → another loadMore is inert.
    const calls = listOwnerLeave.mock.calls.length;
    act(() => latest.loadMore());
    expect(listOwnerLeave).toHaveBeenCalledTimes(calls);
  });

  it("load-more carries the committed q (and omits status on all)", async () => {
    listOwnerLeave.mockResolvedValueOnce(page([row("r0")], "R-CUR"));
    await render("all");
    // Seed a q-carrying page through the public fetchFirst with qFor.
    const pending = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pending.promise);
    act(() => latest.dispatch({ type: "qCommitted", q: "sick" }));
    act(() => latest.fetchFirst("all", "sick"));
    await act(async () => {
      pending.resolve(page([row("q1")], "Q-CUR"));
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      q: "sick",
      limit: 20,
    });
    listOwnerLeave.mockResolvedValueOnce(page([row("q2")], null));
    await act(async () => {
      latest.loadMore();
      await Promise.resolve();
    });
    await flush();
    expect(listOwnerLeave).toHaveBeenLastCalledWith({
      q: "sick",
      cursor: "Q-CUR",
      limit: 20,
    });
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["q1", "q2"]);
  });

  it("a load-more response dropped when a q commit invalidates its epoch", async () => {
    listOwnerLeave.mockResolvedValueOnce(page([row("r1")], "CUR-1"));
    await render();
    const pendingLoadMore = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pendingLoadMore.promise);
    await act(async () => {
      latest.loadMore();
      await Promise.resolve();
    });
    // Commit a fresh q world while the load-more is in flight.
    listOwnerLeave.mockResolvedValueOnce(page([row("q1")], null));
    act(() => {
      latest.dispatch({ type: "qCommitted", q: "needle" });
      latest.fetchFirst("pending", "needle");
    });
    await flush();
    await act(async () => {
      pendingLoadMore.resolve(page([row("stale")], "STALE-CUR"));
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["q1"]);
  });
});

describe("pull-to-refresh", () => {
  it("resets the active filter only, announces, and is inert while refreshing or loading", async () => {
    listOwnerLeave
      .mockResolvedValueOnce(page([row("r1")], "P-CUR"))
      .mockResolvedValueOnce(page([row("a1")], "A-CUR"));
    await render();
    await act(async () => {
      latest.switchFilter("all");
      await Promise.resolve();
    });
    await flush();
    act(() => latest.switchFilter("pending"));
    const pendingRefresh = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pendingRefresh.promise);
    await act(async () => {
      latest.onRefresh();
      await Promise.resolve();
    });
    expect(latest.refreshing).toBe(true);
    expect(latest.state.pages.pending.loading).toBe(true);
    // Same-tick double pull is a no-op.
    act(() => latest.onRefresh());
    expect(listOwnerLeave).toHaveBeenCalledTimes(3);

    await act(async () => {
      pendingRefresh.resolve(page([row("fresh")], null));
      await Promise.resolve();
    });
    await flush();
    expect(latest.refreshing).toBe(false);
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual([
      "fresh",
    ]);
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["a1"]);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Leave requests updated"
    );
  });

  it("a refresh failure marks that filter's page error and refreshFailed, keeping rows", async () => {
    await render();
    listOwnerLeave.mockRejectedValueOnce(new Error("down"));
    await act(async () => {
      latest.onRefresh();
      await Promise.resolve();
    });
    await flush();
    expect(latest.refreshing).toBe(false);
    expect(latest.refreshFailed).toBe("pending");
    expect(latest.state.pages.pending.error).toBe(true);
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["r1"]);
  });

  it("a refresh racing a committed needle is dropped (its rows predate the reset)", async () => {
    await render();
    const pendingRefresh = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pendingRefresh.promise);
    await act(async () => {
      latest.onRefresh();
      await Promise.resolve();
    });
    listOwnerLeave.mockResolvedValueOnce(page([row("new")], null));
    act(() => {
      latest.dispatch({ type: "qCommitted", q: "sick" });
      latest.fetchFirst("pending", "sick");
    });
    await flush();
    await act(async () => {
      pendingRefresh.resolve(page([row("stale")], null));
      await Promise.resolve();
    });
    await flush();
    expect(latest.state.pages.pending.items.map((r) => r.id)).toEqual(["new"]);
    expect(latest.refreshing).toBe(false);
  });

  it("onRefresh is a no-op while a first-page fetch is already loading", async () => {
    const pending = deferred<ReturnType<typeof page>>();
    listOwnerLeave.mockReturnValueOnce(pending.promise);
    await render();
    const calls = listOwnerLeave.mock.calls.length;
    act(() => latest.onRefresh());
    expect(listOwnerLeave.mock.calls.length).toBe(calls);
    await act(async () => {
      pending.resolve(page([row("r1")], null));
      await Promise.resolve();
    });
    await flush();
  });
});

describe("consumeFilter landing", () => {
  it("switches filter, bumps the epoch, fetches unconditionally and refreshes counts", async () => {
    await render();
    listOwnerLeave.mockResolvedValueOnce(page([row("a1")], null));
    const summaryCalls = leaveSummary.mock.calls.length;
    await act(async () => {
      latest.consumeFilter("all");
      await Promise.resolve();
    });
    await flush();
    expect(latest.activeFilter).toBe("all");
    expect(listOwnerLeave).toHaveBeenLastCalledWith({ limit: 20 });
    expect(latest.state.pages.all.items.map((r) => r.id)).toEqual(["a1"]);
    expect(leaveSummary.mock.calls.length).toBeGreaterThan(summaryCalls);
  });
});

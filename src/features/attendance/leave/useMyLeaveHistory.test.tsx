/**
 * Hook tests for `useMyLeaveHistory` — the technician Attendance tab's
 * leave history list. Requirements pinned:
 *  - first page fetches once on mount (limit 10) and exposes rows, cursor,
 *    endReached and loaded;
 *  - focus refetches silently ONLY after the first load has completed (the
 *    mount fetch owns the first load); a silent refetch failure keeps the
 *    rows and does not set the error state;
 *  - load-more appends the next page with the current cursor, dedupes rows
 *    already seen and returns the appended count; failures keep rows AND
 *    cursor so the button simply retries;
 *  - load-more is inert with no cursor / end reached / while another fetch
 *    is in flight, and no first-page fetch interleaves a load-more;
 *  - unmount mid-flight drops every response safely;
 *  - applyWriteView swaps the matching row in place and preserves the
 *    list-earned employeeName when the write view omits it.
 */
jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock("../../../services", () => ({
  attendanceLeaveService: {
    listMyLeave: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { useFocusEffect } from "@react-navigation/native";
import { attendanceLeaveService } from "../../../services";
import type { LeaveRequestRow } from "../../../services/resources/attendanceLeave";
import { useMyLeaveHistory } from "./useMyLeaveHistory";

const listMyLeave = attendanceLeaveService.listMyLeave as jest.Mock;

type Hook = ReturnType<typeof useMyLeaveHistory>;
let latest: Hook;

function Probe() {
  latest = useMyLeaveHistory();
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

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function render() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(<Probe />);
  });
  await flush();
  return renderer;
}

function focusCallback(): () => void {
  const calls = (useFocusEffect as jest.Mock).mock.calls;
  expect(calls.length).toBeGreaterThan(0);
  return calls[calls.length - 1][0] as () => void;
}

async function fireFocus() {
  await act(async () => {
    focusCallback()();
    await Promise.resolve();
  });
  await flush();
}

beforeEach(() => {
  jest.resetAllMocks();
  listMyLeave.mockResolvedValue(page([row("r1")], "CUR-1"));
});

describe("first load + focus refetch", () => {
  it("fetches the first page (limit 10) and exposes loaded rows/cursor", async () => {
    await render();
    expect(listMyLeave).toHaveBeenCalledWith({ limit: 10 });
    expect(latest.items.map((r) => r.id)).toEqual(["r1"]);
    expect(latest.loaded).toBe(true);
    expect(latest.loadingFirst).toBe(false);
    expect(latest.loadingMore).toBe(false);
    expect(latest.hasCursor).toBe(true);
    expect(latest.error).toBe(false);
  });

  it("a first-load failure with nothing loaded sets error; reload clears it", async () => {
    listMyLeave.mockRejectedValueOnce(new Error("down"));
    await render();
    expect(latest.error).toBe(true);
    expect(latest.loadingFirst).toBe(false);
    expect(latest.loaded).toBe(false);

    listMyLeave.mockResolvedValueOnce(page([row("r1")], null));
    await act(async () => {
      latest.reload();
      await Promise.resolve();
    });
    await flush();
    expect(latest.error).toBe(false);
    expect(latest.items.map((r) => r.id)).toEqual(["r1"]);
    expect(latest.hasCursor).toBe(false);
  });

  it("focus does not refetch while the mount load has not completed", async () => {
    const pending = deferred<ReturnType<typeof page>>();
    listMyLeave.mockReturnValueOnce(pending.promise);
    await render();
    expect(listMyLeave).toHaveBeenCalledTimes(1);
    await fireFocus();
    expect(listMyLeave).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(page([row("r1")], null));
      await Promise.resolve();
    });
    await flush();
    expect(latest.items.map((r) => r.id)).toEqual(["r1"]);
  });

  it("focus refetches the first page after load; a failure keeps rows silently", async () => {
    await render();
    listMyLeave.mockResolvedValueOnce(page([row("r2")], null));
    await fireFocus();
    expect(listMyLeave).toHaveBeenCalledTimes(2);
    expect(latest.items.map((r) => r.id)).toEqual(["r2"]);

    // A silent refetch failure keeps the rows and does NOT set error.
    listMyLeave.mockRejectedValueOnce(new Error("down"));
    await fireFocus();
    expect(listMyLeave).toHaveBeenCalledTimes(3);
    expect(latest.items.map((r) => r.id)).toEqual(["r2"]);
    expect(latest.error).toBe(false);
    expect(latest.loaded).toBe(true);
    expect(latest.loadingFirst).toBe(false);
  });
});

describe("load-more pagination", () => {
  it("appends the next page with the cursor, dedupes seen ids, and reports the appended count", async () => {
    listMyLeave
      .mockResolvedValueOnce(page([row("a"), row("b")], "C1"))
      .mockResolvedValueOnce(page([row("b"), row("c")], "C2"));
    await render();
    let count!: number;
    await act(async () => {
      count = await latest.loadMore();
    });
    expect(listMyLeave).toHaveBeenLastCalledWith({ cursor: "C1", limit: 10 });
    expect(count).toBe(1); // only "c" was new
    expect(latest.items.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(latest.hasCursor).toBe(true);
  });

  it("a last page with hasMore false clears the cursor affordance", async () => {
    listMyLeave
      .mockResolvedValueOnce(page([row("a")], "C1"))
      .mockResolvedValueOnce(page([row("b")], null, false));
    await render();
    let count!: number;
    await act(async () => {
      count = await latest.loadMore();
    });
    expect(count).toBe(1);
    expect(latest.hasCursor).toBe(false);
    expect(latest.items.map((r) => r.id)).toEqual(["a", "b"]);
    // Further load-more is inert.
    const calls = listMyLeave.mock.calls.length;
    await act(async () => {
      count = await latest.loadMore();
    });
    expect(count).toBe(0);
    expect(listMyLeave).toHaveBeenCalledTimes(calls);
  });

  it("is inert with no cursor at all (single-page history)", async () => {
    listMyLeave.mockResolvedValueOnce(page([row("a")], null));
    await render();
    const calls = listMyLeave.mock.calls.length;
    let count = -1;
    await act(async () => {
      count = await latest.loadMore();
    });
    expect(count).toBe(0);
    expect(listMyLeave).toHaveBeenCalledTimes(calls);
  });

  it("a load-more failure resolves 0, keeps rows AND cursor, and a retry succeeds", async () => {
    listMyLeave.mockResolvedValueOnce(page([row("a")], "C1"));
    await render();
    listMyLeave.mockRejectedValueOnce(new Error("down"));
    let count!: number;
    await act(async () => {
      count = await latest.loadMore();
    });
    await flush();
    expect(count).toBe(0);
    expect(latest.items.map((r) => r.id)).toEqual(["a"]);
    expect(latest.hasCursor).toBe(true);
    expect(latest.loadingMore).toBe(false);
    expect(latest.error).toBe(false);

    listMyLeave.mockResolvedValueOnce(page([row("b")], null));
    await act(async () => {
      count = await latest.loadMore();
    });
    expect(count).toBe(1);
    expect(latest.items.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("a double load-more while one is in flight is a no-op returning 0", async () => {
    listMyLeave.mockResolvedValueOnce(page([row("a")], "C1"));
    await render();
    const pending = deferred<ReturnType<typeof page>>();
    listMyLeave.mockReturnValueOnce(pending.promise);
    let first!: Promise<number>;
    act(() => {
      first = latest.loadMore();
    });
    expect(latest.loadingMore).toBe(true);
    await act(async () => {
      expect(await latest.loadMore()).toBe(0);
    });
    expect(listMyLeave).toHaveBeenCalledTimes(2);
    await act(async () => {
      pending.resolve(page([row("b")], null));
      expect(await first).toBe(1);
    });
    await flush();
    expect(latest.loadingMore).toBe(false);
    expect(latest.items.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("a focus refetch during an in-flight load-more is deferred (no interleaved reset)", async () => {
    listMyLeave.mockResolvedValueOnce(page([row("a")], "C1"));
    await render();
    const pending = deferred<ReturnType<typeof page>>();
    listMyLeave.mockReturnValueOnce(pending.promise);
    let loading!: Promise<number>;
    act(() => {
      loading = latest.loadMore();
    });
    await fireFocus();
    expect(listMyLeave).toHaveBeenCalledTimes(2); // mount + load-more only
    await act(async () => {
      pending.resolve(page([row("b")], null));
      await loading;
    });
    await flush();
    expect(latest.items.map((r) => r.id)).toEqual(["a", "b"]);
    // Once settled, focus can refetch again.
    listMyLeave.mockResolvedValueOnce(page([row("c")], null));
    await fireFocus();
    expect(listMyLeave).toHaveBeenLastCalledWith({ limit: 10 });
    expect(latest.items.map((r) => r.id)).toEqual(["c"]);
  });
});

describe("unmount safety", () => {
  it("a load-more resolving after unmount resolves 0 without touching state", async () => {
    listMyLeave.mockResolvedValueOnce(page([row("a")], "C1"));
    const renderer = await render();
    const pending = deferred<ReturnType<typeof page>>();
    listMyLeave.mockReturnValueOnce(pending.promise);
    let loading!: Promise<number>;
    act(() => {
      loading = latest.loadMore();
    });
    act(() => renderer.unmount());
    let count = -1;
    await act(async () => {
      pending.resolve(page([row("b")], null));
      count = await loading;
    });
    expect(count).toBe(0);
  });
});

describe("applyWriteView — swapping a write response into the list", () => {
  it("replaces the matching row and keeps the list row's employeeName when the view omits it", async () => {
    listMyLeave.mockResolvedValueOnce(
      page(
        [
          row("r1", { employeeName: "Arya", status: "pending" }),
          row("r2", { employeeName: "Ben", status: "pending" }),
        ],
        null
      )
    );
    await render();
    const writeView = {
      ...row("r1", { status: "cancelled" }),
      employeeName: undefined,
    } as unknown as LeaveRequestRow;
    act(() => {
      latest.applyWriteView(writeView);
    });
    expect(latest.items[0]).toMatchObject({
      id: "r1",
      status: "cancelled",
      employeeName: "Arya",
    });
    expect(latest.items[1].id).toBe("r2");
    expect(latest.items[1].employeeName).toBe("Ben");
  });

  it("uses the write view's employeeName when it is present", async () => {
    listMyLeave.mockResolvedValueOnce(
      page([row("r1", { employeeName: "Arya" })], null)
    );
    await render();
    act(() => {
      latest.applyWriteView(
        row("r1", { employeeName: "Arya Rao", status: "cancelled" })
      );
    });
    expect(latest.items[0].employeeName).toBe("Arya Rao");
    expect(latest.items[0].status).toBe("cancelled");
  });
});

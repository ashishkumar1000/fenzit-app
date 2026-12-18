/**
 * useNotifications edge/race coverage (the shared store's base paths live in
 * __tests__/useNotifications.test.ts). Pinned here:
 *   - a first-load failure distinguishes "failed with no data" from empty;
 *   - pagination failure keeps the existing rows, clears the paging spinner
 *     and allows a retry; a second tap while page 2 is in flight is a no-op;
 *   - marking an unknown id read never POSTs;
 *   - mark-all-read is a no-op only when there are no rows AND the badge is 0;
 *   - rollbacks preserve a row that arrived after the snapshot (live refetch
 *     race) and reconcile the known rows by id;
 *   - concurrent page-1 loads share one request.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";

jest.mock("../../services", () => ({
  notificationService: {
    list: jest.fn(),
    unreadCount: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
  },
}));
jest.mock("../../services/resetRegistry", () => ({
  registerReset: jest.fn(),
}));

import { notificationService } from "../../services";
import type { ApiNotification, Paginated } from "../../services";
import {
  clearNotifications,
  loadMoreNotifications,
  loadNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  useNotifications,
} from "./useNotifications";

const list = notificationService.list as jest.Mock;
const unreadCount = notificationService.unreadCount as jest.Mock;
const markRead = notificationService.markRead as jest.Mock;
const markAllRead = notificationService.markAllRead as jest.Mock;

function makeNotification(
  id: string,
  overrides: Partial<ApiNotification> = {}
): ApiNotification {
  return {
    id,
    jobId: `job-${id}`,
    eventType: "on_my_way",
    entityType: null,
    entityId: null,
    payload: { job_number: `JB-${id}`, step: "on_my_way" },
    readAt: null,
    createdAt: "2026-11-01T08:00:00.000Z",
    ...overrides,
  };
}

function page(
  data: ApiNotification[],
  nextCursor: string | null
): Paginated<ApiNotification> {
  return { data, nextCursor, hasMore: nextCursor !== null };
}

const apiFailure = (status: number, message = "Request failed") =>
  Object.assign(new Error(message), { status });

let probe: ReturnType<typeof useNotifications> | null = null;
function Probe(): null {
  probe = useNotifications();
  return null;
}

let mounted: ReactTestRenderer.ReactTestRenderer | null = null;

async function mountProbe(): Promise<void> {
  await act(async () => {
    mounted = ReactTestRenderer.create(React.createElement(Probe));
  });
}

async function run(fn: () => Promise<unknown>): Promise<void> {
  await act(async () => {
    await fn();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  clearNotifications();
  probe = null;
  unreadCount.mockResolvedValue({ unreadCount: 0 });
  list.mockResolvedValue(page([], null));
  markRead.mockResolvedValue({ markedCount: 1 });
  markAllRead.mockResolvedValue({ markedCount: 1 });
});

afterEach(async () => {
  if (mounted) {
    const r = mounted;
    mounted = null;
    await act(async () => {
      r.unmount();
    });
  }
  jest.restoreAllMocks();
});

describe("list load edge cases", () => {
  it("a first-load failure marks the load finished with the error and no rows", async () => {
    list.mockRejectedValue(apiFailure(500, "Server error"));
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    await mountProbe();

    await run(() => loadNotifications());

    expect(probe?.isLoading).toBe(false);
    expect(probe?.hasLoaded).toBe(false);
    expect(probe?.items).toEqual([]);
    expect(probe?.error).toBe("Server error");
  });

  it("concurrent unforced page-1 loads share one request", async () => {
    let release!: (v: Paginated<ApiNotification>) => void;
    list.mockImplementationOnce(
      () =>
        new Promise<Paginated<ApiNotification>>((res) => {
          release = res;
        })
    );
    await mountProbe();

    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = loadNotifications();
      second = loadNotifications();
      await Promise.resolve();
    });
    expect(list).toHaveBeenCalledTimes(1);

    release(page([makeNotification("a")], null));
    await act(async () => {
      await Promise.all([first, second]);
    });
    expect(list).toHaveBeenCalledTimes(1);
    expect(probe?.items.map((n) => n.id)).toEqual(["a"]);
  });
});

describe("pagination edge cases", () => {
  it("a page-2 failure keeps existing rows, clears the spinner, and a retry appends", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    list
      .mockResolvedValueOnce(page([makeNotification("a")], "cursor-1"))
      .mockRejectedValueOnce(apiFailure(500, "Page failed"))
      .mockResolvedValueOnce(page([makeNotification("b")], null));
    await mountProbe();
    await run(() => loadNotifications());

    await run(() => loadMoreNotifications());
    expect(probe?.items.map((n) => n.id)).toEqual(["a"]);
    expect(probe?.isLoadingMore).toBe(false);
    expect(probe?.isLoading).toBe(false);
    expect(probe?.error).toBe("Page failed");
    expect(probe?.hasMore).toBe(true); // cursor still usable

    await run(() => loadMoreNotifications());
    expect(probe?.items.map((n) => n.id)).toEqual(["a", "b"]);
    expect(probe?.error).toBeNull();
    expect(probe?.hasMore).toBe(false);
    expect(list).toHaveBeenLastCalledWith({ cursor: "cursor-1" });
  });

  it("a second loadMore tap while page 2 is in flight does not fire a second GET", async () => {
    list
      .mockResolvedValueOnce(page([makeNotification("a")], "cursor-1"))
      .mockImplementationOnce(
        () =>
          new Promise<Paginated<ApiNotification>>((res) => {
            releasePage2 = res;
          })
      );
    let releasePage2!: (v: Paginated<ApiNotification>) => void;
    await mountProbe();
    await run(() => loadNotifications());

    let second!: Promise<void>;
    await act(async () => {
      void loadMoreNotifications();
      second = loadMoreNotifications();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(list).toHaveBeenCalledTimes(2);
    await expect(second).resolves.toBeUndefined();

    await act(async () => {
      releasePage2(page([makeNotification("b")], null));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(probe?.items.map((n) => n.id)).toEqual(["a", "b"]);
    expect(list).toHaveBeenCalledTimes(2);
  });
});

describe("read-state mutations edge cases", () => {
  it("marking an unknown row read is a no-op (no POST, no state change)", async () => {
    list.mockResolvedValue(page([makeNotification("a")], null));
    await mountProbe();
    await run(() => loadNotifications());

    await run(() => markNotificationRead("does-not-exist"));
    expect(markRead).not.toHaveBeenCalled();
    expect(probe?.items.map((n) => n.id)).toEqual(["a"]);
    expect(probe?.unreadCount).toBe(0);
  });

  it("mark-all-read is a no-op with no rows and a zero badge", async () => {
    unreadCount.mockResolvedValue({ unreadCount: 0 });
    list.mockResolvedValue(page([], null));
    await mountProbe();
    await run(() => loadNotifications());

    await run(() => markAllNotificationsRead());
    expect(markAllRead).not.toHaveBeenCalled();
  });

  it("mark-all-read rollback restores snapshot rows by id and preserves rows that arrived meanwhile", async () => {
    unreadCount.mockResolvedValue({ unreadCount: 2 });
    list.mockResolvedValueOnce(
      page([makeNotification("a"), makeNotification("b")], null)
    );
    await mountProbe();
    await run(() => loadNotifications());

    let rejectAll!: (e: unknown) => void;
    markAllRead.mockImplementationOnce(
      () =>
        new Promise((_res, rej) => {
          rejectAll = rej;
        })
    );
    let pending!: Promise<void>;
    await act(async () => {
      pending = markAllNotificationsRead();
      await Promise.resolve();
    });
    // Optimistic state: both snapshot rows are read.
    expect(probe?.items.every((n) => n.readAt !== null)).toBe(true);
    expect(probe?.unreadCount).toBe(0);

    // A live refetch lands while the POST is still in flight: row `c` is
    // new (already read), while `a`/`b` are back as unread server truth.
    list.mockResolvedValueOnce(
      page(
        [
          makeNotification("c", { readAt: "2026-11-02T00:00:00.000Z" }),
          makeNotification("a"),
          makeNotification("b"),
        ],
        null
      )
    );
    await run(() => loadNotifications({ force: true }));

    await act(async () => {
      rejectAll(apiFailure(500));
      await pending;
      await Promise.resolve();
    });

    // Re-paired by id: a/b restored to unread; c untouched (kept its readAt).
    expect(probe?.items.map((n) => [n.id, n.readAt])).toEqual([
      ["c", "2026-11-02T00:00:00.000Z"],
      ["a", null],
      ["b", null],
    ]);
    expect(probe?.mutationError).toBe("Request failed");
  });

  it("mark-read rollback re-pairs the row by id and keeps rows fetched meanwhile", async () => {
    unreadCount.mockResolvedValue({ unreadCount: 1 });
    list.mockResolvedValueOnce(page([makeNotification("a")], null));
    await mountProbe();
    await run(() => loadNotifications());

    let rejectRead!: (e: unknown) => void;
    markRead.mockImplementationOnce(
      () =>
        new Promise((_res, rej) => {
          rejectRead = rej;
        })
    );
    let pending!: Promise<void>;
    await act(async () => {
      pending = markNotificationRead("a");
      await Promise.resolve();
    });
    expect(probe?.items[0].readAt).not.toBeNull();

    list.mockResolvedValueOnce(
      page(
        [
          makeNotification("c"),
          makeNotification("a", { payload: { job_number: "LIVE" } }),
        ],
        null
      )
    );
    await run(() => loadNotifications({ force: true }));

    await act(async () => {
      rejectRead(apiFailure(422));
      await pending;
      await Promise.resolve();
    });

    const byId = new Map(probe!.items.map((n) => [n.id, n]));
    expect(probe?.items.map((n) => n.id)).toEqual(["c", "a"]);
    expect(byId.get("c")?.readAt).toBeNull();
    // Only readAt is rolled back: the live payload fetched meanwhile stays.
    expect(byId.get("a")?.readAt).toBeNull();
    expect(byId.get("a")?.payload).toEqual({ job_number: "LIVE" });
    expect(probe?.mutationError).toBe("Request failed");
    expect(unreadCount).toHaveBeenCalledTimes(2); // mount + rollback reconcile
  });
});

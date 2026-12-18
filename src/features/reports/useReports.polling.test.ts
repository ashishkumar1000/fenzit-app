/**
 * `useReports` — the store's edge paths not covered by the root suite:
 * consecutive poll failure counting (`syncPaused` on the third, reset by a
 * success), stale failed responses that must not overwrite a newer load,
 * and cursor pagination (`loadMore`) with its guards.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("../../services", () => ({
  reportService: {
    listReports: jest.fn(),
    createReport: jest.fn(),
    getReportStatus: jest.fn(),
    retryReport: jest.fn(),
  },
  TECHNICIAN_JOB_ACTIVITY_TYPE: "technician_job_activity",
}));

import { reportService } from "../../services";
import type { ReportListItem } from "../../services";
import { REPORTS_POLL_MS } from "./reportModel";
import { clearReports, loadReports, useReports } from "./useReports";

const listReports = reportService.listReports as jest.Mock;
const T0 = 1_000_000_000_000;

const makeRow = (overrides: Partial<ReportListItem> = {}): ReportListItem => ({
  id: "r-1",
  reportType: "technician_job_activity",
  range: { startDate: "2026-09-01", endDate: "2026-09-07" },
  technicianCount: null,
  officeCount: null,
  status: "ready",
  errorCode: null,
  createdAt: "2026-09-08T06:05:00.000Z",
  completedAt: "2026-09-08T06:06:00.000Z",
  ...overrides,
});

const page = (
  rows: ReportListItem[],
  overrides: { nextCursor?: string | null; hasMore?: boolean } = {}
) => ({
  data: rows,
  nextCursor: overrides.nextCursor ?? null,
  hasMore: overrides.hasMore ?? false,
});

let probe: ReturnType<typeof useReports> | null = null;
let instance: ReactTestRenderer | null = null;
let fakeTimersInstalled = false;
let warnSpy: jest.SpyInstance;

function Probe(): null {
  probe = useReports();
  return null;
}

async function mountAt(at: number): Promise<void> {
  jest.useFakeTimers({ now: at });
  fakeTimersInstalled = true;
  await act(async () => {
    instance = create(React.createElement(Probe));
  });
}

async function resetStore(): Promise<void> {
  if (instance) {
    await act(async () => {
      instance?.unmount();
    });
    instance = null;
    probe = null;
  }
  clearReports();
}

beforeEach(async () => {
  await resetStore();
  jest.clearAllMocks();
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => undefined);
  listReports.mockResolvedValue(page([makeRow()]));
});

afterEach(async () => {
  if (instance) {
    await act(async () => {
      instance?.unmount();
    });
    instance = null;
    probe = null;
  }
  if (fakeTimersInstalled) {
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    fakeTimersInstalled = false;
  }
  warnSpy.mockRestore();
  clearReports();
});

async function tick(): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(REPORTS_POLL_MS);
  });
}

describe("poll failure accounting", () => {
  it("pauses after three consecutive poll failures and resets the count on a success", async () => {
    listReports.mockResolvedValue(page([makeRow({ status: "queued" })]));
    await mountAt(T0);
    expect(listReports).toHaveBeenCalledTimes(1);

    // Two failures: still polling, not paused.
    listReports.mockRejectedValueOnce(new Error("offline"));
    await tick();
    expect(probe?.syncPaused).toBe(false);
    listReports.mockRejectedValueOnce(new Error("offline"));
    await tick();
    expect(probe?.syncPaused).toBe(false);
    expect(probe?.reports).toHaveLength(1);

    // A success resets the consecutive count and clears the error.
    listReports.mockResolvedValueOnce(
      page([makeRow({ status: "generating" })])
    );
    await tick();
    expect(probe?.syncPaused).toBe(false);
    expect(probe?.error).toBeNull();
    expect(probe?.reports[0].status).toBe("generating");

    // Two more failures must not trip the pause (the success reset it).
    listReports.mockRejectedValueOnce(new Error("offline"));
    await tick();
    listReports.mockRejectedValueOnce(new Error("offline"));
    await tick();
    expect(probe?.syncPaused).toBe(false);

    // Third consecutive failure pauses sync and keeps the stale rows.
    listReports.mockRejectedValueOnce(new Error("offline"));
    await tick();
    expect(probe?.syncPaused).toBe(true);
    expect(probe?.reports).toHaveLength(1);
    expect(probe?.error).toBe("offline");

    // Paused sync stops polling: further time passing makes no new list call.
    const callsAtPause = listReports.mock.calls.length;
    await tick();
    await tick();
    expect(listReports).toHaveBeenCalledTimes(callsAtPause);
  });
});

describe("stale responses", () => {
  it("a stale failed response cannot overwrite a newer successful load", async () => {
    await mountAt(T0);
    expect(probe?.reports.map((row) => row.id)).toEqual(["r-1"]);

    let rejectOld!: (error: unknown) => void;
    listReports.mockImplementationOnce(
      () =>
        new Promise<ReturnType<typeof page>>((_res, rej) => {
          rejectOld = rej;
        })
    );
    let oldLoad!: Promise<void>;
    await act(async () => {
      oldLoad = loadReports({ force: true });
    });

    listReports.mockResolvedValueOnce(page([makeRow({ id: "r-2" })]));
    await act(async () => {
      await loadReports({ force: true });
    });
    expect(probe?.reports.map((row) => row.id)).toEqual(["r-2"]);

    await act(async () => {
      rejectOld(new Error("stale failure"));
      await oldLoad;
    });

    // The late failure belongs to a superseded request: rows and error stay.
    expect(probe?.reports.map((row) => row.id)).toEqual(["r-2"]);
    expect(probe?.error).toBeNull();
  });
});

describe("loadMore", () => {
  it("fetches the next cursor once, appends the page, and ignores a second call while in flight", async () => {
    listReports.mockResolvedValue(
      page([makeRow({ id: "r-1" })], { nextCursor: "c1", hasMore: true })
    );
    await mountAt(T0);
    expect(listReports).toHaveBeenCalledTimes(1);

    let resolveNext!: (value: ReturnType<typeof page>) => void;
    listReports.mockImplementationOnce(
      () =>
        new Promise<ReturnType<typeof page>>((res) => {
          resolveNext = res;
        })
    );

    act(() => {
      probe?.loadMore();
    });
    expect(listReports).toHaveBeenLastCalledWith("c1");
    expect(listReports).toHaveBeenCalledTimes(2);
    expect(probe?.isLoadingMore).toBe(true);

    // A second loadMore while the first is still in flight is a no-op.
    act(() => {
      probe?.loadMore();
    });
    expect(listReports).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveNext(
        page([makeRow({ id: "r-2" })], { nextCursor: null, hasMore: false })
      );
    });
    expect(probe?.reports.map((row) => row.id)).toEqual(["r-1", "r-2"]);
    expect(probe?.isLoadingMore).toBe(false);
    expect(probe?.hasMore).toBe(false);

    // No cursor left: loadMore stays idle.
    act(() => {
      probe?.loadMore();
    });
    expect(listReports).toHaveBeenCalledTimes(2);
  });

  it("a failed next page keeps the loaded rows and surfaces the error", async () => {
    listReports.mockResolvedValue(
      page([makeRow({ id: "r-1" })], { nextCursor: "c1", hasMore: true })
    );
    await mountAt(T0);

    listReports.mockRejectedValueOnce(new Error("page down"));
    await act(async () => {
      probe?.loadMore();
      await Promise.resolve();
    });

    expect(probe?.reports.map((row) => row.id)).toEqual(["r-1"]);
    expect(probe?.error).toBe("page down");
    expect(probe?.isLoadingMore).toBe(false);
  });
});

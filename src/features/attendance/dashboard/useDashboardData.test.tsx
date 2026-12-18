/**
 * Hook tests for `useDashboardData` — the owner dashboard's load/refetch
 * engine. Requirements pinned:
 *  - one focus `load()` fetches the dashboard; refetching tracks every
 *    in-flight load (button feedback) and settles on success/failure;
 *  - first-load failure sets firstLoadError, a refetch failure keeps the
 *    last-good envelope and sets refetchError (cleared on next success);
 *  - manual Refresh / office pick hold the card shimmer with a refcount so
 *    overlapping pulls never clear each other early; focus loads stay
 *    silent (no manualShimmer);
 *  - an office pick commits immediately and refetches with the office id;
 *    a FAILED pick reverts the picker to where the on-screen rows came
 *    from (last-good pair — never a picked office over old numbers);
 *  - the offices fallback list runs in parallel only while the envelope
 *    carries no `offices`, ignores stale responses, and never overwrites
 *    a known count with a fallback count.
 */
jest.mock("../../../services", () => ({
  fetchDashboard: jest.fn(),
  officesService: {
    list: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { fetchDashboard, officesService } from "../../../services";
import type { AttendanceDashboardData } from "../../../services";
import { LOAD_ERROR_COPY } from "./LoadErrorRetry";
import { useDashboardData } from "./useDashboardData";

const fetchMock = fetchDashboard as jest.Mock;
const officesList = officesService.list as jest.Mock;

type Hook = ReturnType<typeof useDashboardData>;
let latest: Hook;

function Probe() {
  latest = useDashboardData();
  return null;
}

async function flush(n = 6) {
  await act(async () => {
    for (let i = 0; i < n; i++) await Promise.resolve();
  });
}

function envelope(
  overrides: Partial<AttendanceDashboardData> = {}
): AttendanceDashboardData {
  return {
    date: "2026-10-01",
    counts: {
      tracked: 5,
      checkedIn: 2,
      notCheckedIn: 2,
      late: 0,
      onLeave: 1,
      shortDay: 0,
    },
    flags: { checkoutMissing: [], fakeLocationAttempt: [] },
    offices: [
      { id: "o1", name: "Hero wala", tracked: 3, checkedIn: 2 },
      { id: "o2", name: "Yuka", tracked: 2, checkedIn: 0 },
    ],
    ...overrides,
  } as AttendanceDashboardData;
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

beforeEach(() => {
  jest.resetAllMocks();
  fetchMock.mockResolvedValue(envelope());
  officesList.mockResolvedValue([{ id: "f1", name: "Fallback" }]);
});

describe("load lifecycle + failure postures", () => {
  it("load fetches, tracks refetching in flight, then settles the envelope + hasSettled", async () => {
    const pending = deferred<AttendanceDashboardData>();
    fetchMock.mockReturnValueOnce(pending.promise);
    await render();
    expect(latest.hasSettled).toBe(false);
    expect(latest.refetching).toBe(false);
    let loading!: Promise<void>;
    act(() => {
      loading = latest.load();
    });
    expect(latest.refetching).toBe(true);
    // While the first load is in flight the fallback offices list runs too.
    expect(officesList).toHaveBeenCalledTimes(1);
    await act(async () => {
      pending.resolve(envelope());
      await loading;
    });
    await flush();
    expect(latest.hasSettled).toBe(true);
    expect(latest.refetching).toBe(false);
    expect(latest.data).toEqual(envelope());
    expect(latest.officeCount).toBe(2);
    expect(latest.firstLoadError).toBeNull();
    expect(latest.refetchError).toBe(false);
  });

  it("a first-load failure sets firstLoadError and settles; later success clears it", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(latest.hasSettled).toBe(true);
    expect(latest.firstLoadError).toBe(LOAD_ERROR_COPY);
    expect(latest.refetchError).toBe(false);
    expect(latest.data).toBeNull();
    expect(latest.refetching).toBe(false);

    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(latest.firstLoadError).toBeNull();
    expect(latest.data).toEqual(envelope());
  });

  it("a refetch failure keeps the last-good data and sets refetchError; next success clears it", async () => {
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    const lastGood = latest.data;
    fetchMock.mockRejectedValueOnce(new Error("down"));
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(latest.data).toBe(lastGood);
    expect(latest.refetchError).toBe(true);
    expect(latest.firstLoadError).toBeNull();
    expect(latest.hasSettled).toBe(true);

    fetchMock.mockResolvedValueOnce(
      envelope({ counts: { ...lastGood!.counts, tracked: 9 } })
    );
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(latest.refetchError).toBe(false);
    expect(latest.data!.counts.tracked).toBe(9);
  });

  it("drops stale load responses (older seq never commits or touches errors)", async () => {
    const first = deferred<AttendanceDashboardData>();
    const second = deferred<AttendanceDashboardData>();
    fetchMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await render();
    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = latest.load();
      p2 = latest.load();
    });
    // Latest resolves first with fresh data.
    await act(async () => {
      second.resolve(
        envelope({
          counts: {
            tracked: 9,
            checkedIn: 1,
            notCheckedIn: 2,
            late: 0,
            onLeave: 0,
            shortDay: 0,
          },
        })
      );
      await p2;
    });
    await flush();
    expect(latest.data!.counts.tracked).toBe(9);
    // Older response arrives late → dropped.
    await act(async () => {
      first.resolve(
        envelope({
          counts: {
            tracked: 1,
            checkedIn: 0,
            notCheckedIn: 0,
            late: 0,
            onLeave: 0,
            shortDay: 0,
          },
        })
      );
      await p1;
    });
    await flush();
    expect(latest.data!.counts.tracked).toBe(9);
  });

  it("a stale load rejection is ignored (never sets refetch/first-load error)", async () => {
    const first = deferred<AttendanceDashboardData>();
    const second = deferred<AttendanceDashboardData>();
    fetchMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await render();
    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = latest.load();
      p2 = latest.load();
    });
    await act(async () => {
      second.resolve(envelope());
      await p2;
    });
    await act(async () => {
      first.reject(new Error("old"));
      await p1;
    });
    await flush();
    expect(latest.firstLoadError).toBeNull();
    expect(latest.refetchError).toBe(false);
    expect(latest.data).not.toBeNull();
  });
});

describe("the offline fallback offices list", () => {
  it("does not call the fallback list once the envelope carries offices", async () => {
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(officesList).toHaveBeenCalledTimes(1); // first load (dataRef null)
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(officesList).toHaveBeenCalledTimes(1); // envelope has offices now
  });

  it("runs the fallback when the envelope has offices:null and adopts its count only when unknown", async () => {
    fetchMock.mockResolvedValueOnce(envelope({ offices: null }));
    officesList.mockResolvedValueOnce([
      { id: "f1", name: "A" },
      { id: "f2", name: "B" },
      { id: "f3", name: "C" },
    ]);
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(officesList).toHaveBeenCalledTimes(1);
    expect(latest.officeCount).toBe(3);

    // A known count is kept when a later fallback answers a different length.
    fetchMock.mockResolvedValueOnce(envelope({ offices: null }));
    officesList.mockResolvedValueOnce([{ id: "f1", name: "Only" }]);
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(officesList).toHaveBeenCalledTimes(2);
    expect(latest.officeCount).toBe(3);
  });

  it("a failed fallback list keeps the pill unknown / leaves tiles untouched", async () => {
    fetchMock.mockResolvedValueOnce(envelope({ offices: null }));
    officesList.mockRejectedValueOnce(new Error("down"));
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(latest.officeCount).toBeNull();
    expect(latest.data).not.toBeNull();
    expect(latest.firstLoadError).toBeNull();
    expect(latest.refetchError).toBe(false);
  });

  it("ignores stale fallback list resolutions AND rejections from an older load", async () => {
    const list1 = deferred<Array<{ id: string; name: string }>>();
    const fetch1 = deferred<AttendanceDashboardData>();
    // First load: fetch pending, list pending.
    officesList.mockReturnValueOnce(list1.promise);
    fetchMock.mockReturnValueOnce(fetch1.promise);
    await render();
    let p1!: Promise<void>;
    act(() => {
      p1 = latest.load();
    });
    // Second load bumps the sequence before list1 settles.
    const list2 = deferred<Array<{ id: string; name: string }>>();
    officesList.mockReturnValueOnce(list2.promise);
    fetchMock.mockResolvedValueOnce(envelope({ offices: null }));
    let p2!: Promise<void>;
    act(() => {
      p2 = latest.load();
    });
    await act(async () => {
      list1.resolve([{ id: "stale1", name: "Stale1" }]);
      await p2;
    });
    await flush();
    // list2 still pending → officeCount null; list1 was dropped by its seq.
    expect(latest.officeCount).toBeNull();
    await act(async () => {
      list2.resolve([{ id: "fresh", name: "Fresh" }]);
      await Promise.resolve();
    });
    await flush();
    expect(latest.officeCount).toBe(1);
    await act(async () => {
      fetch1.reject(new Error("old"));
      await p1;
    });
    await flush();
  });

  it("a stale fallback list rejection is ignored", async () => {
    const list1 = deferred<Array<{ id: string; name: string }>>();
    officesList.mockReturnValueOnce(list1.promise);
    fetchMock.mockResolvedValueOnce(envelope({ offices: null }));
    await render();
    let p1!: Promise<void>;
    act(() => {
      p1 = latest.load();
    });
    officesList.mockResolvedValueOnce([{ id: "fresh", name: "Fresh" }]);
    fetchMock.mockResolvedValueOnce(envelope({ offices: null }));
    let p2!: Promise<void>;
    act(() => {
      p2 = latest.load();
    });
    await act(async () => {
      list1.reject(new Error("old list"));
      await p2;
    });
    await flush();
    // The newer list resolved with one office; the stale rejection did not
    // clobber it or throw.
    expect(latest.officeCount).toBe(1);
  });
});

describe("manual shimmer + office picks", () => {
  it("refresh shows the shimmer and holds it until ALL overlapping pulls settle", async () => {
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(latest.manualShimmer).toBe(false);

    const first = deferred<AttendanceDashboardData>();
    const second = deferred<AttendanceDashboardData>();
    fetchMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    act(() => {
      latest.refresh();
    });
    expect(latest.manualShimmer).toBe(true);
    act(() => {
      latest.refresh();
    });
    expect(latest.manualShimmer).toBe(true);
    await act(async () => {
      first.resolve(envelope());
      await Promise.resolve();
    });
    await flush();
    // One shimmer still in flight → stays up.
    expect(latest.manualShimmer).toBe(true);
    await act(async () => {
      second.resolve(envelope());
      await Promise.resolve();
    });
    await flush();
    expect(latest.manualShimmer).toBe(false);
  });

  it("a plain load (focus refetch) never raises the manual shimmer", async () => {
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    const pending = deferred<AttendanceDashboardData>();
    fetchMock.mockReturnValueOnce(pending.promise);
    let p!: Promise<void>;
    act(() => {
      p = latest.load();
    });
    expect(latest.manualShimmer).toBe(false);
    await act(async () => {
      pending.resolve(envelope());
      await p;
    });
    await flush();
    expect(latest.manualShimmer).toBe(false);
  });

  it("an office pick commits immediately, fetches with the office id and adopts the envelope's count", async () => {
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    fetchMock.mockResolvedValueOnce(
      envelope({
        offices: [{ id: "o1", name: "Hero wala", tracked: 3, checkedIn: 2 }],
      })
    );
    await act(async () => {
      latest.onPickOffice({ id: "o1", name: "Hero wala" });
      await Promise.resolve();
    });
    await flush();
    expect(fetchMock).toHaveBeenLastCalledWith("o1");
    expect(latest.pickedOffice).toEqual({ id: "o1", name: "Hero wala" });
    expect(latest.manualShimmer).toBe(false);
    expect(latest.refetchError).toBe(false);
  });

  it("a failed first pick reverts the picker to All offices (last-good null) and later loads are bare", async () => {
    await render();
    await act(async () => {
      await latest.load();
    });
    await flush();
    fetchMock.mockRejectedValueOnce(new Error("pick failed"));
    await act(async () => {
      latest.onPickOffice({ id: "o1", name: "Hero wala" });
      await Promise.resolve();
    });
    await flush();
    expect(latest.pickedOffice).toBeNull();
    expect(latest.refetchError).toBe(true);
    expect(latest.data).not.toBeNull();

    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(fetchMock).toHaveBeenLastCalledWith(undefined);
    expect(latest.refetchError).toBe(false);
  });

  it("a failed pick AFTER a good filtered load reverts to the LAST-GOOD office (not All)", async () => {
    await render();
    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      latest.onPickOffice({ id: "o1", name: "Hero wala" });
      await Promise.resolve();
    });
    await flush();
    expect(latest.pickedOffice).toEqual({ id: "o1", name: "Hero wala" });
    expect(fetchMock).toHaveBeenLastCalledWith("o1");

    fetchMock.mockRejectedValueOnce(new Error("pick failed"));
    await act(async () => {
      latest.onPickOffice({ id: "o2", name: "Yuka" });
      await Promise.resolve();
    });
    await flush();
    // Reverted to the office the on-screen numbers were actually fetched for.
    expect(latest.pickedOffice).toEqual({ id: "o1", name: "Hero wala" });
    expect(latest.refetchError).toBe(true);

    // Subsequent loads still carry the last-good office id.
    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      await latest.load();
    });
    await flush();
    expect(fetchMock).toHaveBeenLastCalledWith("o1");
  });

  it("a failed pick whose refetch is for the SAME office does not revert the picker", async () => {
    await render();
    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      latest.onPickOffice({ id: "o1", name: "Hero wala" });
      await Promise.resolve();
    });
    await flush();
    // Re-picking the same office and failing should leave the picker alone.
    fetchMock.mockRejectedValueOnce(new Error("down"));
    await act(async () => {
      latest.onPickOffice({ id: "o1", name: "Hero wala" });
      await Promise.resolve();
    });
    await flush();
    expect(latest.pickedOffice).toEqual({ id: "o1", name: "Hero wala" });
    expect(latest.refetchError).toBe(true);
  });

  it("Reset (null pick) commits null and fetches bare, restoring the all-offices count", async () => {
    await render();
    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      latest.onPickOffice({ id: "o1", name: "Hero wala" });
      await Promise.resolve();
    });
    await flush();
    fetchMock.mockResolvedValueOnce(envelope());
    await act(async () => {
      latest.onPickOffice(null);
      await Promise.resolve();
    });
    await flush();
    expect(latest.pickedOffice).toBeNull();
    expect(fetchMock).toHaveBeenLastCalledWith(undefined);
    expect(latest.officeCount).toBe(2);
  });
});

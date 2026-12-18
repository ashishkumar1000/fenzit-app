/**
 * useOwnerJobSummary — the owner Home's 30-day employee-jobs summary.
 *
 * The window is the last 30 IST days (today inclusive), fetched only while
 * enabled. Postures: first load shows isLoading; success stores the summary;
 * failure stores a safe message; a refresh blips loading without blanking on
 * failure? (failure replaces error only when current); latest-wins drops a
 * stale response or stale rejection; disabling mid-flight stops the spinner
 * and ignores the late answer.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";

jest.mock("../../services", () => ({
  jobReportService: { ownerReport: jest.fn() },
}));

import { jobReportService } from "../../services";
import type { OwnerReportSummary } from "../../services";
import { useOwnerJobSummary } from "./useOwnerJobSummary";

const ownerReport = jobReportService.ownerReport as jest.Mock;

const NOW = "2026-09-04T04:00:00.000Z"; // 09:30 IST, Fri 4 Sep 2026

function summary(
  overrides: Partial<OwnerReportSummary> = {}
): OwnerReportSummary {
  return {
    range: { from: "2026-08-06", to: "2026-09-04" },
    headline: {
      employeeCreated: 4,
      employeeApproved: 3,
      employeeAutoApproved: 1,
      ownerCreated: 2,
    },
    pending: 1,
    ...overrides,
  };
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

type State = ReturnType<typeof useOwnerJobSummary>;
let state: State;

function Probe({ enabled }: { enabled: boolean }) {
  state = useOwnerJobSummary(enabled);
  return null;
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function mount(enabled: boolean) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<Probe enabled={enabled} />);
  });
  mounted.push(renderer);
  return {
    renderer,
    setEnabled: (next: boolean) =>
      act(() => {
        renderer.update(<Probe enabled={next} />);
      }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date(NOW) });
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
  jest.useRealTimers();
});

describe("useOwnerJobSummary", () => {
  it("does not call the server while disabled", () => {
    mount(false);

    expect(ownerReport).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      summary: null,
      isLoading: false,
      error: null,
    });

    act(() => state.refresh());
    expect(ownerReport).not.toHaveBeenCalled();
    expect(state.isLoading).toBe(false);
  });

  it("requests the last 30 IST days (today inclusive) and stores the answer", async () => {
    const pending = deferred<OwnerReportSummary>();
    ownerReport.mockReturnValueOnce(pending.promise);
    mount(true);

    expect(state.isLoading).toBe(true);
    expect(state.error).toBeNull();
    expect(ownerReport).toHaveBeenCalledWith({
      from: "2026-08-06",
      to: "2026-09-04",
    });

    const data = summary();
    await act(async () => {
      pending.resolve(data);
    });

    expect(state.summary).toEqual(data);
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();
  });

  it("surfaces an Error's message on failure and stops the spinner", async () => {
    ownerReport.mockRejectedValueOnce(new Error("Could not load report"));
    mount(true);
    await act(async () => {});

    expect(state.summary).toBeNull();
    expect(state.isLoading).toBe(false);
    expect(state.error).toBe("Could not load report");
  });

  it("surfaces a realistic ApiError plain object's message", async () => {
    ownerReport.mockRejectedValueOnce({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Check the report dates.",
    });
    mount(true);
    await act(async () => {});

    expect(state.isLoading).toBe(false);
    expect(state.error).toBe("Check the report dates.");
  });

  it.each([
    ["a plain string rejection", "offline"],
    ["undefined", undefined],
    ["null", null],
    ["a plain object", { status: 500 }],
    ["an Error with an empty message", new Error("")],
    ["an Error with a whitespace message", new Error("   ")],
    ["an ApiError with a whitespace message", { status: 500, message: "  " }],
  ])("uses the generic copy for %s", async (_name, rejection) => {
    ownerReport.mockRejectedValueOnce(rejection);
    mount(true);
    await act(async () => {});

    expect(state.isLoading).toBe(false);
    expect(state.error).toBe("Failed to load your job summary.");
  });

  it("refresh() clears a previous error and loads again", async () => {
    ownerReport.mockRejectedValueOnce(new Error("first failure"));
    mount(true);
    await act(async () => {});
    expect(state.error).toBe("first failure");

    const pending = deferred<OwnerReportSummary>();
    ownerReport.mockReturnValueOnce(pending.promise);
    act(() => state.refresh());
    expect(state.isLoading).toBe(true);
    expect(state.error).toBeNull();

    const next = summary({ pending: 0 });
    await act(async () => {
      pending.resolve(next);
    });
    expect(state.summary).toEqual(next);
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();
    expect(ownerReport).toHaveBeenCalledTimes(2);
  });

  it("latest wins: a slow older response cannot overwrite a newer one", async () => {
    const first = deferred<OwnerReportSummary>();
    const second = deferred<OwnerReportSummary>();
    ownerReport
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    mount(true);

    act(() => state.refresh());
    expect(ownerReport).toHaveBeenCalledTimes(2);

    const fresh = summary({ pending: 0 });
    await act(async () => {
      second.resolve(fresh);
    });
    expect(state.summary).toEqual(fresh);
    expect(state.isLoading).toBe(false);

    await act(async () => {
      first.resolve(summary({ pending: 9 }));
    });
    expect(state.summary).toEqual(fresh);
    expect(state.error).toBeNull();
  });

  it("latest wins: a stale rejection cannot set an error after a newer success", async () => {
    const first = deferred<OwnerReportSummary>();
    const second = deferred<OwnerReportSummary>();
    ownerReport
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    mount(true);

    act(() => state.refresh());
    await act(async () => {
      second.resolve(summary());
    });
    await act(async () => {
      first.reject(new Error("stale failure"));
    });

    expect(state.error).toBeNull();
    expect(state.isLoading).toBe(false);
  });

  it("disabling while a request is in flight stops the spinner and ignores the response", async () => {
    const pending = deferred<OwnerReportSummary>();
    ownerReport.mockReturnValueOnce(pending.promise);
    const { setEnabled } = mount(true);
    expect(state.isLoading).toBe(true);

    setEnabled(false);
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();

    await act(async () => {
      pending.resolve(summary());
    });
    expect(state.summary).toBeNull();
    expect(state.isLoading).toBe(false);
  });

  it("disabling clears a previous error", async () => {
    ownerReport.mockRejectedValueOnce(new Error("boom"));
    const { setEnabled } = mount(true);
    await act(async () => {});
    expect(state.error).toBe("boom");

    setEnabled(false);
    expect(state.error).toBeNull();
    expect(state.isLoading).toBe(false);
  });

  it("loads once enabled flips from false to true", async () => {
    const pending = deferred<OwnerReportSummary>();
    ownerReport.mockReturnValueOnce(pending.promise);
    const { setEnabled } = mount(false);
    expect(ownerReport).not.toHaveBeenCalled();
    expect(state.isLoading).toBe(false);

    setEnabled(true);
    expect(state.isLoading).toBe(true);
    expect(state.error).toBeNull();
    expect(ownerReport).toHaveBeenCalledTimes(1);
    expect(ownerReport).toHaveBeenCalledWith({
      from: "2026-08-06",
      to: "2026-09-04",
    });

    const data = summary({ pending: 0 });
    await act(async () => {
      pending.resolve(data);
    });

    expect(state.summary).toEqual(data);
    expect(state.isLoading).toBe(false);
    expect(state.error).toBeNull();
  });
});

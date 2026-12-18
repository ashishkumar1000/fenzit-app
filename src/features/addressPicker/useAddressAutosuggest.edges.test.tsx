/**
 * useAddressAutosuggest race/error edges: abort-shaped autosuggest failures
 * stay silent, stale failures are discarded, empty error messages use the
 * fallback copy, unmount aborts both in-flight controllers, retry without a
 * prior query is inert, and resolve is re-entrancy guarded.
 */
jest.mock("../../services", () => ({
  placesService: {
    autosuggest: jest.fn(),
    resolve: jest.fn(),
  },
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { placesService } from "../../services";
import { useAddressAutosuggest } from "./useAddressAutosuggest";

const autosuggest = placesService.autosuggest as jest.Mock;
const resolveMock = placesService.resolve as jest.Mock;

let probe: ReturnType<typeof useAddressAutosuggest>;
function Probe() {
  probe = useAddressAutosuggest();
  return null;
}

function mount() {
  let root!: ReactTestRenderer;
  act(() => {
    root = create(<Probe />);
  });
  return root;
}

async function flush(n = 6) {
  for (let i = 0; i < n; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

async function typeAndSettle(text: string) {
  act(() => {
    probe.setQuery(text);
  });
  act(() => {
    jest.advanceTimersByTime(300);
  });
  await act(async () => {
    await flush();
  });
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

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useAddressAutosuggest failure edges", () => {
  it("an abort-shaped autosuggest rejection stays silent (no error state)", async () => {
    autosuggest.mockRejectedValueOnce({ status: 0, code: "CANCELLED" });
    mount();
    await typeAndSettle("and");
    expect(probe.phase).not.toBe("error");
    expect(probe.errorMessage).toBeNull();
  });

  it("falls back to the generic message when the rejection has no message", async () => {
    autosuggest.mockRejectedValueOnce({});
    mount();
    await typeAndSettle("and");
    expect(probe.phase).toBe("error");
    expect(probe.errorMessage).toBe("Something went wrong");
  });

  it("a stale rejection that lands after a newer result never shows the old error", async () => {
    const first = deferred<unknown>();
    autosuggest.mockReturnValueOnce(first.promise);
    mount();
    act(() => {
      probe.setQuery("and");
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });
    await act(async () => {
      await flush();
    });
    expect(autosuggest).toHaveBeenCalledTimes(1);

    autosuggest.mockResolvedValueOnce([
      { placeId: "p2", text: "Andheri East" },
    ]);
    await typeAndSettle("andheri e");
    expect(probe.phase).toBe("results");

    await act(async () => {
      first.reject(new Error("old request failed"));
      await flush();
    });
    expect(probe.errorMessage).toBeNull();
    expect(probe.phase).toBe("results");
    expect(probe.suggestions).toEqual([
      { placeId: "p2", text: "Andheri East" },
    ]);
  });

  it("retry without any prior query does nothing", () => {
    mount();
    act(() => {
      probe.retry();
    });
    expect(autosuggest).not.toHaveBeenCalled();
  });
});

describe("useAddressAutosuggest unmount aborts", () => {
  it("unmount aborts both in-flight autosuggest and resolve controllers", async () => {
    autosuggest.mockResolvedValueOnce([{ placeId: "p1", text: "Andheri" }]);
    resolveMock.mockReturnValueOnce(new Promise(() => undefined));
    const root = mount();
    await typeAndSettle("and");
    expect(probe.suggestions).toHaveLength(1);

    // Start a resolve (holds its controller).
    act(() => {
      void probe.resolvePlace("p1");
    });
    const resolveSignal = resolveMock.mock.calls[0][2] as AbortSignal;
    expect(resolveSignal.aborted).toBe(false);

    // Also leave an autosuggest request in flight.
    const pending = deferred<unknown>();
    autosuggest.mockReturnValueOnce(pending.promise);
    act(() => {
      probe.setQuery("andh");
    });
    act(() => {
      jest.advanceTimersByTime(300);
    });
    await act(async () => {
      await flush();
    });
    const autoSignal = autosuggest.mock.calls[1][2] as AbortSignal;
    expect(autoSignal.aborted).toBe(false);

    act(() => root.unmount());
    expect(autoSignal.aborted).toBe(true);
    expect(resolveSignal.aborted).toBe(true);
  });
});

describe("useAddressAutosuggest resolve edges", () => {
  it("a double-tap while resolve is in flight returns null without a second call", async () => {
    autosuggest.mockResolvedValueOnce([{ placeId: "p1", text: "Andheri" }]);
    const gate = deferred<unknown>();
    resolveMock.mockReturnValueOnce(gate.promise);
    mount();
    await typeAndSettle("and");

    let first!: Promise<unknown>;
    act(() => {
      first = probe.resolvePlace("p1");
    });
    let second: unknown;
    await act(async () => {
      second = await probe.resolvePlace("p1");
    });
    expect(second).toBeNull();
    expect(resolveMock).toHaveBeenCalledTimes(1);
    expect(probe.phase).toBe("resolving");

    await act(async () => {
      gate.resolve({ placeId: "p1" });
      await first;
    });
    expect(probe.resolvingPlaceId).toBeNull();
  });

  it("a resolve rejection with no message uses the generic copy", async () => {
    resolveMock.mockRejectedValueOnce({});
    mount();
    let result: unknown;
    await act(async () => {
      result = await probe.resolvePlace("p1");
    });
    expect(result).toBeNull();
    expect(probe.phase).toBe("resolve-failed");
    expect(probe.errorMessage).toBe("Something went wrong");
  });

  it("an abort-shaped resolve rejection stays silent (no resolve error)", async () => {
    resolveMock.mockRejectedValueOnce({ name: "AbortError" });
    mount();
    let result: unknown;
    await act(async () => {
      result = await probe.resolvePlace("p1");
    });
    expect(result).toBeNull();
    expect(probe.errorMessage).toBeNull();
    expect(probe.phase).not.toBe("resolve-failed");
  });

  it("a resolve that returns after unmount does not update state", async () => {
    const gate = deferred<unknown>();
    resolveMock.mockReturnValueOnce(gate.promise);
    const root = mount();
    let pending!: Promise<unknown>;
    act(() => {
      pending = probe.resolvePlace("p1");
    });
    act(() => root.unmount());
    let result: unknown;
    await act(async () => {
      gate.resolve({ placeId: "p1", formattedAddress: "x" });
      result = await pending;
    });
    expect(result).toBeNull();
    expect(probe.resolvingPlaceId).toBe("p1");
  });
});

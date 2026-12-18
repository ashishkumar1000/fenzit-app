/**
 * useBusinessTypeOptions — the Edit profile picker's options source.
 *
 * The list lives on the backend, so the hook owns its own lifecycle:
 *   - initial "loading";
 *   - success → "ready" with the server list (even an empty list is ready);
 *   - failure → "error" with no stale options;
 *   - retry() starts a fresh request and aborts the previous one;
 *   - unmount aborts the in-flight request so a late answer is ignored.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";

jest.mock("../../services", () => ({
  companyApi: { listBusinessTypes: jest.fn() },
}));

import { companyApi } from "../../services";
import { useBusinessTypeOptions } from "./useBusinessTypeOptions";

const listMock = companyApi.listBusinessTypes as jest.Mock;

type Options = ReturnType<typeof useBusinessTypeOptions>;
let state: Options;

function Probe() {
  state = useBusinessTypeOptions();
  return null;
}

let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

function mount() {
  act(() => {
    renderer = create(<Probe />);
  });
}

function unmount() {
  if (renderer) {
    act(() => renderer!.unmount());
    renderer = null;
  }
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

const TYPES = [
  { code: "ac", label: "AC service" },
  { code: "plumbing", label: "Plumbing" },
];

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  unmount();
});

describe("useBusinessTypeOptions", () => {
  it("starts loading, then becomes ready with the fetched options", async () => {
    const pending = deferred<typeof TYPES>();
    listMock.mockReturnValueOnce(pending.promise);
    mount();

    expect(state).toMatchObject({ status: "loading", options: [] });

    await act(async () => {
      pending.resolve(TYPES);
    });

    expect(state.status).toBe("ready");
    expect(state.options).toEqual(TYPES);
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(typeof listMock.mock.calls[0][0]).toBe("object"); // AbortSignal
  });

  it("an empty server list is ready, not error (the screen shows 'none yet')", async () => {
    listMock.mockResolvedValueOnce([]);
    mount();
    await act(async () => {});

    expect(state).toMatchObject({ status: "ready", options: [] });
  });

  it("becomes error with no options when the request fails", async () => {
    listMock.mockRejectedValueOnce(new Error("offline"));
    mount();
    await act(async () => {});

    expect(state).toMatchObject({ status: "error", options: [] });
  });

  it("retry issues a new request and recovers from an error", async () => {
    listMock
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(TYPES);
    mount();
    await act(async () => {});
    expect(state.status).toBe("error");

    act(() => {
      state.retry();
    });
    expect(state).toMatchObject({ status: "loading", options: [] });
    await act(async () => {});

    expect(listMock).toHaveBeenCalledTimes(2);
    expect(state.status).toBe("ready");
    expect(state.options).toEqual(TYPES);
  });

  it("a retry aborts the previous request; its late answer cannot overwrite the newer one", async () => {
    const first = deferred<typeof TYPES>();
    const second = deferred<typeof TYPES>();
    listMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    mount();
    const firstSignal = listMock.mock.calls[0][0] as AbortSignal;

    act(() => {
      state.retry();
    });
    expect(firstSignal.aborted).toBe(true);

    // The superseded request settles after the retry started — it must be
    // ignored, leaving the hook loading until the second request answers.
    await act(async () => {
      first.resolve([{ code: "old", label: "Old" }]);
    });
    expect(state.status).toBe("loading");

    await act(async () => {
      second.resolve(TYPES);
    });
    expect(state).toMatchObject({ status: "ready", options: TYPES });
  });

  it("a superseded failure is ignored too", async () => {
    const first = deferred<typeof TYPES>();
    const second = deferred<typeof TYPES>();
    listMock
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    mount();

    act(() => {
      state.retry();
    });
    await act(async () => {
      first.reject(new Error("old failure"));
    });
    expect(state.status).toBe("loading");

    await act(async () => {
      second.resolve(TYPES);
    });
    expect(state.status).toBe("ready");
  });

  it("unmount aborts the in-flight request", async () => {
    const pending = deferred<typeof TYPES>();
    listMock.mockReturnValueOnce(pending.promise);
    mount();
    const signal = listMock.mock.calls[0][0] as AbortSignal;
    expect(signal.aborted).toBe(false);

    unmount();

    expect(signal.aborted).toBe(true);
    // Settling after unmount must not throw or warn into the next test.
    await act(async () => {
      pending.reject(new Error("aborted"));
    });
  });
});

/**
 * apiClient's remaining contract seams, isolated from the 401 suite:
 *  - the server-driven request deadline (`api_timeout_ms` clamped to 5s–120s,
 *    malformed values fall back to the shipped API_TIMEOUT);
 *  - the 403 `onForbidden` hook fires only for a request that carried a token;
 *  - the 402 `SUBSCRIPTION_EXPIRED` hook fires only for that exact code;
 *  - a caller-supplied AbortSignal aborts a live request through the
 *    interceptor's own controller (not only when pre-aborted).
 */
jest.mock("../authToken", () => {
  let token: string | null = null;
  return {
    getAuthToken: jest.fn(() => token),
    setAuthToken: jest.fn((t: string) => {
      token = t;
    }),
    clearAuthToken: jest.fn(() => {
      token = null;
    }),
  };
});
jest.mock("../remoteConfig", () => ({
  getRemoteConfig: jest.fn(() => ({
    api_timeout_ms: 30000,
  })),
}));
jest.mock("../clientMetadata", () => ({
  clientMetadataHeaders: jest.fn(() => ({})),
}));

import type { AxiosRequestConfig } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { API_TIMEOUT } from "../../config";
import {
  apiClient,
  setOnForbidden,
  setOnSubscriptionExpired,
  setOnUnauthorized,
} from "./apiClient";
import { clearAuthToken, setAuthToken } from "../authToken";
import { getRemoteConfig } from "../remoteConfig";

const getRemoteConfigMock = getRemoteConfig as jest.Mock;

function failAdapter(
  status: number,
  data: unknown = { error_code: "UNKNOWN" }
) {
  return (config: AxiosRequestConfig) =>
    Promise.reject({
      isAxiosError: true,
      config,
      response: { status, data },
    });
}

beforeEach(() => {
  jest.clearAllMocks();
  setOnUnauthorized(null);
  setOnForbidden(null);
  setOnSubscriptionExpired(null);
  clearAuthToken();
  getRemoteConfigMock.mockReturnValue({ api_timeout_ms: 30000 });
});

afterEach(() => {
  setOnUnauthorized(null);
  setOnForbidden(null);
  setOnSubscriptionExpired(null);
});

describe("server-driven request deadline", () => {
  const seenConfig = async (configured: unknown): Promise<number> => {
    getRemoteConfigMock.mockReturnValue({ api_timeout_ms: configured });
    let captured!: InternalAxiosRequestConfig;
    apiClient.defaults.adapter = (async (
      config: InternalAxiosRequestConfig
    ) => {
      captured = config;
      return {
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    }) as never;
    await apiClient.get("/jobs");
    return captured.timeout as number;
  };

  it("uses a finite server value inside the clamp range as-is", async () => {
    await expect(seenConfig(45000)).resolves.toBe(45000);
    await expect(seenConfig(5000)).resolves.toBe(5000);
    await expect(seenConfig(120000)).resolves.toBe(120000);
  });

  it("clamps values below 5s and above 120s so ops can never disable the deadline", async () => {
    await expect(seenConfig(1000)).resolves.toBe(5000);
    await expect(seenConfig(0)).resolves.toBe(5000);
    await expect(seenConfig(600000)).resolves.toBe(120000);
  });

  it("falls back to the shipped API_TIMEOUT when the config value is malformed", async () => {
    for (const bad of [undefined, null, NaN, Infinity, "45000"]) {
      await expect(seenConfig(bad)).resolves.toBe(API_TIMEOUT);
    }
  });
});

describe("onForbidden (403 membership check)", () => {
  it("fires for a signed-in 403 so the app can re-read membership", async () => {
    setAuthToken("token");
    const onForbidden = jest.fn();
    setOnForbidden(onForbidden);
    apiClient.defaults.adapter = failAdapter(403, {
      error_code: "FORBIDDEN",
    }) as never;

    await expect(apiClient.get("/jobs")).rejects.toMatchObject({ status: 403 });

    expect(onForbidden).toHaveBeenCalledTimes(1);
  });

  it("never fires for a 403 without an attached token (login flow)", async () => {
    const onForbidden = jest.fn();
    setOnForbidden(onForbidden);
    apiClient.defaults.adapter = failAdapter(403) as never;

    await expect(apiClient.post("/auth/otp/verify")).rejects.toMatchObject({
      status: 403,
    });

    expect(onForbidden).not.toHaveBeenCalled();
  });

  it("does not fire for other authenticated failures (401/404/500)", async () => {
    const onForbidden = jest.fn();
    setOnForbidden(onForbidden);

    for (const status of [401, 404, 500]) {
      // A 401 clears the stored token, so re-arm it before each request to
      // keep every iteration an authenticated request.
      setAuthToken("token");
      apiClient.defaults.adapter = failAdapter(status) as never;
      await expect(apiClient.get("/jobs")).rejects.toBeTruthy();
    }
    expect(onForbidden).not.toHaveBeenCalled();
  });

  it("stops firing after the handler is unregistered", async () => {
    setAuthToken("token");
    const onForbidden = jest.fn();
    setOnForbidden(onForbidden);
    setOnForbidden(null);
    apiClient.defaults.adapter = failAdapter(403) as never;

    await expect(apiClient.get("/jobs")).rejects.toBeTruthy();

    expect(onForbidden).not.toHaveBeenCalled();
  });
});

describe("onSubscriptionExpired (402 SUBSCRIPTION_EXPIRED)", () => {
  it("fires only for a 402 carrying SUBSCRIPTION_EXPIRED", async () => {
    const onExpired = jest.fn();
    setOnSubscriptionExpired(onExpired);
    apiClient.defaults.adapter = failAdapter(402, {
      error_code: "SUBSCRIPTION_EXPIRED",
    }) as never;

    await expect(apiClient.post("/jobs", {})).rejects.toMatchObject({
      status: 402,
      code: "SUBSCRIPTION_EXPIRED",
    });

    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it("ignores a 402 with a different error code", async () => {
    const onExpired = jest.fn();
    setOnSubscriptionExpired(onExpired);
    apiClient.defaults.adapter = failAdapter(402, {
      error_code: "PAYMENT_REQUIRED",
    }) as never;

    await expect(apiClient.post("/jobs", {})).rejects.toMatchObject({
      status: 402,
      code: "PAYMENT_REQUIRED",
    });

    expect(onExpired).not.toHaveBeenCalled();
  });

  it("ignores SUBSCRIPTION_EXPIRED on any other status", async () => {
    const onExpired = jest.fn();
    setOnSubscriptionExpired(onExpired);
    apiClient.defaults.adapter = failAdapter(403, {
      error_code: "SUBSCRIPTION_EXPIRED",
    }) as never;

    await expect(apiClient.get("/jobs")).rejects.toBeTruthy();

    expect(onExpired).not.toHaveBeenCalled();
  });

  it("stops firing after the handler is unregistered", async () => {
    const onExpired = jest.fn();
    setOnSubscriptionExpired(onExpired);
    setOnSubscriptionExpired(null);
    apiClient.defaults.adapter = failAdapter(402, {
      error_code: "SUBSCRIPTION_EXPIRED",
    }) as never;

    await expect(apiClient.get("/jobs")).rejects.toBeTruthy();

    expect(onExpired).not.toHaveBeenCalled();
  });
});

describe("caller-supplied AbortSignal", () => {
  it("aborts a live request through the deadline controller when the caller cancels later", async () => {
    const caller = new AbortController();
    let dispatched: () => void = () => {};
    const adapterStarted = new Promise<void>((resolve) => {
      dispatched = resolve;
    });
    const adapter = jest.fn((config: AxiosRequestConfig) => {
      dispatched();
      return new Promise((_, reject) => {
        config.signal?.addEventListener?.("abort", () => {
          reject(
            Object.assign(new Error("canceled"), {
              code: "ERR_CANCELED",
              config,
            })
          );
        });
      });
    });
    apiClient.defaults.adapter = adapter as never;

    const request = apiClient.get("/jobs", { signal: caller.signal });
    // Wait until the request interceptors and dispatch reach the adapter.
    await adapterStarted;
    expect(adapter).toHaveBeenCalledTimes(1);

    caller.abort();

    await expect(request).rejects.toMatchObject({
      status: 0,
      code: "CANCELLED",
    });
  });
});

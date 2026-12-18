/**
 * useLogOut — explicit logout must tear the session down locally without
 * waiting on the network, while still handing the push token cleanup the
 * bearer captured BEFORE the stored token is cleared.
 *
 * Flow contract (frozen matrix "Explicit logout"):
 *   getAuthToken → clearAuthToken → unregisterPush({notifyBackend:true, bearer})
 *   → clearTelemetryRole → runAllResets → reset()
 * The push call is fire-and-forget: a backend hiccup can never block logout.
 */
import React from "react";
import { act, create } from "react-test-renderer";

const mockReset = jest.fn();
jest.mock("./useAuth", () => ({
  useAuth: () => ({ reset: mockReset }),
}));

jest.mock("../../services", () => ({
  runAllResets: jest.fn(),
}));

jest.mock("../../services/authToken", () => ({
  getAuthToken: jest.fn(),
  clearAuthToken: jest.fn(),
}));

jest.mock("../../services/telemetry", () => ({
  clearTelemetryRole: jest.fn(),
}));

jest.mock("../push/pushToken", () => ({
  unregisterPush: jest.fn(),
}));

import { runAllResets } from "../../services";
import { getAuthToken, clearAuthToken } from "../../services/authToken";
import { clearTelemetryRole } from "../../services/telemetry";
import { unregisterPush } from "../push/pushToken";
import { useLogOut } from "./useLogOut";

const getToken = getAuthToken as jest.Mock;
const clearToken = clearAuthToken as jest.Mock;
const clearTelemetry = clearTelemetryRole as jest.Mock;
const runResets = runAllResets as jest.Mock;
const unregister = unregisterPush as jest.Mock;

let logout!: () => void;

function Probe() {
  logout = useLogOut();
  return null;
}

const mounted: ReturnType<typeof create>[] = [];

function mount() {
  act(() => {
    mounted.push(create(<Probe />));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  getToken.mockReturnValue("bearer-token-1");
  unregister.mockResolvedValue(undefined);
});

afterEach(() => {
  for (const r of mounted.splice(0)) {
    act(() => r.unmount());
  }
});

describe("useLogOut", () => {
  it("passes the bearer captured before clearing the token to push unregister", () => {
    mount();
    act(() => logout());

    expect(getToken).toHaveBeenCalledTimes(1);
    expect(clearToken).toHaveBeenCalledTimes(1);
    expect(unregister).toHaveBeenCalledWith({
      notifyBackend: true,
      bearer: "bearer-token-1",
    });
    expect(getToken.mock.invocationCallOrder[0]).toBeLessThan(
      clearToken.mock.invocationCallOrder[0]
    );
    expect(clearToken.mock.invocationCallOrder[0]).toBeLessThan(
      unregister.mock.invocationCallOrder[0]
    );
  });

  it("clears telemetry, runs every store reset and resets the auth gate", () => {
    mount();
    act(() => logout());

    expect(clearTelemetry).toHaveBeenCalledTimes(1);
    expect(runResets).toHaveBeenCalledTimes(1);
    expect(mockReset).toHaveBeenCalledTimes(1);

    // Telemetry and store resets happen after the token is gone, and the
    // gate flips last (the gate unmounts the screens that read the stores).
    expect(clearToken.mock.invocationCallOrder[0]).toBeLessThan(
      clearTelemetry.mock.invocationCallOrder[0]
    );
    expect(clearTelemetry.mock.invocationCallOrder[0]).toBeLessThan(
      runResets.mock.invocationCallOrder[0]
    );
    expect(runResets.mock.invocationCallOrder[0]).toBeLessThan(
      mockReset.mock.invocationCallOrder[0]
    );
  });

  it("is fire-and-forget: logout returns immediately while push cleanup is still pending", () => {
    let settle!: () => void;
    unregister.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        settle = resolve;
      })
    );
    mount();

    let returned: unknown;
    act(() => {
      returned = logout();
    });

    expect(returned).toBeUndefined();
    expect(clearTelemetry).toHaveBeenCalledTimes(1);
    expect(runResets).toHaveBeenCalledTimes(1);
    expect(mockReset).toHaveBeenCalledTimes(1);

    act(() => settle());
  });

  it("passes a null bearer when there was no stored token", () => {
    getToken.mockReturnValueOnce(null);
    mount();
    act(() => logout());

    expect(unregister).toHaveBeenCalledWith({
      notifyBackend: true,
      bearer: null,
    });
    expect(clearTelemetry).toHaveBeenCalledTimes(1);
    expect(mockReset).toHaveBeenCalledTimes(1);
  });

  it("works repeatedly (two logouts each run the full teardown)", () => {
    mount();
    act(() => logout());
    act(() => logout());

    expect(clearToken).toHaveBeenCalledTimes(2);
    expect(unregister).toHaveBeenCalledTimes(2);
    expect(clearTelemetry).toHaveBeenCalledTimes(2);
    expect(runResets).toHaveBeenCalledTimes(2);
    expect(mockReset).toHaveBeenCalledTimes(2);
  });
});

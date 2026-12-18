/**
 * FirebaseBridge — the signed-in Firebase wiring (Firebase spec CAP-1/3/5).
 * Requirements pinned here:
 *   - the company-access allowlist gates ALL Firebase work (no session /
 *     excluded user = zero listeners, zero token exchange); enabling later
 *     starts the wiring;
 *   - token registration runs on start (iOS registers remote messages first)
 *     and again on FCM rotation, with failures log-only;
 *   - foreground messages route through the shared `refreshStoresForEvent`
 *     seam (no tap/navigation); background taps route through `handlePushTap`
 *     with the LIVE role + tracked flag;
 *   - cold-start initial notifications are handled once (claimLaunchTap) and
 *     never after teardown;
 *   - cleanup unsubscribes every listener; telemetry role is stamped from the
 *     profile and cleared on change/unmount.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";

jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
const { Platform: mockPlatform } = require("react-native") as {
  Platform: { OS: string };
};

let mockSession: {
  role: string;
  tenantId: string | null;
  platformAdmin?: boolean;
  tracked?: boolean;
} | null = { role: "company_admin", tenantId: "t1" };
let mockProfile: { id: string; role: string } | null = {
  id: "u-1",
  role: "company_admin",
};

jest.mock("../auth/useAuth", () => ({
  useAuth: () => ({ session: mockSession }),
}));
jest.mock("../profile/useMyProfile", () => ({
  useMyProfile: () => ({ profile: mockProfile }),
}));
jest.mock("../auth/useRole", () => ({
  hasCompanyAccess: jest.requireActual("../auth/useRole").hasCompanyAccess,
}));
jest.mock("../auth/roles", () => ({
  ...jest.requireActual("../auth/roles"),
  isTrackedMember: jest.fn((session: { tracked?: boolean } | null) =>
    Boolean(session?.tracked)
  ),
}));
jest.mock("../notifications/useRealtimeNotifications", () => ({
  refreshStoresForEvent: jest.fn(),
}));
jest.mock("../../services/telemetry", () => ({
  setTelemetryRole: jest.fn(),
  clearTelemetryRole: jest.fn(),
}));
jest.mock("./pushTap", () => ({
  messageData: jest.fn(() => ({ type: "on_my_way", id: "job-1" })),
  handlePushTap: jest.fn(),
}));
jest.mock("./pendingTapTarget", () => ({
  claimLaunchTap: jest.fn(() => true),
}));
jest.mock("./pushToken", () => ({
  registerFcmToken: jest.fn(async () => undefined),
}));

jest.mock("@react-native-firebase/app", () => ({
  getApp: jest.fn(() => ({ name: "app" })),
}));
jest.mock("@react-native-firebase/messaging", () => ({
  getMessaging: jest.fn(() => ({ messaging: true })),
  getToken: jest.fn(),
  onTokenRefresh: jest.fn(),
  onMessage: jest.fn(),
  onNotificationOpenedApp: jest.fn(),
  getInitialNotification: jest.fn(),
  registerDeviceForRemoteMessages: jest.fn(),
}));

import {
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
} from "@react-native-firebase/messaging";
import { refreshStoresForEvent } from "../notifications/useRealtimeNotifications";
import { clearTelemetryRole, setTelemetryRole } from "../../services/telemetry";
import { claimLaunchTap } from "./pendingTapTarget";
import { handlePushTap, messageData } from "./pushTap";
import { registerFcmToken } from "./pushToken";
import { FirebaseBridge } from "./FirebaseBridge";

const getTokenMock = getToken as jest.Mock;
const refreshMock = refreshStoresForEvent as jest.Mock;
const setTelemetryRoleMock = setTelemetryRole as jest.Mock;
const clearTelemetryRoleMock = clearTelemetryRole as jest.Mock;
const handlePushTapMock = handlePushTap as jest.Mock;
const messageDataMock = messageData as jest.Mock;
const claimLaunchTapMock = claimLaunchTap as jest.Mock;
const registerFcmTokenMock = registerFcmToken as jest.Mock;
const getInitialMock = getInitialNotification as jest.Mock;
const registerRemoteMock = registerDeviceForRemoteMessages as jest.Mock;

let tokenRefreshCb: ((token: string) => void) | null = null;
let messageCb: ((message: unknown) => void) | null = null;
let openedCb: ((message: unknown) => void) | null = null;
const unsubRefresh = jest.fn();
const unsubMessage = jest.fn();
const unsubOpened = jest.fn();

type Renderer = ReactTestRenderer.ReactTestRenderer;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function mount(): Promise<Renderer> {
  let renderer!: Renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(React.createElement(FirebaseBridge));
  });
  await flush();
  return renderer;
}

async function unmount(renderer: Renderer) {
  await act(async () => {
    renderer.unmount();
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = "android";
  mockSession = { role: "company_admin", tenantId: "t1" };
  mockProfile = { id: "u-1", role: "company_admin" };
  tokenRefreshCb = null;
  messageCb = null;
  openedCb = null;

  getTokenMock.mockResolvedValue("fcm-1");
  registerRemoteMock.mockResolvedValue(undefined);
  getInitialMock.mockResolvedValue(null);
  (onTokenRefresh as jest.Mock).mockImplementation(
    (_m: unknown, cb: (token: string) => void) => {
      tokenRefreshCb = cb;
      return unsubRefresh;
    }
  );
  (onMessage as jest.Mock).mockImplementation(
    (_m: unknown, cb: (message: unknown) => void) => {
      messageCb = cb;
      return unsubMessage;
    }
  );
  (onNotificationOpenedApp as jest.Mock).mockImplementation(
    (_m: unknown, cb: (message: unknown) => void) => {
      openedCb = cb;
      return unsubOpened;
    }
  );
  messageDataMock.mockReturnValue({ type: "on_my_way", id: "job-1" });
  claimLaunchTapMock.mockReturnValue(true);
  registerFcmTokenMock.mockResolvedValue(undefined);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("access gating", () => {
  it("does zero Firebase work without a company session", async () => {
    mockSession = null;
    const renderer = await mount();

    expect(getMessaging).not.toHaveBeenCalled();
    expect(onTokenRefresh).not.toHaveBeenCalled();
    expect(onMessage).not.toHaveBeenCalled();
    expect(onNotificationOpenedApp).not.toHaveBeenCalled();
    expect(getToken).not.toHaveBeenCalled();
    expect(getInitialNotification).not.toHaveBeenCalled();
    expect(registerFcmToken).not.toHaveBeenCalled();
    await unmount(renderer);
  });

  it.each([
    [
      "Fenzit staff (platformAdmin)",
      { role: "company_admin", tenantId: "t1", platformAdmin: true },
    ],
    [
      "a session with no company (tenantId null)",
      { role: "company_admin", tenantId: null },
    ],
  ] as const)(
    "does zero Firebase work for an excluded session: %s",
    async (_label, session) => {
      mockSession = session;
      const renderer = await mount();

      expect(getMessaging).not.toHaveBeenCalled();
      expect(onTokenRefresh).not.toHaveBeenCalled();
      expect(onMessage).not.toHaveBeenCalled();
      expect(onNotificationOpenedApp).not.toHaveBeenCalled();
      expect(getToken).not.toHaveBeenCalled();
      expect(getInitialNotification).not.toHaveBeenCalled();
      expect(registerFcmToken).not.toHaveBeenCalled();
      await unmount(renderer);
    }
  );

  it("starts the wiring when a session becomes available on a later render", async () => {
    mockSession = null;
    const renderer = await mount();
    expect(onTokenRefresh).not.toHaveBeenCalled();

    mockSession = { role: "employee", tenantId: "t1" };
    await act(async () => {
      renderer.update(React.createElement(FirebaseBridge));
    });
    await flush();

    expect(onTokenRefresh).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onNotificationOpenedApp).toHaveBeenCalledTimes(1);
    expect(registerFcmToken).toHaveBeenCalledWith("fcm-1");
    await unmount(renderer);
  });
});

describe("token registration", () => {
  it("Android: registers the current FCM token without remote-message setup", async () => {
    const renderer = await mount();

    expect(getMessaging).toHaveBeenCalled();
    expect(registerDeviceForRemoteMessages).not.toHaveBeenCalled();
    expect(getToken).toHaveBeenCalledWith({ messaging: true });
    expect(registerFcmToken).toHaveBeenCalledWith("fcm-1");
    await unmount(renderer);
  });

  it("iOS: registers for remote messages before reading the token", async () => {
    mockPlatform.OS = "ios";
    const renderer = await mount();

    expect(registerDeviceForRemoteMessages).toHaveBeenCalledWith({
      messaging: true,
    });
    expect(getToken).toHaveBeenCalledWith({ messaging: true });
    expect(registerRemoteMock.mock.invocationCallOrder[0]).toBeLessThan(
      getTokenMock.mock.invocationCallOrder[0]
    );
    expect(registerFcmToken).toHaveBeenCalledWith("fcm-1");
    await unmount(renderer);
  });

  it("FCM rotation registers the new token", async () => {
    const renderer = await mount();
    registerFcmTokenMock.mockClear();

    await act(async () => {
      tokenRefreshCb?.("rotated-token");
    });
    expect(registerFcmToken).toHaveBeenCalledWith("rotated-token");
    await unmount(renderer);
  });

  it("token read/register failures are log-only", async () => {
    getTokenMock.mockRejectedValue(new Error("play services missing"));
    const renderer = await mount();

    expect(console.warn).toHaveBeenCalled();
    expect(registerFcmToken).not.toHaveBeenCalled();
    await unmount(renderer);
  });

  it("a remote-messages setup failure on iOS is log-only and skips getToken", async () => {
    mockPlatform.OS = "ios";
    registerRemoteMock.mockRejectedValue(new Error("simulator"));
    const renderer = await mount();

    expect(getToken).not.toHaveBeenCalled();
    expect(registerFcmToken).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
    await unmount(renderer);
  });

  it("does not register a token that resolves after teardown", async () => {
    let resolveToken!: (v: string) => void;
    getTokenMock.mockReturnValue(
      new Promise<string>((res) => {
        resolveToken = res;
      })
    );
    const renderer = await mount();
    await unmount(renderer);

    await act(async () => {
      resolveToken("late-token");
      await Promise.resolve();
    });
    expect(registerFcmToken).not.toHaveBeenCalled();
  });
});

describe("listeners and taps", () => {
  it("foreground onMessage refreshes stores through the shared seam, no tap", async () => {
    const renderer = await mount();

    messageCb?.({ data: { type: "on_my_way", id: "job-1" } });
    expect(messageData).toHaveBeenCalled();
    expect(refreshMock).toHaveBeenCalledWith("on_my_way", "company_admin");
    expect(handlePushTap).not.toHaveBeenCalled();
    await unmount(renderer);
  });

  it("background tap routes through handlePushTap with the live role and tracked flag", async () => {
    mockSession = { role: "viewer", tenantId: "t1", tracked: true };
    const renderer = await mount();

    const opened = { opened: 1 };
    openedCb?.(opened);
    expect(handlePushTap).toHaveBeenLastCalledWith(opened, "viewer", true);

    // Session/role changes re-render and update the refs the listener reads.
    mockSession = { role: "company_admin", tenantId: "t1", tracked: false };
    await act(async () => {
      renderer.update(React.createElement(FirebaseBridge));
    });
    openedCb?.(opened);
    expect(handlePushTap).toHaveBeenLastCalledWith(
      opened,
      "company_admin",
      false
    );
    await unmount(renderer);
  });

  it("cold-start initial notification is handled once through the launch claim", async () => {
    const initial = { initial: true };
    getInitialMock.mockResolvedValue(initial);
    mockSession = { role: "employee", tenantId: "t1" };
    const renderer = await mount();

    expect(claimLaunchTap).toHaveBeenCalledTimes(1);
    expect(handlePushTap).toHaveBeenCalledWith(initial, "employee", false);
    await unmount(renderer);
  });

  it("a spent launch-tap claim drops the initial notification", async () => {
    const initial = { initial: true };
    getInitialMock.mockResolvedValue(initial);
    claimLaunchTapMock.mockReturnValue(false);
    const renderer = await mount();

    expect(claimLaunchTap).toHaveBeenCalledTimes(1);
    expect(handlePushTap).not.toHaveBeenCalled();
    await unmount(renderer);
  });

  it("an already-handled launch (no initial notification) never claims the tap", async () => {
    getInitialMock.mockResolvedValue(null);
    const renderer = await mount();

    expect(claimLaunchTap).not.toHaveBeenCalled();
    expect(handlePushTap).not.toHaveBeenCalled();
    await unmount(renderer);
  });

  it("drops an initial notification that resolves after teardown without consuming the claim", async () => {
    let resolveInitial!: (v: unknown) => void;
    getInitialMock.mockReturnValue(
      new Promise((res) => {
        resolveInitial = res;
      })
    );
    const renderer = await mount();
    await unmount(renderer);

    await act(async () => {
      resolveInitial({ initial: true });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(claimLaunchTap).not.toHaveBeenCalled();
    expect(handlePushTap).not.toHaveBeenCalled();
  });

  it("an initial-notification read failure is log-only", async () => {
    getInitialMock.mockRejectedValue(new Error("bridge unavailable"));
    const renderer = await mount();

    expect(console.warn).toHaveBeenCalled();
    expect(handlePushTap).not.toHaveBeenCalled();
    await unmount(renderer);
  });

  it("unmount unsubscribes all three listeners", async () => {
    const renderer = await mount();
    await unmount(renderer);

    expect(unsubRefresh).toHaveBeenCalledTimes(1);
    expect(unsubMessage).toHaveBeenCalledTimes(1);
    expect(unsubOpened).toHaveBeenCalledTimes(1);
  });
});

describe("telemetry role", () => {
  it("stamps the profile role and clears it on role change and unmount", async () => {
    const renderer = await mount();
    expect(setTelemetryRoleMock).toHaveBeenCalledWith("company_admin");

    mockProfile = { id: "u-1", role: "viewer" };
    await act(async () => {
      renderer.update(React.createElement(FirebaseBridge));
    });
    expect(clearTelemetryRoleMock).toHaveBeenCalledTimes(1);
    expect(setTelemetryRoleMock).toHaveBeenLastCalledWith("viewer");

    await unmount(renderer);
    expect(clearTelemetryRoleMock).toHaveBeenCalledTimes(2);
  });

  it("does not stamp a role while the profile is absent, but still clears on teardown", async () => {
    mockProfile = null;
    const renderer = await mount();
    expect(setTelemetryRoleMock).not.toHaveBeenCalled();

    await unmount(renderer);
    expect(clearTelemetryRoleMock).toHaveBeenCalled();
  });
});

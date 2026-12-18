/**
 * notificationPermission — the push permission seam (Firebase spec CAP-1/3,
 * UX spec "Asking for permission"). Requirements:
 *   - probe answers whether notifications are actually enabled on Android/iOS
 *     (every not-enabled state = denied) and fails closed to denied;
 *   - request on Android < 33 is never_ask (no runtime dialog exists);
 *   - request on Android 33+ opens the OS prompt; granted/denied/
 *     never_ask_again map to granted/denied/never_ask;
 *   - request on iOS never re-prompts a denied install (never_ask), and
 *     otherwise maps the prompt result;
 *   - unexpected failures degrade to denied (log-only, never throw).
 */
import { PermissionsAndroid, Platform } from "react-native";

jest.mock("react-native", () => ({
  Platform: { OS: "android", Version: 33 },
  PermissionsAndroid: {
    PERMISSIONS: {
      POST_NOTIFICATIONS: "android.permission.POST_NOTIFICATIONS",
    },
    RESULTS: {
      GRANTED: "granted",
      DENIED: "denied",
      NEVER_ASK_AGAIN: "never_ask_again",
    },
    request: jest.fn(),
  },
}));

jest.mock("@react-native-firebase/messaging", () => ({
  AuthorizationStatus: {
    NOT_DETERMINED: -1,
    DENIED: 0,
    AUTHORIZED: 1,
    PROVISIONAL: 2,
    EPHEMERAL: 3,
  },
  getMessaging: jest.fn(() => ({})),
  hasPermission: jest.fn(),
  requestPermission: jest.fn(),
}));

import {
  AuthorizationStatus,
  getMessaging,
  hasPermission,
  requestPermission,
} from "@react-native-firebase/messaging";
import {
  notificationPermissionState,
  requestNotificationPermission,
} from "./notificationPermission";

const hasPermissionMock = hasPermission as jest.Mock;
const requestPermissionMock = requestPermission as jest.Mock;
const requestMock = PermissionsAndroid.request as jest.Mock;
const PlatformMock = Platform as unknown as {
  OS: string;
  Version: number | string;
};

beforeEach(() => {
  jest.clearAllMocks();
  PlatformMock.OS = "android";
  PlatformMock.Version = 33;
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("notificationPermissionState (probe)", () => {
  it.each([
    ["AUTHORIZED", AuthorizationStatus.AUTHORIZED],
    ["PROVISIONAL", AuthorizationStatus.PROVISIONAL],
    ["EPHEMERAL", AuthorizationStatus.EPHEMERAL],
  ])("Android %s reads as granted", async (_name, status) => {
    hasPermissionMock.mockResolvedValue(status);
    await expect(notificationPermissionState()).resolves.toBe("granted");
    expect(getMessaging).toHaveBeenCalled();
  });

  it.each([
    ["DENIED", AuthorizationStatus.DENIED],
    ["NOT_DETERMINED", AuthorizationStatus.NOT_DETERMINED],
    ["unknown future status", 99],
  ])("Android %s reads as denied", async (_name, status) => {
    hasPermissionMock.mockResolvedValue(status);
    await expect(notificationPermissionState()).resolves.toBe("denied");
  });

  it.each([
    ["AUTHORIZED", AuthorizationStatus.AUTHORIZED],
    ["PROVISIONAL", AuthorizationStatus.PROVISIONAL],
  ])("iOS %s reads as granted", async (_name, status) => {
    PlatformMock.OS = "ios";
    hasPermissionMock.mockResolvedValue(status);
    await expect(notificationPermissionState()).resolves.toBe("granted");
  });

  it("iOS DENIED reads as denied", async () => {
    PlatformMock.OS = "ios";
    hasPermissionMock.mockResolvedValue(AuthorizationStatus.DENIED);
    await expect(notificationPermissionState()).resolves.toBe("denied");
  });

  it("other platforms read as granted without probing", async () => {
    PlatformMock.OS = "web";
    await expect(notificationPermissionState()).resolves.toBe("granted");
    expect(hasPermissionMock).not.toHaveBeenCalled();
  });

  it("fails closed to denied when the probe throws", async () => {
    hasPermissionMock.mockRejectedValue(new Error("native module missing"));
    await expect(notificationPermissionState()).resolves.toBe("denied");
    expect(console.warn).toHaveBeenCalled();
  });
});

describe("requestNotificationPermission", () => {
  it("Android below API 33 has no runtime prompt → never_ask (no request call)", async () => {
    PlatformMock.Version = 32;
    await expect(requestNotificationPermission()).resolves.toBe("never_ask");
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("Android numeric string version is handled as a number", async () => {
    PlatformMock.Version = "32";
    await expect(requestNotificationPermission()).resolves.toBe("never_ask");
    expect(requestMock).not.toHaveBeenCalled();
  });

  it("Android 33+ asks for POST_NOTIFICATIONS with the OS dialog copy", async () => {
    requestMock.mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    await expect(requestNotificationPermission()).resolves.toBe("granted");
    expect(requestMock).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      expect.objectContaining({
        title: "Notifications",
        buttonPositive: "Allow",
        buttonNegative: "Cancel",
      })
    );
  });

  it("Android plain denial maps to denied, never-ask-again maps to never_ask", async () => {
    requestMock.mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
    await expect(requestNotificationPermission()).resolves.toBe("denied");

    requestMock.mockResolvedValue(PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN);
    await expect(requestNotificationPermission()).resolves.toBe("never_ask");
  });

  it("Android request failure degrades to denied (log-only)", async () => {
    requestMock.mockRejectedValue(new Error("activity gone"));
    await expect(requestNotificationPermission()).resolves.toBe("denied");
    expect(console.warn).toHaveBeenCalled();
  });

  it("iOS already DENIED → never_ask without firing the prompt again", async () => {
    PlatformMock.OS = "ios";
    hasPermissionMock.mockResolvedValue(AuthorizationStatus.DENIED);
    await expect(requestNotificationPermission()).resolves.toBe("never_ask");
    expect(requestPermissionMock).not.toHaveBeenCalled();
  });

  it.each([
    ["AUTHORIZED", AuthorizationStatus.AUTHORIZED, "granted"],
    ["PROVISIONAL", AuthorizationStatus.PROVISIONAL, "granted"],
    ["DENIED", AuthorizationStatus.DENIED, "denied"],
  ] as const)("iOS prompt result %s → %s", async (_name, status, expected) => {
    PlatformMock.OS = "ios";
    hasPermissionMock.mockResolvedValue(AuthorizationStatus.NOT_DETERMINED);
    requestPermissionMock.mockResolvedValue(status);
    await expect(requestNotificationPermission()).resolves.toBe(expected);
    expect(requestPermissionMock).toHaveBeenCalledTimes(1);
  });

  it("iOS permission failure degrades to denied (log-only)", async () => {
    PlatformMock.OS = "ios";
    hasPermissionMock.mockRejectedValue(new Error("boom"));
    await expect(requestNotificationPermission()).resolves.toBe("denied");
    expect(console.warn).toHaveBeenCalled();
  });

  it("other platforms report granted without prompting", async () => {
    PlatformMock.OS = "web";
    await expect(requestNotificationPermission()).resolves.toBe("granted");
    expect(requestMock).not.toHaveBeenCalled();
    expect(requestPermissionMock).not.toHaveBeenCalled();
  });
});

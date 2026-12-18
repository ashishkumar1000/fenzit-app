/**
 * pushToken — the FCM token lifecycle (Firebase spec CAP-1). Requirements:
 *   - register upserts the token with the current platform + app version and
 *     remembers it for logout, but only on success (failures log-only);
 *   - unregister always discards a held tap target, forgets the stored token
 *     and deletes the local FCM token (log-only on local failure);
 *   - a backend DELETE only runs for explicit logout (`notifyBackend`) with a
 *     stored token AND a captured/available bearer; an explicit null bearer
 *     is honoured (no fallback read); a failed DELETE is log-only and never
 *     throws.
 */
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
const { Platform: mockPlatform } = require("react-native") as {
  Platform: { OS: string };
};

jest.mock("../../services/storage", () => ({
  storage: {
    getString: jest.fn(),
    set: jest.fn(),
    remove: jest.fn(),
  },
}));
jest.mock("../../services/authToken", () => ({ getAuthToken: jest.fn() }));
jest.mock("../../services/clientMetadata", () => ({
  installedAppVersion: jest.fn(() => "1.2.3"),
}));
jest.mock("../../services/resources/deviceTokens", () => ({
  deviceTokenService: { register: jest.fn(), unregister: jest.fn() },
}));
jest.mock("./pendingTapTarget", () => ({ discardPendingPushTap: jest.fn() }));
jest.mock("@react-native-firebase/app", () => ({
  getApp: jest.fn(() => ({ name: "app" })),
}));
jest.mock("@react-native-firebase/messaging", () => ({
  deleteToken: jest.fn(),
  getMessaging: jest.fn(() => ({ messaging: true })),
}));

import { deleteToken, getMessaging } from "@react-native-firebase/messaging";
import { getApp } from "@react-native-firebase/app";
import { getAuthToken } from "../../services/authToken";
import { deviceTokenService } from "../../services/resources/deviceTokens";
import { storage } from "../../services/storage";
import { discardPendingPushTap } from "./pendingTapTarget";
import { registerFcmToken, unregisterPush } from "./pushToken";

const TOKEN_KEY = "fenzit.push.fcmToken";
const getString = storage.getString as jest.Mock;
const set = storage.set as jest.Mock;
const remove = storage.remove as jest.Mock;
const getAuthTokenMock = getAuthToken as jest.Mock;
const registerMock = deviceTokenService.register as jest.Mock;
const unregisterMock = deviceTokenService.unregister as jest.Mock;
const deleteTokenMock = deleteToken as jest.Mock;
const discardMock = discardPendingPushTap as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = "android";
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  registerMock.mockResolvedValue(undefined);
  unregisterMock.mockResolvedValue(undefined);
  deleteTokenMock.mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("registerFcmToken", () => {
  it("upserts the token with platform + app version and remembers it", async () => {
    await registerFcmToken("fcm-1");
    expect(registerMock).toHaveBeenCalledWith({
      token: "fcm-1",
      platform: "android",
      appVersion: "1.2.3",
    });
    expect(set).toHaveBeenCalledWith(TOKEN_KEY, "fcm-1");
  });

  it("reports ios as the ios platform", async () => {
    mockPlatform.OS = "ios";
    await registerFcmToken("fcm-ios");
    expect(registerMock).toHaveBeenCalledWith(
      expect.objectContaining({ platform: "ios" })
    );
  });

  it("non-ios platforms map to android", async () => {
    mockPlatform.OS = "web";
    await registerFcmToken("fcm-web");
    expect(registerMock).toHaveBeenCalledWith(
      expect.objectContaining({ platform: "android" })
    );
  });

  it("backend failure is log-only and never remembers an unregistered token", async () => {
    registerMock.mockRejectedValue(new Error("500"));
    await expect(registerFcmToken("fcm-1")).resolves.toBeUndefined();
    expect(set).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });
});

describe("unregisterPush", () => {
  it("local-only unregister discards the pending tap, forgets the token, deletes FCM token and skips the backend", async () => {
    getString.mockReturnValue("fcm-1");
    await unregisterPush({ notifyBackend: false });

    expect(discardMock).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(TOKEN_KEY);
    expect(getMessaging).toHaveBeenCalledWith(getApp());
    expect(deleteTokenMock).toHaveBeenCalled();
    expect(unregisterMock).not.toHaveBeenCalled();
    expect(getAuthTokenMock).not.toHaveBeenCalled();
  });

  it("explicit logout DELETEs the stored token with the captured bearer", async () => {
    getString.mockReturnValue("fcm-1");
    await unregisterPush({ notifyBackend: true, bearer: "captured-bearer" });

    expect(unregisterMock).toHaveBeenCalledWith("fcm-1", "captured-bearer");
    expect(getAuthTokenMock).not.toHaveBeenCalled();
  });

  it("falls back to the stored auth token when no bearer is passed", async () => {
    getString.mockReturnValue("fcm-1");
    getAuthTokenMock.mockReturnValue("stored-bearer");
    await unregisterPush({ notifyBackend: true });
    expect(unregisterMock).toHaveBeenCalledWith("fcm-1", "stored-bearer");
  });

  it("an explicit null bearer is honoured and never falls back to storage", async () => {
    getString.mockReturnValue("fcm-1");
    getAuthTokenMock.mockReturnValue("stored-bearer");
    await unregisterPush({ notifyBackend: true, bearer: null });

    expect(unregisterMock).not.toHaveBeenCalled();
    expect(getAuthTokenMock).not.toHaveBeenCalled();
  });

  it("skips the backend DELETE when no token was stored (or it is empty)", async () => {
    getString.mockReturnValue("");
    await unregisterPush({ notifyBackend: true, bearer: "b" });
    expect(unregisterMock).not.toHaveBeenCalled();

    getString.mockReturnValue(undefined);
    getAuthTokenMock.mockReturnValue("b");
    await unregisterPush({ notifyBackend: true });
    expect(unregisterMock).not.toHaveBeenCalled();
  });

  it("skips the backend DELETE when no bearer is available at all", async () => {
    getString.mockReturnValue("fcm-1");
    getAuthTokenMock.mockReturnValue(null);
    await unregisterPush({ notifyBackend: true });
    expect(unregisterMock).not.toHaveBeenCalled();
  });

  it("a failed local deleteToken is log-only and the backend DELETE still runs", async () => {
    getString.mockReturnValue("fcm-1");
    deleteTokenMock.mockRejectedValue(new Error("fcm down"));
    await expect(
      unregisterPush({ notifyBackend: true, bearer: "b" })
    ).resolves.toBeUndefined();
    expect(unregisterMock).toHaveBeenCalledWith("fcm-1", "b");
    expect(console.warn).toHaveBeenCalled();
  });

  it("a failed backend DELETE is log-only and never throws", async () => {
    getString.mockReturnValue("fcm-1");
    unregisterMock.mockRejectedValue(new Error("offline"));
    await expect(
      unregisterPush({ notifyBackend: true, bearer: "b" })
    ).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });
});

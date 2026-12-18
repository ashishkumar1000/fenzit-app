/**
 * deviceTokenService — FCM token registration/unregistration.
 * `unregister` must send the caller-captured bearer explicitly (the stored
 * token may already be cleared during logout) and percent-encode the token in
 * the path; failures propagate (callers log-only).
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    post: jest.fn(),
    delete: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { deviceTokenService } from "./deviceTokens";

const post = apiClient.post as jest.Mock;
const remove = apiClient.delete as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("deviceTokenService.register", () => {
  it("POSTs /device-tokens with token/platform/appVersion and resolves void", async () => {
    post.mockResolvedValueOnce({ data: undefined });
    const body = {
      token: "fcm-token-1",
      platform: "android" as const,
      appVersion: "1.4.2",
    };

    await expect(deviceTokenService.register(body)).resolves.toBeUndefined();
    expect(post).toHaveBeenCalledWith("/device-tokens", body);
  });

  it("propagates a failure unchanged", async () => {
    const err = { status: 422, code: "VALIDATION_ERROR", message: "bad token" };
    post.mockRejectedValueOnce(err);

    await expect(
      deviceTokenService.register({
        token: "",
        platform: "ios",
        appVersion: "1.0.0",
      })
    ).rejects.toBe(err);
  });
});

describe("deviceTokenService.unregister", () => {
  it("DELETEs the encoded token route with the explicit bearer header", async () => {
    remove.mockResolvedValueOnce({ data: undefined });

    await expect(
      deviceTokenService.unregister("fcm/token?x=1", "session-jwt")
    ).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("/device-tokens/fcm%2Ftoken%3Fx%3D1", {
      headers: { Authorization: "Bearer session-jwt" },
    });
  });

  it("propagates a failure unchanged", async () => {
    const err = { status: 401, code: "UNAUTHORIZED", message: "expired" };
    remove.mockRejectedValueOnce(err);

    await expect(deviceTokenService.unregister("tok", "old-jwt")).rejects.toBe(
      err
    );
  });
});

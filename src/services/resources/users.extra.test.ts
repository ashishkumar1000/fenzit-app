/**
 * usersApi — the remaining profile endpoints: the cheap access read
 * (`/users/me/access`, called on every foreground), avatar upload ticket
 * request and confirmation. Pins the exact method/path/body and that failures
 * propagate unchanged.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { usersApi } from "./users";

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;
const put = apiClient.put as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("usersApi.getAccess", () => {
  it("GETs /users/me/access with the abort signal and returns the access payload", async () => {
    const access = {
      role: "employee",
      tenant: { id: "t1" },
      platformAdmin: false,
      isOwner: false,
    };
    const controller = new AbortController();
    get.mockResolvedValueOnce({ data: access });

    await expect(usersApi.getAccess(controller.signal)).resolves.toBe(access);
    expect(get).toHaveBeenCalledWith("/users/me/access", {
      signal: controller.signal,
    });
  });

  it("works without a signal and propagates a failure unchanged", async () => {
    const err = { status: 500, code: "SERVER_ERROR", message: "boom" };
    get.mockRejectedValueOnce(err);

    await expect(usersApi.getAccess()).rejects.toBe(err);
    expect(get).toHaveBeenCalledWith("/users/me/access", { signal: undefined });
  });
});

describe("usersApi.requestAvatarUpload", () => {
  it("POSTs /users/me/avatar/upload-url with the claimed mime/size and returns the ticket", async () => {
    const ticket = {
      uploadUrl: "https://r2.example/put?sig=1",
      key: "avatars/u1.jpg",
      expiresAt: "2026-10-01T10:05:00Z",
      maxBytes: 2_000_000,
    };
    post.mockResolvedValueOnce({ data: ticket });

    await expect(
      usersApi.requestAvatarUpload({ mimeType: "image/jpeg", sizeBytes: 1234 })
    ).resolves.toBe(ticket);
    expect(post).toHaveBeenCalledWith("/users/me/avatar/upload-url", {
      mimeType: "image/jpeg",
      sizeBytes: 1234,
    });
  });

  it("propagates a 422 rejected-file failure unchanged", async () => {
    const err = { status: 422, code: "FILE_TOO_LARGE", message: "Too big" };
    post.mockRejectedValueOnce(err);

    await expect(
      usersApi.requestAvatarUpload({ mimeType: "image/png", sizeBytes: 9e9 })
    ).rejects.toBe(err);
  });
});

describe("usersApi.confirmAvatar", () => {
  it("PUTs /users/me/avatar with the uploaded key and returns the fresh profile", async () => {
    const profile = { id: "u1", name: "Priya" };
    put.mockResolvedValueOnce({ data: profile });

    await expect(
      usersApi.confirmAvatar({ key: "avatars/u1.jpg" })
    ).resolves.toBe(profile);
    expect(put).toHaveBeenCalledWith("/users/me/avatar", {
      key: "avatars/u1.jpg",
    });
  });

  it("propagates a 410 expired-upload failure unchanged", async () => {
    const err = { status: 410, code: "UPLOAD_EXPIRED", message: "Expired" };
    put.mockRejectedValueOnce(err);

    await expect(
      usersApi.confirmAvatar({ key: "avatars/u1.jpg" })
    ).rejects.toBe(err);
  });
});

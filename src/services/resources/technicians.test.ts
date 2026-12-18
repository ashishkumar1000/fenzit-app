/**
 * technicianService — the invite actions built on top of ApiService.
 * `invite` maps the snake_case wire response to the camelCase app shape and
 * defaults a missing `sms_status` to null; `resendInviteSms` encodes the
 * membership id and returns the new status (null when absent). Failures reject
 * as ApiError unchanged so callers branch on `code`.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { technicianService } from "./technicians";

const post = apiClient.post as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("technicianService.invite", () => {
  it("POSTs /auth/invite with the invite input and maps invite_id + sms_status", async () => {
    post.mockResolvedValueOnce({
      data: { invite_id: "inv-1", sms_status: "sent" },
    });
    const input = {
      name: "Ravi",
      countryCode: "+91",
      phoneNumber: "9876543210",
      skills: ["plumber"],
    };

    await expect(technicianService.invite(input as never)).resolves.toEqual({
      inviteId: "inv-1",
      smsStatus: "sent",
    });
    expect(post).toHaveBeenCalledWith("/auth/invite", input);
  });

  it("defaults a missing or null sms_status to null (the invite still saved)", async () => {
    post.mockResolvedValueOnce({ data: { invite_id: "inv-2" } });
    await expect(technicianService.invite({} as never)).resolves.toEqual({
      inviteId: "inv-2",
      smsStatus: null,
    });

    post.mockResolvedValueOnce({
      data: { invite_id: "inv-3", sms_status: null },
    });
    await expect(technicianService.invite({} as never)).resolves.toEqual({
      inviteId: "inv-3",
      smsStatus: null,
    });
  });

  it("propagates a 409 duplicate failure unchanged", async () => {
    const err = { status: 409, code: "DUPLICATE_PHONE", message: "Exists" };
    post.mockRejectedValueOnce(err);

    await expect(technicianService.invite({} as never)).rejects.toBe(err);
  });
});

describe("technicianService.resendInviteSms", () => {
  it("POSTs the encoded membership id route and returns the new sms_status", async () => {
    post.mockResolvedValueOnce({ data: { sms_status: "failed" } });

    await expect(technicianService.resendInviteSms("member/1?x")).resolves.toBe(
      "failed"
    );
    expect(post).toHaveBeenCalledWith("/auth/invite/member%2F1%3Fx/resend-sms");
  });

  it("returns null when the server omits or nulls sms_status", async () => {
    post.mockResolvedValueOnce({ data: {} });
    await expect(technicianService.resendInviteSms("m1")).resolves.toBeNull();

    post.mockResolvedValueOnce({ data: { sms_status: null } });
    await expect(technicianService.resendInviteSms("m1")).resolves.toBeNull();
  });

  it("propagates a 403 failure unchanged", async () => {
    const err = { status: 403, code: "FORBIDDEN", message: "Admin only" };
    post.mockRejectedValueOnce(err);

    await expect(technicianService.resendInviteSms("m1")).rejects.toBe(err);
  });
});

/**
 * authApi — OTP send/verify and company setup wire contract. No auth is
 * required for OTP calls; setupCompany returns the replacement tenant token
 * that callers must persist. Every failure rejects unchanged.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: { post: jest.fn() },
}));

import { apiClient } from "../api/apiClient";
import { authApi } from "./authApi";

const post = apiClient.post as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("authApi.sendOtp", () => {
  it("POSTs /auth/otp/send with the dial code and phone number", async () => {
    const response = {
      otp_session_id: "sess-1",
      expires_at: "2026-10-01T10:05:00Z",
    };
    post.mockResolvedValueOnce({ data: response });

    await expect(
      authApi.sendOtp({ countryCode: "+91", phoneNumber: "9876543210" })
    ).resolves.toBe(response);
    expect(post).toHaveBeenCalledWith("/auth/otp/send", {
      countryCode: "+91",
      phoneNumber: "9876543210",
    });
  });

  it("propagates a validation failure unchanged", async () => {
    const err = { status: 422, code: "VALIDATION_ERROR", message: "bad phone" };
    post.mockRejectedValueOnce(err);

    await expect(
      authApi.sendOtp({ countryCode: "+91", phoneNumber: "1" })
    ).rejects.toBe(err);
  });
});

describe("authApi.verifyOtp", () => {
  it("POSTs /auth/otp/verify with the session id and code", async () => {
    const response = {
      token: "jwt",
      user: {
        userId: "u1",
        tenantId: "t1",
        role: "company_admin",
        name: "Priya",
        platformAdmin: false,
        formerMember: false,
      },
    };
    post.mockResolvedValueOnce({ data: response });

    await expect(
      authApi.verifyOtp({ otpSessionId: "sess-1", otpCode: "123456" })
    ).resolves.toBe(response);
    expect(post).toHaveBeenCalledWith("/auth/otp/verify", {
      otpSessionId: "sess-1",
      otpCode: "123456",
    });
  });

  it("propagates an invalid-code failure unchanged", async () => {
    const err = { status: 401, code: "INVALID_OTP", message: "Wrong code" };
    post.mockRejectedValueOnce(err);

    await expect(
      authApi.verifyOtp({ otpSessionId: "sess-1", otpCode: "000000" })
    ).rejects.toBe(err);
  });
});

describe("authApi.setupCompany", () => {
  it("POSTs /auth/company with the setup payload and returns the new tenant token", async () => {
    const response = {
      token: "new-tenant-jwt",
      tenant: {
        id: "t1",
        createdBy: "u1",
        companyName: "Fenzit Services",
        gstin: null,
        address: null,
        stateCode: "TN",
        upiVpa: null,
        createdAt: "2026-10-01T10:00:00Z",
        updatedAt: "2026-10-01T10:00:00Z",
      },
    };
    post.mockResolvedValueOnce({ data: response });
    const input = {
      name: "Priya",
      companyName: "Fenzit Services",
      stateCode: "TN",
      gstin: "33ABCDE1234F1Z5",
    };

    await expect(authApi.setupCompany(input)).resolves.toBe(response);
    expect(post).toHaveBeenCalledWith("/auth/company", input);
  });

  it("propagates a 409 invited-elsewhere failure unchanged", async () => {
    const err = {
      status: 409,
      code: "ALREADY_INVITED",
      message: "Join your company first",
    };
    post.mockRejectedValueOnce(err);

    await expect(
      authApi.setupCompany({
        name: "Priya",
        companyName: "X",
        stateCode: "TN",
      })
    ).rejects.toBe(err);
  });
});

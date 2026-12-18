/**
 * accountDeletionApi — files the signed-in person's deletion request.
 * The JWT is the identity proof: no OTP/body is sent, and the response message
 * passes through; failures propagate unchanged.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: { post: jest.fn() },
}));

import { apiClient } from "../api/apiClient";
import { accountDeletionApi } from "./accountDeletion";

const post = apiClient.post as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("accountDeletionApi.requestAccountDeletion", () => {
  it("POSTs /account-deletion/requests/me with no body and returns the confirmation", async () => {
    const response = { message: "Your request has been submitted for review." };
    post.mockResolvedValueOnce({ data: response });

    await expect(accountDeletionApi.requestAccountDeletion()).resolves.toBe(
      response
    );
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/account-deletion/requests/me");
  });

  it("propagates a failure unchanged", async () => {
    const err = { status: 403, code: "FORBIDDEN", message: "Not allowed" };
    post.mockRejectedValueOnce(err);

    await expect(accountDeletionApi.requestAccountDeletion()).rejects.toBe(err);
  });
});

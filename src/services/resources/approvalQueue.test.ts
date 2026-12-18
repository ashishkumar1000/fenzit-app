/**
 * approvalQueueService — the owner's oldest-first pending queue read.
 * Default query sends empty params; every filter is forwarded verbatim; a
 * failure propagates unchanged.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: { get: jest.fn() },
}));

import { apiClient } from "../api/apiClient";
import { approvalQueueService } from "./approvalQueue";

const get = apiClient.get as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("approvalQueueService.list", () => {
  it("GETs /approval-queue with empty params by default", async () => {
    const page = { data: [], nextCursor: null, hasMore: false };
    get.mockResolvedValueOnce({ data: page });

    await expect(approvalQueueService.list()).resolves.toBe(page);
    expect(get).toHaveBeenCalledWith("/approval-queue", { params: {} });
  });

  it("passes every documented filter and cursor through", async () => {
    const page = { data: [], nextCursor: null, hasMore: false };
    const query = {
      employeeId: "e1",
      olderThanHours: 24,
      cursor: "cur-2",
      limit: 25,
    };
    get.mockResolvedValueOnce({ data: page });

    await approvalQueueService.list(query);

    expect(get).toHaveBeenCalledWith("/approval-queue", { params: query });
  });

  it("propagates a 422 bad-filter failure unchanged", async () => {
    const err = {
      status: 422,
      code: "VALIDATION_ERROR",
      message: "bad filter",
    };
    get.mockRejectedValueOnce(err);

    await expect(
      approvalQueueService.list({ olderThanHours: -1 })
    ).rejects.toBe(err);
  });
});

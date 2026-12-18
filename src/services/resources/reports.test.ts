/**
 * reportService — queue/list/status/retry wire contract (Epic 12).
 * Create and retry carry the caller-minted idempotency key; list omits params
 * when no cursor is supplied; every failure rejects unchanged so the screen
 * can branch on the ApiError code.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { reportService } from "./reports";

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;

beforeEach(() => {
  jest.resetAllMocks();
});

describe("reportService.createReport", () => {
  it("POSTs /reports with the body and X-Idempotency-Key, returning the queued row", async () => {
    const queued = {
      id: "r1",
      status: "queued",
      createdAt: "2026-10-01T10:00:00Z",
    };
    post.mockResolvedValueOnce({ data: queued });
    const body = {
      reportType: "attendance_report",
      startDate: "2026-10-01",
      endDate: "2026-10-31",
      officeIds: ["o1"],
    };

    await expect(reportService.createReport(body, "idem-create")).resolves.toBe(
      queued
    );
    expect(post).toHaveBeenCalledWith("/reports", body, {
      headers: { "X-Idempotency-Key": "idem-create" },
    });
  });

  it("propagates documented failures (e.g. 429 REPORT_IN_FLIGHT_LIMIT) unchanged", async () => {
    const err = {
      status: 429,
      code: "REPORT_IN_FLIGHT_LIMIT",
      message: "Too many pending reports",
      details: null,
    };
    post.mockRejectedValueOnce(err);

    await expect(
      reportService.createReport(
        {
          startDate: "2026-10-01",
          endDate: "2026-10-31",
        },
        "idem-fail"
      )
    ).rejects.toBe(err);
  });
});

describe("reportService.listReports", () => {
  it("GETs /reports without params for the first page", async () => {
    const page = { data: [], nextCursor: null, hasMore: false };
    get.mockResolvedValueOnce({ data: page });

    await expect(reportService.listReports()).resolves.toBe(page);
    expect(get).toHaveBeenCalledWith("/reports", { params: undefined });
  });

  it("passes the cursor through", async () => {
    get.mockResolvedValueOnce({
      data: { data: [], nextCursor: null, hasMore: false },
    });

    await reportService.listReports("cursor-7");

    expect(get).toHaveBeenCalledWith("/reports", {
      params: { cursor: "cursor-7" },
    });
  });
});

describe("reportService.getReportStatus", () => {
  it("GETs /reports/:id and returns the live status row", async () => {
    const status = {
      id: "r1",
      reportType: "technician_job_activity",
      status: "ready",
      file: {
        url: "https://r2.example/presigned?token=1",
        sizeBytes: 100,
        filename: "report.pdf",
      },
    };
    get.mockResolvedValueOnce({ data: status });

    await expect(reportService.getReportStatus("r1")).resolves.toBe(status);
    expect(get).toHaveBeenCalledWith("/reports/r1");
  });

  it("passes a failed row through as a normal 200 payload", async () => {
    const failed = {
      id: "r2",
      status: "failed",
      error: { code: "REPORT_PRESIGN_FAILED" },
    };
    get.mockResolvedValueOnce({ data: failed });

    await expect(reportService.getReportStatus("r2")).resolves.toBe(failed);
  });
});

describe("reportService.retryReport", () => {
  it("POSTs /reports/:id/retry with no body and a fresh idempotency key", async () => {
    const queued = {
      id: "r1",
      status: "queued",
      createdAt: "2026-10-01T10:05:00Z",
    };
    post.mockResolvedValueOnce({ data: queued });

    await expect(reportService.retryReport("r1", "idem-retry")).resolves.toBe(
      queued
    );
    expect(post).toHaveBeenCalledWith("/reports/r1/retry", undefined, {
      headers: { "X-Idempotency-Key": "idem-retry" },
    });
  });

  it("propagates a 409 REPORT_NOT_RETRYABLE unchanged", async () => {
    const err = {
      status: 409,
      code: "REPORT_NOT_RETRYABLE",
      message: "Only failed reports can retry",
      details: null,
    };
    post.mockRejectedValueOnce(err);

    await expect(reportService.retryReport("r1", "idem")).rejects.toBe(err);
  });
});

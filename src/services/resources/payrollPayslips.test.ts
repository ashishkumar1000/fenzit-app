/**
 * Tests for the employee payslip service's defensive unwrap (ESI-4). The
 * `/me` reads are pass-throughs except for the ESI shares: a backend older
 * than ESI-4 omits `esiEmployee`/`esiEmployer`, and the service pins the
 * pair to 0 so the feature layer never meets `undefined`. A current
 * backend's figures pass through untouched — the app shows the BE numbers
 * and never recomputes them.
 *
 * The helper is private — every case drives it through the service
 * functions with a mocked apiClient, the same convention as
 * `attendanceMe.test.ts`.
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { payslipsService } from "./payrollPayslips";
import type { PayslipView } from "./payrollPayslips";

const get = apiClient.get as jest.Mock;

/** Only the fields these cases read; the wire shape is wider. */
function wireRow(fields: Record<string, unknown>): PayslipView {
  return {
    id: "ps-1",
    month: "2026-10",
    deductionLines: [],
    ...fields,
  } as unknown as PayslipView;
}

beforeEach(() => {
  jest.resetAllMocks();
});

describe("getMyPayslip", () => {
  it("reads the month-keyed URL and keeps a current backend's ESI shares", async () => {
    get.mockResolvedValue({
      data: wireRow({ esiEmployee: 150, esiEmployer: 650 }),
    });
    const row = await payslipsService.getMyPayslip("2026-10");
    expect(get).toHaveBeenCalledWith("/payroll/payslips/me/2026-10");
    expect(row.esiEmployee).toBe(150);
    expect(row.esiEmployer).toBe(650);
  });

  it("pins the shares to 0 for a backend that omits them (older BE)", async () => {
    get.mockResolvedValue({ data: wireRow({}) });
    const row = await payslipsService.getMyPayslip("2026-10");
    expect(row.esiEmployee).toBe(0);
    expect(row.esiEmployer).toBe(0);
  });

  it("pins a null pair too (never lets null reach an arithmetic read)", async () => {
    get.mockResolvedValue({
      data: wireRow({ esiEmployee: null, esiEmployer: null }),
    });
    const row = await payslipsService.getMyPayslip("2026-10");
    expect(row.esiEmployee).toBe(0);
    expect(row.esiEmployer).toBe(0);
  });
});

describe("listMyPayslips", () => {
  it("pins the ESI shares row by row, leaving current figures alone", async () => {
    get.mockResolvedValue({
      data: [
        wireRow({ esiEmployee: 150, esiEmployer: 650 }),
        wireRow({ id: "ps-0", month: "2026-09" }),
      ],
    });
    const rows = await payslipsService.listMyPayslips();
    expect(get).toHaveBeenCalledWith("/payroll/payslips/me");
    expect(rows.map((r) => [r.esiEmployee, r.esiEmployer])).toEqual([
      [150, 650],
      [0, 0],
    ]);
  });

  it("an empty history stays empty", async () => {
    get.mockResolvedValue({ data: [] });
    await expect(payslipsService.listMyPayslips()).resolves.toEqual([]);
  });
});

describe("requestMyPayslipPdf", () => {
  const post = apiClient.post as jest.Mock;

  it("POSTs /payroll/payslips/me/:month/pdf with no body and the caller idempotency key", async () => {
    const queued = {
      id: "req-1",
      status: "queued",
      createdAt: "2026-10-01T10:00:00Z",
    };
    post.mockResolvedValueOnce({ data: queued });

    await expect(
      payslipsService.requestMyPayslipPdf("2026-10", "idem-pdf")
    ).resolves.toBe(queued);
    expect(post).toHaveBeenCalledWith(
      "/payroll/payslips/me/2026-10/pdf",
      undefined,
      { headers: { "X-Idempotency-Key": "idem-pdf" } }
    );
  });

  it("percent-encodes the month path segment", async () => {
    post.mockResolvedValueOnce({
      data: { id: "req-2", status: "queued", createdAt: "x" },
    });

    await payslipsService.requestMyPayslipPdf("2026-10/extra", "idem-2");

    expect(post).toHaveBeenCalledWith(
      "/payroll/payslips/me/2026-10%2Fextra/pdf",
      undefined,
      { headers: { "X-Idempotency-Key": "idem-2" } }
    );
  });

  it("propagates a 429 REPORT_IN_FLIGHT_LIMIT failure unchanged", async () => {
    const err = {
      status: 429,
      code: "REPORT_IN_FLIGHT_LIMIT",
      message: "wait",
    };
    post.mockRejectedValueOnce(err);

    await expect(
      payslipsService.requestMyPayslipPdf("2026-10", "idem-3")
    ).rejects.toBe(err);
  });
});

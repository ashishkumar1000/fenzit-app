/**
 * usePayslipDetail race/unmount edges: empty server message falls back to
 * the FE copy, and every async continuation stays silent once the hook
 * unmounts (mount GET, open-flow GET, POST then/catch, poll tick) so a
 * signed-out screen never receives stale updates.
 */
jest.mock("../../services", () => ({
  payslipsService: {
    listMyPayslips: jest.fn(),
    getMyPayslip: jest.fn(),
    requestMyPayslipPdf: jest.fn(),
  },
}));
jest.mock("../../utils/linking", () => ({
  openUrl: jest.fn(),
  openMaps: jest.fn(),
  openDialer: jest.fn(),
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { payslipsService } from "../../services";
import { openUrl } from "../../utils/linking";
import type { PayslipView } from "../../services";
import { usePayslipDetail } from "./usePayslipDetail";

const getMyPayslip = payslipsService.getMyPayslip as jest.Mock;
const requestMyPayslipPdf = payslipsService.requestMyPayslipPdf as jest.Mock;
const openUrlMock = openUrl as jest.Mock;

function makePayslip(status: PayslipView["pdf"]["status"]): PayslipView {
  return {
    id: "ps-1",
    membershipId: "m-1",
    runId: "run-1",
    month: "2026-10",
    slipNumber: "PS-1",
    employeeName: "Ajay",
    employeeCode: "EMP-1",
    fatherName: null,
    motherName: null,
    spouseName: null,
    designation: null,
    department: null,
    pan: null,
    uanNumber: null,
    bankAccountNumber: null,
    ifscCode: null,
    bankName: null,
    dateOfJoining: null,
    establishmentName: null,
    establishmentAddress: null,
    wagePeriodStart: null,
    wagePeriodEnd: null,
    divisorConvention: null,
    cutoffDay: 25,
    payDate: 5,
    payableDays: 26,
    lopDays: 0,
    paidDays: 26,
    daysWorked: null,
    grossEarnings: 50000,
    pfEmployee: 0,
    pfEmployer: 0,
    esiEmployee: 0,
    esiEmployer: 0,
    tds: 0,
    otherDeductions: 0,
    totalDeductions: 0,
    netWages: 50000,
    earningLines: [],
    deductionLines: [],
    leaveBalances: [],
    warnings: [],
    createdAt: "2026-11-05T10:00:00.000Z",
    pdf: status === "ready" ? { status, url: "https://pdf/x" } : { status },
  } as unknown as PayslipView;
}

type Hook = ReturnType<typeof usePayslipDetail>;
let latest!: Hook;

function Probe({ month }: { month: string }) {
  latest = usePayslipDetail(month);
  return null;
}

async function mount(month = "2026-10") {
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(<Probe month={month} />);
  });
  return root;
}

async function flush(n = 6) {
  for (let i = 0; i < n; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.resolve();
  }
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.clearAllMocks();
  openUrlMock.mockResolvedValue(undefined);
  requestMyPayslipPdf.mockResolvedValue({
    id: "pr-1",
    status: "queued",
    createdAt: "2026-11-05T10:00:00.000Z",
  });
  getMyPayslip.mockResolvedValue(makePayslip("none"));
});

afterEach(() => {
  jest.useRealTimers();
});

describe("usePayslipDetail — empty message fallback", () => {
  it("an ApiError with an empty message uses the FE fallback copy", async () => {
    getMyPayslip.mockRejectedValueOnce({
      status: 404,
      code: "NOT_FOUND",
      message: "",
    });
    const root = await mount();
    expect(latest.error).toBe("Couldn't load the payslip. Try again.");
    await act(async () => root.unmount());
  });
});

describe("usePayslipDetail — unmount guards", () => {
  it("discards an open-flow GET that resolves after unmount", async () => {
    getMyPayslip.mockResolvedValueOnce(makePayslip("ready"));
    const root = await mount();
    await flush();
    const gate = deferred<PayslipView>();
    getMyPayslip.mockReturnValueOnce(gate.promise);
    act(() => {
      latest.downloadPdf();
    });
    await act(async () => root.unmount());
    await act(async () => {
      gate.resolve(makePayslip("ready"));
      await flush();
    });
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it("discards a POST that resolves after unmount (never starts a poll)", async () => {
    const root = await mount();
    await flush();
    const gate = deferred<unknown>();
    requestMyPayslipPdf.mockReturnValueOnce(gate.promise);
    act(() => {
      latest.downloadPdf();
    });
    await act(async () => root.unmount());
    await act(async () => {
      gate.resolve({ id: "pr-1" });
      await flush();
    });
    // The mount GET only — no follow-up poll fetch after unmount.
    expect(getMyPayslip).toHaveBeenCalledTimes(1);
  });
});

describe("usePayslipDetail — poll cancellation edges", () => {
  it("changing month kills the sleeping poll loop before the next tick", async () => {
    jest.useFakeTimers();
    getMyPayslip.mockResolvedValue(makePayslip("queued"));
    const root = await mount("2026-10");
    await flush();
    const callsBefore = getMyPayslip.mock.calls.length;
    act(() => {
      latest.downloadPdf();
    });
    await act(async () => {
      await flush();
    });
    // tick(0) ran and is sleeping 5s; switching month resets the hook month
    // and bumps the poll token — the woken tick must stop immediately.
    await act(async () => {
      root.update(<Probe month="2026-11" />);
    });
    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    await act(async () => {
      await flush();
    });
    // Only the new month's mount GET ran; no old-loop tick(1) after the switch.
    expect(
      getMyPayslip.mock.calls.filter((c) => c[0] === "2026-11").length
    ).toBe(1);
    expect(
      getMyPayslip.mock.calls.filter((c) => c[0] === "2026-10").length
    ).toBeLessThanOrEqual(callsBefore + 1);
    await act(async () => root.unmount());
  });
});

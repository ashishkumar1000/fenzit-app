/**
 * attendanceLeaveService — the self-apply / owner-leave / catalog wire contract.
 * Every method is pinned to its exact method, URL (including path-id encoding),
 * params/body and idempotency header; gate failures that arrive as
 * `200 { ok: false }` pass through untouched, and ApiError rejections propagate
 * unchanged (the hooks branch on `code`, never the message).
 */
jest.mock("../api/apiClient", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
  },
}));

import { apiClient } from "../api/apiClient";
import { attendanceLeaveService } from "./attendanceLeave";

const get = apiClient.get as jest.Mock;
const post = apiClient.post as jest.Mock;
const patch = apiClient.patch as jest.Mock;

const VIEW = {
  id: "leave-1",
  employeeId: "e1",
  startDate: "2026-10-05",
  endDate: "2026-10-05",
  part: "full_day",
  reason: "Family event",
  status: "pending",
  workingDays: 1,
  totalDays: 1,
  createdBy: "u1",
  createdAt: "2026-10-01T10:00:00Z",
  dates: [{ date: "2026-10-05", state: "pending" }],
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe("previews", () => {
  it("previewLeave GETs /attendance/me/leave/preview with params and passes both ok shapes through", async () => {
    const ok = {
      ok: true,
      workingDays: 2,
      totalDays: 2,
      part: "full_day",
      dates: [
        { date: "2026-10-05", isWorkingDay: true, kind: "working" },
        { date: "2026-10-06", isWorkingDay: true, kind: "working" },
      ],
    };
    get.mockResolvedValueOnce({ data: ok });

    const params = {
      startDate: "2026-10-05",
      endDate: "2026-10-06",
      part: "full_day" as const,
      leaveTypeId: "lt-1",
    };
    await expect(attendanceLeaveService.previewLeave(params)).resolves.toBe(ok);
    expect(get).toHaveBeenCalledWith("/attendance/me/leave/preview", {
      params,
    });

    const rejected = {
      ok: false,
      errorCode: "LEAVE_OVERLAP",
      message: "Overlaps an existing leave.",
    };
    get.mockResolvedValueOnce({ data: rejected });
    await expect(attendanceLeaveService.previewLeave(params)).resolves.toBe(
      rejected
    );
  });

  it("previewOnBehalf GETs /attendance/leave/on-behalf/preview with the employee scope", async () => {
    const rejected = {
      ok: false,
      errorCode: "LEAVE_TYPE_DISABLED",
      message: "That leave type is disabled.",
    };
    get.mockResolvedValueOnce({ data: rejected });
    const params = {
      employeeId: "e/1",
      startDate: "2026-10-05",
      endDate: "2026-10-07",
      part: "first_half" as const,
      leaveTypeId: null,
    };

    await expect(attendanceLeaveService.previewOnBehalf(params)).resolves.toBe(
      rejected
    );
    expect(get).toHaveBeenCalledWith("/attendance/leave/on-behalf/preview", {
      params,
    });
  });

  it("propagates a transport/HTTP failure unchanged from previewLeave", async () => {
    const err = {
      status: 403,
      code: "ATTENDANCE_NOT_TRACKED",
      message: "Not tracked",
      details: null,
    };
    get.mockRejectedValueOnce(err);

    await expect(
      attendanceLeaveService.previewLeave({ startDate: "2026-10-05" })
    ).rejects.toBe(err);
  });
});

describe("applyLeave / applyOnBehalf", () => {
  it("applyLeave POSTs /attendance/me/leave with the body and caller idempotency key", async () => {
    post.mockResolvedValueOnce({ data: VIEW });
    const body = {
      startDate: "2026-10-05",
      endDate: "2026-10-05",
      part: "full_day" as const,
      reason: "Family event",
      leaveTypeId: "lt-1",
    };

    await expect(
      attendanceLeaveService.applyLeave(body, "idem-1")
    ).resolves.toBe(VIEW);
    expect(post).toHaveBeenCalledWith("/attendance/me/leave", body, {
      headers: { "X-Idempotency-Key": "idem-1" },
    });
  });

  it("applyOnBehalf POSTs /attendance/leave/on-behalf with its own idempotency key", async () => {
    post.mockResolvedValueOnce({ data: { ...VIEW, employeeName: "Priya" } });
    const body = {
      employeeId: "e1",
      startDate: "2026-10-05",
      reason: "Family event",
    };

    await expect(
      attendanceLeaveService.applyOnBehalf(body, "idem-2")
    ).resolves.toMatchObject({ id: "leave-1" });
    expect(post).toHaveBeenCalledWith("/attendance/leave/on-behalf", body, {
      headers: { "X-Idempotency-Key": "idem-2" },
    });
  });

  it("propagates a leave rejection code unchanged (hooks branch on code)", async () => {
    const err = {
      status: 409,
      code: "LEAVE_OVERLAP",
      message: "Overlaps",
      details: null,
    };
    post.mockRejectedValueOnce(err);

    await expect(
      attendanceLeaveService.applyLeave(
        { startDate: "2026-10-05", reason: "x" },
        "idem-3"
      )
    ).rejects.toBe(err);
  });
});

describe("history and owner queue reads", () => {
  it("listMyLeave GETs /attendance/me/leave with default {} params and filters through", async () => {
    const page = { data: [VIEW], nextCursor: null, hasMore: false };
    get.mockResolvedValueOnce({ data: page });

    await expect(attendanceLeaveService.listMyLeave()).resolves.toBe(page);
    expect(get).toHaveBeenLastCalledWith("/attendance/me/leave", {
      params: {},
    });

    get.mockResolvedValueOnce({ data: page });
    await attendanceLeaveService.listMyLeave({ cursor: "cur-1", limit: 20 });
    expect(get).toHaveBeenLastCalledWith("/attendance/me/leave", {
      params: { cursor: "cur-1", limit: 20 },
    });
  });

  it("listOwnerLeave GETs /attendance/leave with the search window and filters", async () => {
    const page = { data: [], nextCursor: null, hasMore: false };
    get.mockResolvedValueOnce({ data: page });

    await expect(attendanceLeaveService.listOwnerLeave()).resolves.toBe(page);
    expect(get).toHaveBeenLastCalledWith("/attendance/leave", { params: {} });

    const query = {
      status: "pending",
      employeeId: "e1",
      q: "priya",
      from: "2026-10-01",
      to: "2026-10-31",
      cursor: "c2",
      limit: 50,
    };
    get.mockResolvedValueOnce({ data: page });
    await attendanceLeaveService.listOwnerLeave(query);
    expect(get).toHaveBeenLastCalledWith("/attendance/leave", {
      params: query,
    });
  });

  it("approveLeave POSTs the encoded id route with no body and no idempotency key", async () => {
    post.mockResolvedValueOnce({ data: VIEW });

    await expect(
      attendanceLeaveService.approveLeave("leave/1?x")
    ).resolves.toBe(VIEW);
    expect(post).toHaveBeenCalledWith(
      "/attendance/leave/leave%2F1%3Fx/approve"
    );
  });

  it("rejectLeave POSTs { reason } when given, and {} when reason is absent/empty", async () => {
    post.mockResolvedValueOnce({ data: VIEW });
    await attendanceLeaveService.rejectLeave("leave-1", "Insufficient balance");
    expect(post).toHaveBeenLastCalledWith("/attendance/leave/leave-1/reject", {
      reason: "Insufficient balance",
    });

    post.mockResolvedValueOnce({ data: VIEW });
    await attendanceLeaveService.rejectLeave("leave-1");
    expect(post).toHaveBeenLastCalledWith(
      "/attendance/leave/leave-1/reject",
      {}
    );

    post.mockResolvedValueOnce({ data: VIEW });
    await attendanceLeaveService.rejectLeave("leave-1", "");
    expect(post).toHaveBeenLastCalledWith(
      "/attendance/leave/leave-1/reject",
      {}
    );
  });

  it("encodes ids in approve/reject paths", async () => {
    post.mockResolvedValueOnce({ data: VIEW });
    await attendanceLeaveService.rejectLeave("a/b", "x");
    expect(post).toHaveBeenLastCalledWith("/attendance/leave/a%2Fb/reject", {
      reason: "x",
    });
  });
});

describe("revoke / cancel previews and writes", () => {
  it("previewRevoke GETs /attendance/leave/:id/preview with encoded id", async () => {
    const preview = {
      action: "revoke",
      actionDates: [],
      keepDates: [{ date: "2026-10-05", state: "approved", reason: "past" }],
      request: VIEW,
    };
    get.mockResolvedValueOnce({ data: preview });

    await expect(attendanceLeaveService.previewRevoke("leave/1")).resolves.toBe(
      preview
    );
    expect(get).toHaveBeenCalledWith("/attendance/leave/leave%2F1/preview");
  });

  it("previewCancel GETs /attendance/me/leave/:id/preview with encoded id", async () => {
    const preview = {
      action: "cancel",
      actionDates: ["2026-10-05"],
      keepDates: [],
      request: VIEW,
    };
    get.mockResolvedValueOnce({ data: preview });

    await expect(attendanceLeaveService.previewCancel("leave?1")).resolves.toBe(
      preview
    );
    expect(get).toHaveBeenCalledWith("/attendance/me/leave/leave%3F1/preview");
  });

  it("revokeLeave POSTs the encoded revoke route with the required reason", async () => {
    const actionView = {
      ...VIEW,
      status: "revoked",
      revokedDates: ["2026-10-05"],
    };
    post.mockResolvedValueOnce({ data: actionView });

    await expect(
      attendanceLeaveService.revokeLeave("leave/1", "Policy")
    ).resolves.toBe(actionView);
    expect(post).toHaveBeenCalledWith("/attendance/leave/leave%2F1/revoke", {
      reason: "Policy",
    });
  });

  it("cancelLeave POSTs the encoded cancel route with no body", async () => {
    const actionView = { ...VIEW, status: "cancelled" };
    post.mockResolvedValueOnce({ data: actionView });

    await expect(attendanceLeaveService.cancelLeave("leave/1")).resolves.toBe(
      actionView
    );
    expect(post).toHaveBeenCalledWith("/attendance/me/leave/leave%2F1/cancel");
  });

  it("propagates a 409 state-moved failure unchanged", async () => {
    const err = {
      status: 409,
      code: "LEAVE_NOT_CANCELLABLE",
      message: "Already handled",
      details: null,
    };
    post.mockRejectedValueOnce(err);

    await expect(attendanceLeaveService.cancelLeave("leave-1")).rejects.toBe(
      err
    );
  });
});

describe("leave type catalog, balances and owner patch", () => {
  it("listMyLeaveTypes GETs /attendance/me/leave/types", async () => {
    const types = [{ id: "lt-1", name: "Casual" }];
    get.mockResolvedValueOnce({ data: types });

    await expect(attendanceLeaveService.listMyLeaveTypes()).resolves.toBe(
      types
    );
    expect(get).toHaveBeenCalledWith("/attendance/me/leave/types");
  });

  it("listCompanyLeaveTypes GETs /attendance/leave/types", async () => {
    get.mockResolvedValueOnce({ data: [] });

    await expect(
      attendanceLeaveService.listCompanyLeaveTypes()
    ).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith("/attendance/leave/types");
  });

  it("getMyLeaveBalances GETs /attendance/me/leave/balances", async () => {
    const balances = [{ typeId: "lt-1", remaining: -2 }];
    get.mockResolvedValueOnce({ data: balances });

    await expect(attendanceLeaveService.getMyLeaveBalances()).resolves.toBe(
      balances
    );
    expect(get).toHaveBeenCalledWith("/attendance/me/leave/balances");
  });

  it("getEmployeeBalances GETs the encoded per-employee balances route", async () => {
    get.mockResolvedValueOnce({ data: [] });

    await expect(
      attendanceLeaveService.getEmployeeBalances("e/1?x")
    ).resolves.toEqual([]);
    expect(get).toHaveBeenCalledWith("/attendance/leave/e%2F1%3Fx/balances");
  });

  it("patchLeaveType PATCHes the encoded type route with the changed-values body", async () => {
    const updated = { id: "lt/1", enabled: false };
    patch.mockResolvedValueOnce({ data: updated });
    const values = { enabled: false, paid: true };

    await expect(
      attendanceLeaveService.patchLeaveType("lt/1", values)
    ).resolves.toBe(updated);
    expect(patch).toHaveBeenCalledWith(
      "/attendance/leave/types/lt%2F1",
      values
    );
  });

  it("leaveSummary GETs /attendance/leave/summary", async () => {
    const summary = {
      activeEmployees: 4,
      counts: {
        pending: 1,
        approved: 2,
        revoked: 0,
        cancelled: 1,
        rejected: 0,
      },
    };
    get.mockResolvedValueOnce({ data: summary });

    await expect(attendanceLeaveService.leaveSummary()).resolves.toBe(summary);
    expect(get).toHaveBeenCalledWith("/attendance/leave/summary");
  });

  it("propagates a catalog read failure unchanged", async () => {
    const err = {
      status: 403,
      code: "FORBIDDEN",
      message: "Employee only",
      details: null,
    };
    get.mockRejectedValueOnce(err);

    await expect(attendanceLeaveService.listMyLeaveTypes()).rejects.toBe(err);
  });
});

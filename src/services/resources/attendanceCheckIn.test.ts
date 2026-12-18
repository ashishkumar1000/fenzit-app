/**
 * attendanceCheckInService — the check-in/check-out wire body.
 * Pins the 16-4 payload fields, the caller-minted X-Idempotency-Key header,
 * that `confirmLeaveCancel` rides ONLY when the caller passes it (absent stays
 * absent so the normal punch body is byte-compatible), and that server
 * rejections propagate unchanged (hooks branch on the AD-4 code).
 */
jest.mock("../api/apiClient", () => ({
  apiClient: { post: jest.fn() },
}));

import { apiClient } from "../api/apiClient";
import { attendanceCheckInService } from "./attendanceCheckIn";
import type { AttendanceLocationFix } from "../location/attendanceLocation";

const post = apiClient.post as jest.Mock;

const FIX: AttendanceLocationFix = {
  latitude: 12.9716,
  longitude: 77.5946,
  accuracyM: 12,
  mocked: false,
  provider: "gps",
  fixAgeMs: 1500,
};

const CHECK_IN = {
  workDate: "2026-09-30",
  checkinAt: "2026-09-30T09:32:00+05:30",
  lateMinutes: 2,
  isLate: true,
  dayContext: {
    isWeeklyOff: false,
    isHoliday: false,
    holidayName: null,
    isWorkingDay: true,
  },
};

const CHECK_OUT = {
  workDate: "2026-09-30",
  checkinAt: "2026-09-30T09:32:00+05:30",
  checkoutAt: "2026-09-30T18:05:00+05:30",
  workedMinutes: 513,
  earlyCheckout: false,
  earlyCheckoutMinutes: null,
  dayContext: CHECK_IN.dayContext,
};

const EXPECTED_BODY = {
  latitude: FIX.latitude,
  longitude: FIX.longitude,
  accuracyM: FIX.accuracyM,
  mocked: FIX.mocked,
  provider: FIX.provider,
  fixAgeMs: FIX.fixAgeMs,
};

beforeEach(() => {
  jest.resetAllMocks();
});

describe("attendanceCheckInService.checkIn", () => {
  it("POSTs /attendance/me/check-in with the fix body + idempotency header and no confirmLeaveCancel by default", async () => {
    post.mockResolvedValueOnce({ data: CHECK_IN });

    await expect(
      attendanceCheckInService.checkIn(FIX, "idem-checkin")
    ).resolves.toBe(CHECK_IN);
    expect(post).toHaveBeenCalledWith(
      "/attendance/me/check-in",
      EXPECTED_BODY,
      { headers: { "X-Idempotency-Key": "idem-checkin" } }
    );
    expect(post.mock.calls[0][1]).not.toHaveProperty("confirmLeaveCancel");
  });

  it("includes confirmLeaveCancel when the caller passes true or false", async () => {
    post.mockResolvedValueOnce({ data: CHECK_IN });
    await attendanceCheckInService.checkIn(FIX, "idem-1", true);
    expect(post).toHaveBeenLastCalledWith(
      "/attendance/me/check-in",
      { ...EXPECTED_BODY, confirmLeaveCancel: true },
      { headers: { "X-Idempotency-Key": "idem-1" } }
    );

    post.mockResolvedValueOnce({ data: CHECK_IN });
    await attendanceCheckInService.checkIn(FIX, "idem-2", false);
    expect(post).toHaveBeenLastCalledWith(
      "/attendance/me/check-in",
      { ...EXPECTED_BODY, confirmLeaveCancel: false },
      { headers: { "X-Idempotency-Key": "idem-2" } }
    );
  });

  it("propagates a 409 LEAVE_CONFIRM_REQUIRED or too-far rejection unchanged", async () => {
    const err = {
      status: 409,
      code: "LEAVE_CONFIRM_REQUIRED",
      message: "On approved leave today",
      details: null,
    };
    post.mockRejectedValueOnce(err);

    await expect(attendanceCheckInService.checkIn(FIX, "idem-3")).rejects.toBe(
      err
    );
  });
});

describe("attendanceCheckInService.checkOut", () => {
  it("POSTs /attendance/me/check-out with the fix body + idempotency header", async () => {
    post.mockResolvedValueOnce({ data: CHECK_OUT });

    await expect(
      attendanceCheckInService.checkOut(FIX, "idem-checkout")
    ).resolves.toBe(CHECK_OUT);
    expect(post).toHaveBeenCalledWith(
      "/attendance/me/check-out",
      EXPECTED_BODY,
      { headers: { "X-Idempotency-Key": "idem-checkout" } }
    );
    expect(post.mock.calls[0][1]).not.toHaveProperty("confirmLeaveCancel");
  });

  it("propagates a rejection unchanged", async () => {
    const err = {
      status: 422,
      code: "ATTENDANCE_NOT_CHECKED_IN",
      message: "No open check-in",
      details: null,
    };
    post.mockRejectedValueOnce(err);

    await expect(attendanceCheckInService.checkOut(FIX, "idem-x")).rejects.toBe(
      err
    );
  });
});

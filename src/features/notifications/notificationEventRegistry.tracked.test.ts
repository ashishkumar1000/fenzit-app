/**
 * Plan 28-20 - a tracked admin/viewer's OWN attendance rows (holidays,
 * personal reminders) become attendance cards. Rows about someone else
 * (attendance.fake_location) and untracked rows stay generic. (The earlier
 * version of this file used a made-up attendance.checked_in and asserted every
 * attendance.* row was the recipient's own - the wrong requirement.)
 */
import type { ApiNotification } from "../../services";
import {
  buildAttendanceCards,
  buildGenericCards,
  notificationEventAction,
} from "./notificationEventRegistry";

function n(eventType: string, overrides: Partial<ApiNotification> = {}) {
  return {
    id: eventType,
    jobId: null,
    eventType,
    entityType: null,
    entityId: null,
    payload: { title: "T", message: "M" },
    readAt: null,
    createdAt: "2026-09-09T12:00:00Z",
    ...overrides,
  } as ApiNotification;
}

describe("notificationEventAction tracked", () => {
  it.each(["company_admin", "viewer"] as const)(
    "%s tracked: attendance.holiday_added is an attendance card",
    (role) => {
      expect(
        notificationEventAction(n("attendance.holiday_added"), role, true)
      ).toBe("attendance");
    }
  );
  it.each(["company_admin", "viewer"] as const)(
    "%s untracked: attendance.holiday_added stays generic",
    (role) => {
      expect(notificationEventAction(n("attendance.holiday_added"), role)).toBe(
        "generic"
      );
      expect(
        notificationEventAction(n("attendance.holiday_added"), role, false)
      ).toBe("generic");
    }
  );
  it.each(["company_admin", "viewer"] as const)(
    "%s tracked: attendance.fake_location (about a subordinate) stays generic",
    (role) => {
      expect(
        notificationEventAction(n("attendance.fake_location"), role, true)
      ).toBe("generic");
    }
  );
  it.each([
    "attendance.holiday_removed",
    "attendance.reminder_checkin",
    "attendance.reminder_checkout",
  ])("tracked admin: %s is an attendance card", (ev) => {
    expect(notificationEventAction(n(ev), "company_admin", true)).toBe(
      "attendance"
    );
  });
  it("tracked admin: an unknown attendance.* event stays generic", () => {
    expect(
      notificationEventAction(n("attendance.mystery"), "company_admin", true)
    ).toBe("generic");
  });
  it("employee is unchanged either way", () => {
    expect(
      notificationEventAction(n("attendance.holiday_added"), "employee")
    ).toBe("attendance");
  });
  it("tracked does not turn non-attendance rows into attendance cards", () => {
    expect(notificationEventAction(n("something.else"), "viewer", true)).toBe(
      "generic"
    );
    expect(
      notificationEventAction(n("x", { jobId: "j1" }), "company_admin", true)
    ).toBe("job");
  });
  it("leave rows classify as leave regardless of tracked", () => {
    expect(notificationEventAction(n("leave.approved"), "viewer", true)).toBe(
      "leave"
    );
  });
});

describe("card builders with tracked", () => {
  const items = [n("attendance.holiday_added"), n("something.else")];
  it("buildAttendanceCards includes the tracked admin's attendance row", () => {
    expect(buildAttendanceCards(items, "company_admin", true)).toHaveLength(1);
    expect(buildAttendanceCards(items, "company_admin")).toHaveLength(0);
  });
  it("buildGenericCards drops the row once it is an attendance card", () => {
    expect(buildGenericCards(items, "viewer", true)).toHaveLength(1);
    expect(buildGenericCards(items, "viewer")).toHaveLength(2);
  });
  it("an empty list yields no cards", () => {
    expect(buildAttendanceCards([], "viewer", true)).toEqual([]);
  });
});

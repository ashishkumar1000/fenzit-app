/**
 * Plan 28-20 - a tracked admin/viewer's OWN attendance and leave events open
 * their My attendance screen (MyAttendance), via the same reachability guard.
 * `tracked` false/omitted must behave exactly as before.
 */
import type { UserRole } from "../../services";
import {
  openTapTarget,
  pushTapTargetForEvent,
  tapTargetForAttendance,
  tapTargetForLeave,
} from "./notificationTapModel";

let mockReachable = true;
jest.mock("../../services/attendanceAccessEvents", () => ({
  isAttendanceEventType: (t: string) =>
    typeof t === "string" && t.startsWith("attendance."),
  isAttendanceReachable: () => mockReachable,
}));
jest.mock("../../services/telemetry", () => ({ logEvent: jest.fn() }));

const ADMIN: UserRole = "company_admin";
const VIEWER: UserRole = "viewer";
const EMPLOYEE: UserRole = "employee";
const reachable = () => mockReachable;

beforeEach(() => {
  mockReachable = true;
});

describe("tapTargetForAttendance tracked", () => {
  it("tracked guarded tap opens MyAttendance", () => {
    expect(
      tapTargetForAttendance("attendance-guarded", reachable, true)
    ).toEqual({ route: "MyAttendance" });
  });
  it("untracked guarded tap still opens the Attendance tab", () => {
    expect(tapTargetForAttendance("attendance-guarded", reachable)).toEqual({
      route: "TechnicianTabsAttendance",
    });
    expect(
      tapTargetForAttendance("attendance-guarded", reachable, false)
    ).toEqual({ route: "TechnicianTabsAttendance" });
  });
  it("a blocked guard is a strict no-op even when tracked", () => {
    mockReachable = false;
    expect(
      tapTargetForAttendance("attendance-guarded", reachable, true)
    ).toBeNull();
  });
  it("the dashboard tap ignores tracked and the guard", () => {
    mockReachable = false;
    expect(tapTargetForAttendance("dashboard", reachable, true)).toEqual({
      route: "AttendanceDashboard",
    });
  });
});

describe("tapTargetForLeave tracked", () => {
  it("tracked own-leave tap opens MyAttendance", () => {
    expect(
      tapTargetForLeave("attendance-guarded", VIEWER, reachable, true)
    ).toEqual({ route: "MyAttendance" });
  });
  it("blocked guard is null when tracked", () => {
    mockReachable = false;
    expect(
      tapTargetForLeave("attendance-guarded", ADMIN, reachable, true)
    ).toBeNull();
  });
  it("manager taps ignore tracked (owner queue / Your team)", () => {
    expect(tapTargetForLeave("owner-pending", ADMIN, reachable, true)).toEqual({
      route: "OwnerLeave",
      params: { tab: "requests", filter: "pending" },
    });
    expect(tapTargetForLeave("team-pending", VIEWER, reachable, true)).toEqual({
      route: "YourTeam",
      params: { segment: "leave" },
    });
  });
});

describe("pushTapTargetForEvent tracked", () => {
  it.each([ADMIN, VIEWER])(
    "%s tracked: attendance.* opens MyAttendance",
    (role) => {
      expect(
        pushTapTargetForEvent("attendance.holiday_added", "x", role, true)
      ).toEqual({ route: "MyAttendance" });
    }
  );
  it.each(["leave.approved", "leave.rejected", "leave.applied_on_behalf"])(
    "tracked %s opens MyAttendance",
    (ev) => {
      expect(pushTapTargetForEvent(ev, "l1", VIEWER, true)).toEqual({
        route: "MyAttendance",
      });
    }
  );
  it.each([ADMIN, VIEWER])(
    "%s tracked: attendance.fake_location (a subordinate's event) is not routed to MyAttendance",
    (role) => {
      expect(
        pushTapTargetForEvent("attendance.fake_location", "x", role, true)
      ).toBeNull();
    }
  );
  it("tracked reminder_checkin opens MyAttendance", () => {
    expect(
      pushTapTargetForEvent("attendance.reminder_checkin", null, ADMIN, true)
    ).toEqual({ route: "MyAttendance" });
  });
  it("the office summary reminder still opens the dashboard", () => {
    expect(
      pushTapTargetForEvent(
        "attendance.reminder_not_checked_in",
        null,
        ADMIN,
        true
      )
    ).toEqual({ route: "AttendanceDashboard" });
  });
  it("blocked guard: tracked own event is a no-op", () => {
    mockReachable = false;
    expect(
      pushTapTargetForEvent("attendance.holiday_added", "x", ADMIN, true)
    ).toBeNull();
    expect(
      pushTapTargetForEvent("leave.approved", "l", ADMIN, true)
    ).toBeNull();
  });
  it("tracked=false: an admin or viewer's attendance.* event never navigates", () => {
    expect(
      pushTapTargetForEvent("attendance.holiday_added", "x", ADMIN)
    ).toBeNull();
    expect(
      pushTapTargetForEvent("attendance.holiday_added", "x", VIEWER, false)
    ).toBeNull();
  });
  it("tracked=false: employee behaviour is unchanged (the tab)", () => {
    expect(
      pushTapTargetForEvent("attendance.holiday_added", "x", EMPLOYEE)
    ).toEqual({ route: "TechnicianTabsAttendance" });
    expect(pushTapTargetForEvent("leave.approved", "l", EMPLOYEE)).toEqual({
      route: "TechnicianTabsAttendance",
    });
  });
  it("tracked does not change manager leave events", () => {
    expect(pushTapTargetForEvent("leave.applied", "l", ADMIN, true)).toEqual({
      route: "OwnerLeave",
      params: { tab: "requests", filter: "pending" },
    });
    expect(pushTapTargetForEvent("leave.applied", "l", VIEWER, true)).toEqual({
      route: "YourTeam",
      params: { segment: "leave" },
    });
  });
});

describe("openTapTarget MyAttendance", () => {
  it("navigates to the plain MyAttendance route with no params", () => {
    const navigate = jest.fn();
    openTapTarget(navigate, { route: "MyAttendance" }, "push");
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("MyAttendance");
  });
});

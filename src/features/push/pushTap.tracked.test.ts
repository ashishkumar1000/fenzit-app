/**
 * handlePushTap forwards `tracked` (plan 28-20): a tracked admin's own
 * attendance push opens MyAttendance; untracked is unchanged.
 */
const mockNavigate = jest.fn();
let mockReady = true;
jest.mock("../../navigation/navigationRef", () => ({
  navigationRef: {
    isReady: () => mockReady,
    navigate: (...a: unknown[]) => mockNavigate(...a),
  },
}));
jest.mock("../../services/attendanceAccessEvents", () => ({
  isAttendanceEventType: (t: string) => t.startsWith("attendance."),
  isAttendanceReachable: () => true,
}));
jest.mock("../../services/telemetry", () => ({ logEvent: jest.fn() }));

import type { RemoteMessage } from "@react-native-firebase/messaging";
import { handlePushTap } from "./pushTap";
import { takePendingPushTap } from "./pendingTapTarget";

const msg = (type: string, id = "e1") =>
  ({ data: { type, id } }) as unknown as RemoteMessage;

beforeEach(() => {
  mockNavigate.mockClear();
  mockReady = true;
  takePendingPushTap();
});

describe("handlePushTap tracked", () => {
  it("tracked admin: own attendance event opens MyAttendance", () => {
    handlePushTap(msg("attendance.holiday_added"), "company_admin", true);
    expect(mockNavigate).toHaveBeenCalledWith("MyAttendance");
  });
  it("tracked admin: attendance.fake_location does not navigate", () => {
    handlePushTap(msg("attendance.fake_location"), "company_admin", true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
  it("untracked admin: same event does not navigate", () => {
    handlePushTap(msg("attendance.holiday_added"), "company_admin");
    handlePushTap(msg("attendance.holiday_added"), "company_admin", false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
  it("employee is unchanged (the Attendance tab)", () => {
    handlePushTap(msg("attendance.holiday_added"), "employee");
    expect(mockNavigate).toHaveBeenCalledWith("TechnicianTabs", {
      screen: "Attendance",
    });
  });
  it("cold start (tree not ready): the MyAttendance target is held, not lost", () => {
    mockReady = false;
    handlePushTap(msg("leave.approved"), "viewer", true);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(takePendingPushTap()).toEqual({ route: "MyAttendance" });
  });
  it("a malformed message never navigates", () => {
    handlePushTap({ data: {} } as unknown as RemoteMessage, "viewer", true);
    handlePushTap({} as unknown as RemoteMessage, "viewer", true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

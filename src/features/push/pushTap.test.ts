/**
 * pushTap — the push tap seam (Firebase spec CAP-3). Requirements:
 *   - messageData reads the flat `{ type, id }` string contract and degrades
 *     missing/empty/non-string fields to null;
 *   - a tap navigates immediately when the tree is ready, holds the target on
 *     a cold start, and drops unknown/role-less targets (app opens, no nav);
 *   - flushPendingPushTap navigates a held target exactly once, but only when
 *     the tree is ready (a not-ready flush must NOT consume the held target).
 */
const mockNavigate = jest.fn();
let mockReady = true;
jest.mock("../../navigation/navigationRef", () => ({
  navigationRef: {
    isReady: () => mockReady,
    navigate: (...args: unknown[]) => mockNavigate(...args),
  },
}));
jest.mock("../../services/attendanceAccessEvents", () => ({
  isAttendanceEventType: (t: string) => t.startsWith("attendance."),
  isAttendanceReachable: () => true,
}));
jest.mock("../../services/telemetry", () => ({ logEvent: jest.fn() }));

import type { RemoteMessage } from "@react-native-firebase/messaging";
import { logEvent } from "../../services/telemetry";
import { discardPendingPushTap, takePendingPushTap } from "./pendingTapTarget";
import { flushPendingPushTap, handlePushTap, messageData } from "./pushTap";

const logEventMock = logEvent as jest.Mock;
const msg = (type: unknown, id?: unknown) =>
  ({ data: { type, id } }) as unknown as RemoteMessage;

beforeEach(() => {
  jest.clearAllMocks();
  mockReady = true;
  discardPendingPushTap();
});

describe("messageData", () => {
  it("reads flat string type + id", () => {
    expect(
      messageData({
        data: { type: "job.assigned", id: "job-9" },
      } as unknown as RemoteMessage)
    ).toEqual({
      type: "job.assigned",
      id: "job-9",
    });
  });

  it("degrades missing, empty, and non-string fields to null", () => {
    expect(messageData({ data: {} } as unknown as RemoteMessage)).toEqual({
      type: null,
      id: null,
    });
    expect(
      messageData({ data: { type: "", id: 42 } } as unknown as RemoteMessage)
    ).toEqual({ type: null, id: null });
    expect(messageData({} as unknown as RemoteMessage)).toEqual({
      type: null,
      id: null,
    });
  });
});

describe("handlePushTap", () => {
  it("navigates immediately with the role's job target when the tree is ready", () => {
    handlePushTap(msg("on_my_way", "job-7"), "employee");
    expect(mockNavigate).toHaveBeenCalledWith("TechJobDetail", {
      jobId: "job-7",
    });
    expect(takePendingPushTap()).toBeNull();
  });

  it("routes a report event to the owner Reports screen with no params argument", () => {
    handlePushTap(msg("report_ready", "report-1"), "company_admin");
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate.mock.calls[0]).toEqual(["Reports"]);
  });

  it("unknown/role-less targets open the app with no navigation and hold nothing", () => {
    handlePushTap(msg("", "job-7"), "company_admin");
    handlePushTap(msg("job.approver_removed", "job-7"), "company_admin");
    handlePushTap(msg("on_my_way", "job-7"), null);
    handlePushTap({ data: {} } as unknown as RemoteMessage, "company_admin");
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(logEventMock).not.toHaveBeenCalled();
    expect(takePendingPushTap()).toBeNull();
  });

  it("cold start (tree not ready): holds the resolved target instead of navigating", () => {
    mockReady = false;
    handlePushTap(msg("on_my_way", "job-7"), "company_admin");
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(takePendingPushTap()).toEqual({
      route: "JobDetail",
      params: { jobId: "job-7" },
    });
  });
});

describe("flushPendingPushTap", () => {
  it("navigates a held cold-start target once the tree is ready and clears it", () => {
    mockReady = false;
    handlePushTap(msg("on_my_way", "job-7"), "company_admin");

    mockReady = true;
    flushPendingPushTap();
    expect(mockNavigate).toHaveBeenCalledWith("JobDetail", { jobId: "job-7" });

    mockNavigate.mockClear();
    flushPendingPushTap(); // spent — must not replay
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(takePendingPushTap()).toBeNull();
  });

  it("a not-ready flush leaves the held target for the next ready flush", () => {
    mockReady = false;
    handlePushTap(msg("on_my_way", "job-7"), "employee");

    flushPendingPushTap();
    expect(mockNavigate).not.toHaveBeenCalled();

    mockReady = true;
    flushPendingPushTap();
    expect(mockNavigate).toHaveBeenCalledWith("TechJobDetail", {
      jobId: "job-7",
    });
  });

  it("is a no-op with nothing held", () => {
    flushPendingPushTap();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(logEventMock).not.toHaveBeenCalled();
  });

  it("a discarded held target (sign-out) is never flushed by a later onReady", () => {
    mockReady = false;
    handlePushTap(msg("on_my_way", "job-7"), "company_admin");
    discardPendingPushTap();

    mockReady = true;
    flushPendingPushTap();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

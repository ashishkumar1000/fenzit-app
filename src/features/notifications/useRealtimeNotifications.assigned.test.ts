/**
 * useRealtimeNotifications — technician assignment banner + remaining edge
 * paths (base lifecycle/event tests live in useRealtimeNotifications.test.ts):
 *   - a technician `job.assigned` broadcast raises the 4s assignment banner
 *     ("New job assigned · job · customer"), degrades per field on drift, and
 *     force-refreshes Today + the inbox stores;
 *   - the owner never sees the technician assignment banner copy;
 *   - a broadcast with no event type still refreshes the technician inbox
 *     without emitting the attendance seam or Today;
 *   - socket CHANNEL_ERROR/TIMED_OUT statuses are log-only warnings.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { AppState } from "react-native";

let mockProfile: { id: string } | null = null;
jest.mock("../profile/useMyProfile", () => ({
  useMyProfile: () => ({ profile: mockProfile }),
  loadMyProfile: jest.fn(),
}));

let mockSession: { role: "company_admin" | "employee" } | null = {
  role: "employee",
};
jest.mock("../auth/useAuth", () => ({
  useAuth: () => ({ session: mockSession }),
}));

jest.mock("../jobs/useJobs", () => ({ loadJobs: jest.fn() }));
jest.mock("../reports/useReports", () => ({ loadReports: jest.fn() }));
jest.mock("../technicianApp/useTechnicianJobs", () => ({
  loadToday: jest.fn(),
}));
jest.mock("../../services/attendanceAccessEvents", () => ({
  emitAttendanceAccessRefresh: jest.fn(),
  isAttendanceEventType: (t: unknown) =>
    typeof t === "string" && t.startsWith("attendance."),
}));
jest.mock("../../services", () => ({
  getRealtimeToken: jest.fn(),
  getUserChannel: jest.fn(),
  teardownChannel: jest.fn(),
  userNotificationsTopic: (userId: string) => `user:${userId}:notifications`,
  registerReset: jest.fn(() => jest.fn()),
  notificationService: {
    unreadCount: jest.fn().mockResolvedValue({ unreadCount: 0 }),
    list: jest.fn().mockResolvedValue({ data: [], nextCursor: null }),
  },
}));

import { emitAttendanceAccessRefresh } from "../../services/attendanceAccessEvents";
import { loadJobs } from "../jobs/useJobs";
import { loadMyProfile } from "../profile/useMyProfile";
import { loadToday } from "../technicianApp/useTechnicianJobs";
import {
  getRealtimeToken,
  getUserChannel,
  notificationService,
} from "../../services";
import {
  OwnerNotificationBanner,
  useRealtimeNotifications,
} from "./useRealtimeNotifications";

const emitAttendanceMock = emitAttendanceAccessRefresh as jest.Mock;
const loadTodayMock = loadToday as jest.Mock;
const getUserChannelMock = getUserChannel as jest.Mock;
const unreadCountMock = notificationService.unreadCount as jest.Mock;
const listMock = notificationService.list as jest.Mock;

const USER_ID = "11111111-1111-1111-1111-111111111111";

let probe: { banner: OwnerNotificationBanner | null } | null = null;
function Probe(): null {
  probe = useRealtimeNotifications();
  return null;
}

type BroadcastCb = (message: unknown) => void;
let broadcastCb: BroadcastCb | null = null;
let subscribeCb: ((status: string) => void) | null = null;
let appStateListener: ((state: string) => void) | null = null;

function makeChannel() {
  const channel: { on: jest.Mock; subscribe: jest.Mock } = {
    on: jest.fn(),
    subscribe: jest.fn(),
  };
  channel.on.mockImplementation(
    (_kind: string, _filter: unknown, cb: BroadcastCb) => {
      broadcastCb = cb;
      return channel;
    }
  );
  channel.subscribe.mockImplementation((cb: (status: string) => void) => {
    subscribeCb = cb;
    return channel;
  });
  return channel;
}

async function mount(): Promise<void> {
  await ReactTestRenderer.act(async () => {
    ReactTestRenderer.create(React.createElement(Probe));
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function broadcast(record: Record<string, unknown>): Promise<void> {
  await ReactTestRenderer.act(async () => {
    broadcastCb?.({
      id: "evt-1",
      table: "notifications",
      operation: "INSERT",
      record,
    });
    await Promise.resolve();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockProfile = { id: USER_ID };
  mockSession = { role: "employee" };
  broadcastCb = null;
  subscribeCb = null;
  (getRealtimeToken as jest.Mock).mockResolvedValue("realtime-jwt");
  getUserChannelMock.mockImplementation(() => makeChannel());
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    listener: (state: string) => void
  ) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  }) as never);
  Object.defineProperty(AppState, "currentState", {
    value: "active",
    configurable: true,
  });
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(async () => {
  await ReactTestRenderer.act(async () => {
    jest.runOnlyPendingTimers();
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("technician job.assigned banner", () => {
  it("raises the assignment banner from snake_case payload fields and refreshes Today + inbox", async () => {
    await mount();

    await broadcast({
      id: "n1",
      event_type: "job.assigned",
      payload: {
        job_number: "JOB-1042",
        customer_name: "Sharma Electronics",
      },
    });

    expect(probe?.banner).toEqual({
      text: "New job assigned · JOB-1042 · Sharma Electronics",
      technicianName: null,
      jobNumber: "JOB-1042",
      customerName: "Sharma Electronics",
      stepLabel: "New job assigned",
      stepStatus: "neutral",
    });
    expect(loadToday).toHaveBeenCalledWith({ force: true });
    expect(listMock).toHaveBeenCalled();
    expect(unreadCountMock).toHaveBeenCalled();
  });

  it("reads camelCase fields and truncates the customer name at 30 chars", async () => {
    await mount();
    const longCustomer = "Sri Lakshmi Narasimha Traders Ltd";

    await broadcast({
      event_type: "job.assigned",
      payload: { jobNumber: "JOB-9", customerName: longCustomer },
    });

    expect(probe?.banner?.jobNumber).toBe("JOB-9");
    expect(probe?.banner?.customerName).toBe(`${longCustomer.slice(0, 30)}…`);
    expect(probe?.banner?.text).toBe(
      `New job assigned · JOB-9 · ${longCustomer.slice(0, 30)}…`
    );
  });

  it("degrades a drifted/empty payload to the honest title-only banner", async () => {
    await mount();

    await broadcast({ event_type: "job.assigned", payload: {} });
    expect(probe?.banner).toEqual({
      text: "New job assigned",
      technicianName: null,
      jobNumber: null,
      customerName: null,
      stepLabel: "New job assigned",
      stepStatus: "neutral",
    });

    // Non-object payload is treated the same way, never a crash.
    await broadcast({ event_type: "job.assigned", payload: "drifted" });
    expect(probe?.banner?.text).toBe("New job assigned");
    expect(loadToday).toHaveBeenCalledWith({ force: true });
  });

  it("auto-dismisses the assignment banner after 4s", async () => {
    await mount();
    await broadcast({
      event_type: "job.assigned",
      payload: { job_number: "JOB-1042" },
    });
    expect(probe?.banner).not.toBeNull();

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(4000);
    });
    expect(probe?.banner).toBeNull();
  });

  it("an owner never gets the technician assignment banner copy and refreshes owner stores", async () => {
    mockSession = { role: "company_admin" };
    await mount();

    await broadcast({
      event_type: "job.assigned",
      payload: { job_number: "JOB-1042", customer_name: "Sharma Electronics" },
    });

    // Owner branch goes through the generic job-status banner path instead.
    expect(probe?.banner).toEqual({
      text: "JOB-1042",
      technicianName: null,
      jobNumber: "JOB-1042",
      customerName: null,
      stepLabel: null,
      stepStatus: "neutral",
    });
    expect(loadToday).not.toHaveBeenCalled();
    expect(loadJobs).toHaveBeenCalledWith(undefined, undefined, {
      force: true,
    });
    expect(loadMyProfile).toHaveBeenCalledWith({ force: true });
    expect(unreadCountMock).toHaveBeenCalled();
    expect(listMock).not.toHaveBeenCalled();
  });
});

describe("technician broadcasts without an event type", () => {
  it("still refreshes the inbox but skips the attendance seam and Today", async () => {
    await mount();

    await broadcast({ id: "n1", payload: { anything: true } });

    expect(emitAttendanceMock).not.toHaveBeenCalled();
    expect(loadToday).not.toHaveBeenCalled();
    expect(listMock).toHaveBeenCalled();
    expect(unreadCountMock).toHaveBeenCalled();
    expect(probe?.banner).toBeNull();
  });
});

describe("socket status logging", () => {
  it.each(["CHANNEL_ERROR", "TIMED_OUT"])(
    "logs a warning on %s and no banner/refresh",
    async (status) => {
      await mount();

      await ReactTestRenderer.act(async () => {
        subscribeCb?.(status);
      });
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining(status)
      );
      expect(listMock).not.toHaveBeenCalled();
    }
  );

  it("does not log on healthy/other statuses", async () => {
    await mount();

    await ReactTestRenderer.act(async () => {
      subscribeCb?.("SUBSCRIBED");
      subscribeCb?.("CLOSED");
    });
    expect(console.warn).not.toHaveBeenCalled();
  });
});

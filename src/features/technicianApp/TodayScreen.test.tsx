/**
 * TodayScreen — the technician bell's contract (Story 14-3): the header
 * bell navigates to the shared Notifications route, the unread badge
 * renders the shared store's count (hidden at 0/null, capped at 99+), and
 * focus loads both the day's jobs and the badge. The store modules are
 * mocked with plain fixtures — nothing here touches the network.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { SectionList, Text } from "react-native";

// Story 14-3: focus loads Today AND the bell's unread count — unforced,
// both stores' TTLs decide.
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return {
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
    useNavigation: () => mockNavigation,
  };
});

const mockNavigation = { navigate: jest.fn(), goBack: jest.fn() };

let mockProfile: { name: string | null } | null = { name: "Priya" };
const mockLoadMyProfile = jest.fn();
jest.mock("../profile", () => ({
  useMyProfile: () => ({ profile: mockProfile }),
  loadMyProfile: (...args: unknown[]) => mockLoadMyProfile(...args),
  firstName: (name: string | null) => (name ? name.split(" ")[0] : null),
}));

/** Swappable jobs fixture — the bell tests only need the list to be quiet. */
let mockJobsStore: {
  today: ApiJob[];
  isLoadingToday: boolean;
  errorToday: string | null;
  hasLoadedToday: boolean;
  refreshToday: () => Promise<void>;
};
const mockLoadToday = jest.fn();
jest.mock("./useTechnicianJobs", () => ({
  useTechnicianJobs: () => mockJobsStore,
  loadToday: (...args: unknown[]) => mockLoadToday(...args),
}));

let mockUnreadCount: number | null = null;
const mockLoadUnreadCount = jest.fn();
jest.mock("../notifications", () => ({
  loadUnreadCount: (...args: unknown[]) => mockLoadUnreadCount(...args),
  useNotifications: () => ({ unreadCount: mockUnreadCount }),
}));

// Story 20-3: the punch hosting gate. The snapshot + summary hook are
// swappable per test; PunchSection is stubbed to a marker so the header's
// PRESENCE is assertable without mounting the whole punch pipeline (its
// postures are PunchSection.test's scope).
let mockAccessSnapshot: {
  status: string;
  access: { attendanceAccess: string } | null;
} = { status: "unknown", access: null };
const mockRefreshAccessNow = jest.fn();
jest.mock("../attendance/me/attendanceAccessStore", () => ({
  useAttendanceAccess: () => mockAccessSnapshot,
  refreshAttendanceAccessNow: (...args: unknown[]) =>
    mockRefreshAccessNow(...args),
  refreshAttendanceAccessOnFocus: jest.fn(),
}));

const mockSummaryHook = {
  state: { summary: null, isLoading: false, error: null, isStale: false },
  refresh: jest.fn(),
  refreshNow: jest.fn(() => Promise.resolve()),
};
jest.mock("../attendance/me/useAttendanceSummary", () => ({
  useAttendanceSummary: () => mockSummaryHook,
}));

jest.mock("../attendance/today/PunchSection", () => ({
  PunchSection: (props: Record<string, unknown>) => {
    mockLastPunchProps = props;
    const React = require("react");
    const { Text } = require("react-native");
    return React.createElement(Text, null, "PUNCH-STUB");
  },
}));

let mockLastPunchProps: Record<string, unknown> | null = null;

jest.mock("../../hooks", () => ({
  useNow: () => mockUseNow(),
}));
const mockUseNow = jest.fn(() => 0);

import TodayScreen from "./TodayScreen";
import { EmptyState } from "../../components/ui";
import type { ApiJob } from "../jobs/types";

type Renderer = ReactTestRenderer.ReactTestRenderer;

async function mountScreen(): Promise<Renderer> {
  let renderer!: Renderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(React.createElement(TodayScreen));
  });
  return renderer;
}

/** The rendered text joined — the badge pill is a Text, so it shows here. */
function renderedText(renderer: Renderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((t) => String(t.props.children))
    .join("\n");
}

beforeEach(() => {
  mockJobsStore = {
    today: [],
    isLoadingToday: false,
    errorToday: null,
    hasLoadedToday: true,
    refreshToday: jest.fn().mockResolvedValue(undefined),
  };
  mockUnreadCount = null;
});

afterEach(() => {
  jest.clearAllMocks();
});

it("the bell navigates to the shared Notifications route", async () => {
  const renderer = await mountScreen();

  await act(async () => {
    renderer.root.findAllByProps({ label: "Notifications" })[0].props.onPress();
  });
  expect(mockNavigation.navigate).toHaveBeenCalledWith("Notifications");
});

it("focus loads today and the badge, both unforced (the stores throttle)", async () => {
  await mountScreen();
  expect(mockLoadToday).toHaveBeenCalledWith();
  expect(mockLoadUnreadCount).toHaveBeenCalledWith();
});

it("the badge hides with no unread count (0 or null) — no pill, no lie", async () => {
  mockUnreadCount = null;
  const unloaded = await mountScreen();
  expect(
    unloaded.root
      .findAllByProps({ label: "Notifications" })[0]
      .findAllByType(Text)
  ).toHaveLength(0);

  mockUnreadCount = 0;
  const zero = await mountScreen();
  expect(
    zero.root.findAllByProps({ label: "Notifications" })[0].findAllByType(Text)
  ).toHaveLength(0);
});

it("the badge shows the unread count, capped at 99+ (the shared bell's own vocabulary)", async () => {
  mockUnreadCount = 3;
  const few = await mountScreen();
  expect(renderedText(few)).toContain("3");

  mockUnreadCount = 120;
  const many = await mountScreen();
  expect(renderedText(many)).toContain("99+");
});

it("an empty day still renders the empty state (the bell changes nothing else)", async () => {
  const renderer = await mountScreen();
  expect(renderer.root.findByType(EmptyState).props.title).toBe(
    "No jobs assigned yet"
  );
});

it("the empty-day VARIANT follows attendance access (owner call 2026-11-10): active → compact, off → big", async () => {
  // Attendance ON: the compact one-row card — no dashed well, no EmptyState.
  mockAccessSnapshot = {
    status: "ready",
    access: { attendanceAccess: "active" },
  };
  const compact = await mountScreen();
  const compactText = renderedText(compact);
  expect(compactText).toContain("No visits scheduled today");
  expect(compactText).toContain("Refresh");
  expect(() => compact.root.findByType(EmptyState)).toThrow();

  // Attendance OFF: the big dashed-well card is the employee's whole day.
  mockAccessSnapshot = {
    status: "ready",
    access: { attendanceAccess: "none" },
  };
  const big = await mountScreen();
  expect(big.root.findByType(EmptyState).props.title).toBe(
    "No jobs assigned yet"
  );
  expect(() => big.root.findByType(EmptyState)).not.toThrow();
});

describe("the empty-day gutter (Sally pass 2026-11-20)", () => {
  // The list's contentContainerStyle composes listContent (+ the zero-pad
  // posture for the BIG well alone). A `padding: 0` entry on a COMPACT day
  // is what full-bled the punch circle and the fence verdict card — the
  // pink "Too far from…" card touched both screen edges.
  function listPaddingPosture(
    renderer: ReactTestRenderer.ReactTestRenderer
  ): "gutter" | "zero-pad" {
    const list = renderer.root.findAllByType(SectionList)[0];
    const ccs = (list.props.contentContainerStyle ?? []) as Record<
      string,
      unknown
    >[];
    const flat = Array.isArray(ccs) ? ccs : [ccs];
    return flat.some((s) => s && typeof s === "object" && s.padding === 0)
      ? "zero-pad"
      : "gutter";
  }

  it("a COMPACT empty day keeps the list gutter — the punch zone stays aligned with the cards", async () => {
    mockAccessSnapshot = {
      status: "ready",
      access: { attendanceAccess: "active" },
    };
    const renderer = await mountScreen();
    expect(listPaddingPosture(renderer)).toBe("gutter");
  });

  it("only the BIG empty well (attendance off) drops the list padding — its EmptyState self-insets", async () => {
    mockAccessSnapshot = {
      status: "ready",
      access: { attendanceAccess: "none" },
    };
    const renderer = await mountScreen();
    expect(listPaddingPosture(renderer)).toBe("zero-pad");
  });
});

// The urgency rail's caller-side wiring — the card and hook tests never
// mount this screen, so deleting the `urgencyNow={now}` pass-through would
// silently strip every rail off the technician's primary tab (the
// TodaysJobsSection.urgency idiom, 2026-10-24 review).
function techJob(minutesUntilStart: number): ApiJob {
  const now = Date.now();
  return {
    id: "job-1",
    jobNumber: "JB-2026-0042",
    tenantId: "tenant-1",
    customerId: "cust-1",
    technicianId: "tech-1",
    serviceLocation: "Home",
    skill: { id: "skill-1", name: "AC service" },
    scheduledStart: new Date(now + minutesUntilStart * 60_000).toISOString(),
    scheduledEnd: null,
    status: "scheduled",
    completedAt: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  };
}

function railCount(root: ReactTestRenderer.ReactTestInstance): number {
  const found: unknown[] = [];
  root.findAll((node) => {
    const style = (node.props as { style?: unknown }).style;
    const flat = Array.isArray(style) ? style : [style];
    for (const s of flat) {
      if (s && typeof s === "object" && "borderLeftWidth" in s) {
        found.push(s);
      }
    }
    return false;
  });
  return found.length;
}

it("feeds the screen clock to the urgency rails (deleting the pass-through strips them)", async () => {
  mockUseNow.mockReturnValue(Date.now());
  mockJobsStore = {
    today: [techJob(30)],
    isLoadingToday: false,
    errorToday: null,
    hasLoadedToday: true,
    refreshToday: jest.fn().mockResolvedValue(undefined),
  };
  const renderer = await mountScreen();
  expect(railCount(renderer.root)).toBeGreaterThan(0);
});

describe("the 20-3 punch hosting gate", () => {
  it("access active → the punch section mounts ABOVE the job list; the summary hook is enabled", async () => {
    mockAccessSnapshot = {
      status: "ready",
      access: { attendanceAccess: "active" },
    };
    const renderer = await mountScreen();
    expect(renderedText(renderer)).toContain("PUNCH-STUB");
    expect(mockSummaryHook.refresh).not.toHaveBeenCalled(); // focus loads ride the store, not the summary hook
  });

  it.each(["none", "upcoming", "history_only"] as const)(
    "access %s → no punch section (nothing new for employees without active access)",
    async (state) => {
      mockAccessSnapshot = {
        status: "ready",
        access: { attendanceAccess: state },
      };
      const renderer = await mountScreen();
      expect(renderedText(renderer)).not.toContain("PUNCH-STUB");
    }
  );

  it("a failed first load shows the connection state, and Try again reloads profile AND today", async () => {
    mockJobsStore = {
      ...mockJobsStore,
      errorToday: "Could not reach the server.",
      hasLoadedToday: false,
    };
    const renderer = await mountScreen();

    expect(renderedText(renderer)).toContain(
      "We could not load today's details."
    );

    const retry = renderer.root
      .findAll(
        (n) =>
          typeof n.type === "function" && typeof n.props.onPress === "function"
      )
      .find((n) =>
        n.findAllByType(Text).some((t) => t.props.children === "Try again")
      );
    expect(retry).toBeDefined();

    await act(async () => {
      retry?.props.onPress();
    });

    // The profile seeds the module map, so a boot that could not reach the
    // server must refetch it too — forced past the focus TTL.
    expect(mockLoadMyProfile).toHaveBeenCalledWith({ force: true });
    expect(mockJobsStore.refreshToday).toHaveBeenCalled();
  });

  it("access unknown (fetch in flight/failed) → no punch section", async () => {
    mockAccessSnapshot = { status: "unknown", access: null };
    const renderer = await mountScreen();
    expect(renderedText(renderer)).not.toContain("PUNCH-STUB");
  });

  it("a pull refreshes ALL the truths — jobs, the punch summary AND a fresh fence probe", async () => {
    mockAccessSnapshot = {
      status: "ready",
      access: { attendanceAccess: "active" },
    };
    const renderer = await mountScreen();
    mockLastPunchProps = null;
    await act(async () => {
      renderer.root.findByProps({ testID: "today-refresh" }).props.onRefresh();
    });
    expect(mockJobsStore.refreshToday).toHaveBeenCalled();
    expect(mockSummaryHook.refreshNow).toHaveBeenCalled();
    expect(mockLastPunchProps).not.toBeNull();
    expect(mockLastPunchProps!.refreshTick).toBe(1);
  });
});

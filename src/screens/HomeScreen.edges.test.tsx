/**
 * HomeScreen states/branches not covered by the main suite: loading and
 * empty/error account views, stale-error banner with dismiss, nameless
 * greeting, quick-action navigation (New job / Add customer / Add employee),
 * dashboard tile + pending-summary deep links, and the push-card clearance
 * on both Home branches.
 */
const mockNavigate = jest.fn();
const mockDismissError = jest.fn();
const mockRefresh = jest.fn().mockResolvedValue(undefined);

const mockProfileState: {
  profile: Record<string, unknown> | null;
  isLoading: boolean;
  error: string | null;
} = { profile: null, isLoading: false, error: null };

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock("../features/profile", () => ({
  useMyProfile: () => ({
    profile: mockProfileState.profile,
    isLoading: mockProfileState.isLoading,
    error: mockProfileState.error,
    refresh: mockRefresh,
    dismissError: mockDismissError,
    clear: jest.fn(),
  }),
  firstName: (name: string | null) =>
    typeof name === "string" && name ? name.split(" ")[0] : null,
  loadMyProfile: jest.fn().mockResolvedValue(undefined),
}));

const mockPulse: { value: unknown } = { value: { status: "error" } };
jest.mock("../features/home/useTodayPulse", () => ({
  useTodayPulse: () => mockPulse.value,
}));

jest.mock("../features/notifications", () => ({
  useNotifications: () => ({
    unreadCount: null,
    loadUnreadCount: jest.fn().mockResolvedValue(undefined),
  }),
}));

jest.mock("../features/auth/useRole", () => ({
  ...jest.requireActual("../features/auth/useRole"),
  useCanWrite: () => true,
  useSessionRole: () => "company_admin",
}));

import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ActivityIndicator, StyleSheet, Text } from "react-native";
import { InlineError } from "../components/ui";
import { jobReportService } from "../services";
import { PUSH_CARD_CLEARANCE } from "../features/push/PushEnableCard";
import HomeScreen from "./HomeScreen";

const ownerReportSpy = jest.spyOn(jobReportService, "ownerReport");

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function ownerProfile(overrides: Record<string, unknown> = {}) {
  return {
    id: "owner-1",
    name: "Ashish",
    role: "company_admin",
    countryCode: "+91",
    phoneNumber: "9000000000",
    status: "active",
    tenant: { id: "t1", companyName: "Acme Services" },
    technicianCount: 0,
    customers: { data: [], nextCursor: null, hasMore: false },
    jobs: { data: [], nextCursor: null, hasMore: false },
    jobCounts: {
      today: 0,
      upcoming: 0,
      overdue: 0,
      completed: 0,
      cancelled: 0,
    },
    ...overrides,
  };
}

function renderScreen() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <HomeScreen
        navigation={{ navigate: mockNavigate } as never}
        route={{} as never}
      />
    );
  });
  mounted.push(renderer);
  return renderer;
}

function texts(renderer: ReactTestRenderer.ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""))
    .filter(Boolean);
}

function pressableByText(
  renderer: ReactTestRenderer.ReactTestRenderer,
  label: string
) {
  const leaf = renderer.root.findAll(
    (n) => n.type === Text && n.props.children === label
  )[0];
  if (!leaf) throw new Error(`missing text ${label}`);
  let node: ReactTestRenderer.ReactTestInstance | null = leaf;
  while (node && typeof node.props.onPress !== "function") node = node.parent;
  if (!node) throw new Error(`no pressable for ${label}`);
  return node;
}

function pushVisible(renderer: ReactTestRenderer.ReactTestRenderer) {
  const node = renderer.root
    .findAll((n) => typeof n.props.onVisibleChange === "function")
    .find(Boolean);
  if (!node) throw new Error("no PushEnableCard");
  return node;
}

function hasClearance(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root
    .findAll((n) => n.props.style || n.props.contentContainerStyle)
    .some((n) => {
      for (const raw of [n.props.style, n.props.contentContainerStyle]) {
        if (!raw) continue;
        const flat = StyleSheet.flatten(raw) as Record<string, unknown>;
        if (flat && flat.paddingBottom === PUSH_CARD_CLEARANCE) return true;
      }
      return false;
    });
}

beforeEach(() => {
  jest.clearAllMocks();
  ownerReportSpy.mockResolvedValue({
    range: { from: "2026-10-01", to: "2026-10-30" },
    headline: {
      employeeCreated: 4,
      employeeApproved: 2,
      employeeAutoApproved: 1,
      ownerCreated: 3,
    },
    pending: 2,
  } as never);
  mockProfileState.profile = ownerProfile();
  mockProfileState.isLoading = false;
  mockProfileState.error = null;
  mockPulse.value = { status: "error" };
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

describe("HomeScreen loading and error gates", () => {
  it("shows a spinner while the account loads", () => {
    mockProfileState.isLoading = true;
    mockProfileState.profile = null;
    const renderer = renderScreen();
    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
    expect(texts(renderer)).not.toContain("Today's jobs");
  });

  it("shows the fallback description when no profile and no error message exist", () => {
    mockProfileState.profile = null;
    mockProfileState.error = null;
    const renderer = renderScreen();
    const shown = texts(renderer);
    expect(shown).toContain("Couldn't load your account");
    expect(shown).toContain("Something went wrong. Please try again.");
  });

  it("shows the real error description and retries on the CTA", () => {
    mockProfileState.profile = null;
    mockProfileState.error = "Network offline";
    const renderer = renderScreen();
    expect(texts(renderer)).toContain("Network offline");
    act(() => {
      pressableByText(renderer, "Try again").props.onPress();
    });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("shows a dismissible stale-error banner when a profile is present", () => {
    mockProfileState.profile = ownerProfile();
    mockProfileState.error = "Refresh failed";
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(
        <HomeScreen
          navigation={{ navigate: mockNavigate } as never}
          route={{} as never}
        />
      );
    });
    mounted.push(renderer);
    const banner = renderer.root.findByType(InlineError);
    expect(banner.props.message).toBe("Refresh failed");
    act(() => {
      banner.props.onDismiss();
    });
    expect(mockDismissError).toHaveBeenCalledTimes(1);
  });
});

describe("HomeScreen greeting name edge", () => {
  it("greets without a name when the profile has none", () => {
    mockProfileState.profile = ownerProfile({ name: null });
    const renderer = renderScreen();
    const greeting = texts(renderer).find((s) => s.startsWith("Good "))!;
    expect(greeting).not.toContain(",");
  });
});

describe("HomeScreen quick actions", () => {
  beforeEach(() => {
    mockProfileState.profile = ownerProfile({ technicianCount: 1 });
  });

  it("New job, Add customer and Add employee each navigate to their route", () => {
    const renderer = renderScreen();
    act(() => {
      pressableByText(renderer, "New job").props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("NewJob");

    act(() => {
      pressableByText(renderer, "Add customer").props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("AddCustomer", {
      returnRouteName: "Home",
    });

    act(() => {
      pressableByText(renderer, "Add employee").props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("Technicians", {
      autoOpenAdd: true,
    });
  });

  it("applies the push-card bottom clearance once the prompt is visible (first-run branch)", () => {
    const renderer = renderScreen();
    expect(hasClearance(renderer)).toBe(false);
    act(() => {
      pushVisible(renderer).props.onVisibleChange(true);
    });
    expect(hasClearance(renderer)).toBe(true);
  });
});

describe("HomeScreen established dashboard wiring", () => {
  beforeEach(() => {
    mockProfileState.profile = ownerProfile({
      technicianCount: 2,
      jobCounts: {
        today: 2,
        upcoming: 3,
        overdue: 0,
        completed: 5,
        cancelled: 0,
      },
    });
  });

  it("applies the push-card clearance on the established dashboard too", () => {
    const renderer = renderScreen();
    act(() => {
      pushVisible(renderer).props.onVisibleChange(true);
    });
    expect(hasClearance(renderer)).toBe(true);
  });

  it("stat tiles deep-link Jobs to their scope", () => {
    const renderer = renderScreen();
    const tile = (label: string) =>
      renderer.root.findAll(
        (n) =>
          n.props.accessibilityRole === "button" &&
          typeof n.props.onPress === "function" &&
          n.props.accessibilityLabel === label
      )[0];
    act(() => tile("Today 2").props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith("Jobs", { scope: "today" });
    act(() => tile("Upcoming 3").props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith("Jobs", { scope: "upcoming" });
  });

  it("the pending-approval summary deep-links to Jobs pending", async () => {
    const renderer = renderScreen();
    await act(async () => {
      await Promise.resolve();
    });
    const pending = renderer.root
      .findAll(
        (n) =>
          typeof n.props.onPress === "function" &&
          n.props.accessibilityLabel === "2 jobs waiting for your approval"
      )
      .find(Boolean);
    expect(pending).toBeDefined();
    act(() => {
      pending!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("Jobs", { scope: "pending" });
  });
});

/**
 * MoreScreen edge states the main suite does not exercise: the loading gate,
 * tab-root back navigation (pop vs MainTabs), the My-work rows wiring,
 * singular/plural accessible counts, the Your-team navigation target, and
 * closing the delete-account dialog through its onClose path.
 */
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockCanGoBack = true;

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

let mockSession: { role: string; isOwner: boolean | null } = {
  role: "viewer",
  isOwner: false,
};
jest.mock("../auth", () => ({
  useAuth: () => ({ reset: jest.fn(), session: mockSession }),
  useCanWrite: () => true,
}));

let mockProfileResult: {
  profile: Record<string, unknown> | null;
  isLoading: boolean;
};
jest.mock("../profile", () => ({
  useMyProfile: () => mockProfileResult,
  formatRole: () => "Admin",
  formatPhone: () => "+91 90000 00000",
}));

jest.mock("../notifications", () => ({
  useNotifications: () => ({ unreadCount: null }),
  loadUnreadCount: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../customers", () => ({
  useCustomers: () => ({ count: 1, hasLoaded: true }),
  loadCustomers: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../../services", () => ({
  runAllResets: jest.fn(),
  accountDeletionApi: { requestAccountDeletion: jest.fn() },
}));
jest.mock("../../services/authToken", () => ({ clearAuthToken: jest.fn() }));
jest.mock("../../utils/linking", () => ({ openWebPage: jest.fn() }));

import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ActivityIndicator, Text } from "react-native";
import { SettingsRow } from "../../components/SettingsRow";
import { DeleteAccountConfirm } from "./components/DeleteAccountConfirm";
import MoreScreen from "./MoreScreen";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function baseProfile(overrides: Record<string, unknown> = {}) {
  return {
    name: "Ashish",
    role: "manager",
    countryCode: "+91",
    phoneNumber: "9000000000",
    technicianCount: 1,
    team: { headcount: 2 },
    attendance: null,
    ...overrides,
  };
}

function renderScreen() {
  const navigation = {
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: () => mockCanGoBack,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <MoreScreen navigation={navigation as never} route={{} as never} />
    );
  });
  mounted.push(renderer);
  return renderer.root;
}

function row(
  root: ReactTestRenderer.ReactTestInstance,
  title: string
): ReactTestRenderer.ReactTestInstance | undefined {
  return root.findAllByType(SettingsRow).find((r) => r.props.title === title);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanGoBack = true;
  mockSession = { role: "viewer", isOwner: false };
  mockProfileResult = { profile: baseProfile(), isLoading: false };
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

describe("MoreScreen loading gate", () => {
  it("shows only a spinner while the profile is loading", () => {
    mockProfileResult = { profile: null, isLoading: true };
    const root = renderScreen();
    expect(root.findAllByType(ActivityIndicator).length).toBeGreaterThan(0);
    expect(
      root.findAllByType(Text).some((t) => t.props.children === "Account")
    ).toBe(false);
  });

  it("also holds the loading screen when profile is still null after loading", () => {
    mockProfileResult = { profile: null, isLoading: false };
    const root = renderScreen();
    expect(root.findAllByType(ActivityIndicator).length).toBeGreaterThan(0);
    expect(root.findAllByType(SettingsRow)).toHaveLength(0);
  });
});

describe("MoreScreen tab-root back navigation", () => {
  it("pops when navigation can go back", () => {
    const root = renderScreen();
    const back = root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => back.props.onPress());
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("resets to MainTabs at the root so the owner is never stranded", () => {
    mockCanGoBack = false;
    const root = renderScreen();
    const back = root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => back.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith("MainTabs");
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});

describe("MoreScreen profile and count edges", () => {
  it("names the profile card generically when profile.name is null", () => {
    mockProfileResult = {
      profile: baseProfile({ name: null }),
      isLoading: false,
    };
    const root = renderScreen();
    const card = root.findAll(
      (n) =>
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith("Edit profile")
    )[0];
    expect(card.props.accessibilityLabel).toContain("your profile");
  });

  it("missing technicianCount falls back to 0; singular counts read naturally", () => {
    mockProfileResult = {
      profile: baseProfile({ technicianCount: undefined }),
      isLoading: false,
    };
    const root = renderScreen();
    expect(row(root, "Employees")!.props.trailingText).toBe("0");
    expect(row(root, "Employees")!.props.accessibilityLabel).toBe(
      "Employees, 0 employees"
    );
    expect(row(root, "Customers")!.props.accessibilityLabel).toBe(
      "Customers, 1 customer"
    );
  });

  it("pending leave badges and labels follow singular vs plural and clear at zero", () => {
    mockProfileResult = {
      profile: baseProfile({
        attendance: { attendanceEnabled: true, pendingLeaveRequests: 1 },
      }),
      isLoading: false,
    };
    let root = renderScreen();
    expect(row(root, "Leave")!.props.accessibilityLabel).toBe(
      "Leave, 1 request to review"
    );
    expect(row(root, "Leave")!.props.trailingBadge).toEqual({
      text: "1 to review",
      tone: "warning",
    });

    mockProfileResult = {
      profile: baseProfile({
        attendance: { attendanceEnabled: true, pendingLeaveRequests: 3 },
      }),
      isLoading: false,
    };
    root = renderScreen();
    expect(row(root, "Leave")!.props.accessibilityLabel).toBe(
      "Leave, 3 requests to review"
    );

    mockProfileResult = { profile: baseProfile(), isLoading: false };
    root = renderScreen();
    expect(row(root, "Leave")!.props.accessibilityLabel).toBe("Leave");
  });

  it("navigates to YourTeam when the row is pressed", () => {
    const root = renderScreen();
    const teamRow = row(root, "Your team");
    expect(teamRow).toBeDefined();
    act(() => {
      teamRow!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("YourTeam");
  });

  it("wires My attendance and My payslips through the shared navigation", () => {
    const root = renderScreen();
    for (const [title, route] of [
      ["My attendance", "MyAttendance"],
      ["My payslips", "MyPayslips"],
    ] as const) {
      const r = row(root, title);
      expect(r).toBeDefined();
      act(() => {
        r!.props.onPress();
      });
      expect(mockNavigate).toHaveBeenCalledWith(route);
    }
  });

  it("closing the delete-account dialog resets its open state", () => {
    const root = renderScreen();
    act(() => {
      root
        .findByProps({ accessibilityLabel: "Delete account" })
        .props.onPress();
    });
    const confirmation = root.findByType(DeleteAccountConfirm);
    expect(confirmation.props.visible).toBe(true);
    act(() => {
      confirmation.props.onClose();
    });
    expect(root.findByType(DeleteAccountConfirm).props.visible).toBe(false);
  });
});

/**
 * MoreScreen — the account card is the Edit profile affordance. The 2026-11
 * redesign dropped the old pencil button on the account row and made the
 * whole card pressable, so this pins the replacement contract: the card
 * still carries an "Edit profile…" label and still navigates. The row and
 * store contracts live in src/features/more/MoreScreen.test.tsx.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => false),
};

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
  // The tiles' shared-store focus refresh (Notifications + Customers) is the
  // tile tests' job (src/features/more/MoreScreen.test.tsx) — inert here.
  useFocusEffect: jest.fn(),
}));

jest.mock("../src/features/auth", () => ({
  useAuth: () => ({ reset: jest.fn() }),
  useCanWrite: () => true,
}));

jest.mock("../src/features/customers", () => ({
  useCustomers: () => ({ count: 0, hasLoaded: true, clear: jest.fn() }),
  loadCustomers: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../src/features/notifications", () => ({
  useNotifications: () => ({ unreadCount: null }),
  loadUnreadCount: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../src/features/technicians", () => ({
  useTechnicians: () => ({ clear: jest.fn() }),
}));

jest.mock("../src/features/jobs", () => ({
  clearJobs: jest.fn(),
}));

jest.mock("../src/features/profile", () => ({
  useMyProfile: jest.fn(),
  formatPhone: jest.fn(() => "+91 90000 00000"),
  formatRole: jest.fn(() => "Admin"),
  EditNameSheet: jest.fn(() => null),
}));

import MoreScreen from "../src/features/more/MoreScreen";
import { EditNameSheet, useMyProfile } from "../src/features/profile";
import type { MyProfile } from "../src/services";

const useMyProfileMock = useMyProfile as jest.Mock;
const EditNameSheetMock = EditNameSheet as jest.Mock;

/** A completed-setup owner profile, exactly the shape `/users/me` returns. */
function makeProfile(overrides: Partial<MyProfile> = {}): MyProfile {
  return {
    id: "u-1",
    name: "Kumar Selvan",
    countryCode: "+91",
    phoneNumber: "9000000000",
    status: "active",
    role: "company_admin",
    tenant: {
      id: "t-1",
      companyName: "Fenzit Services",
      gstin: null,
      address: null,
      stateCode: "TN",
      upiVpa: null,
    },
    technicians: [],
    technicianCount: 2,
    customers: { data: [], nextCursor: null, hasMore: false },
    jobs: { data: [], nextCursor: null, hasMore: false },
    jobCounts: {
      today: 1,
      upcoming: 2,
      overdue: 0,
      completed: 3,
      cancelled: 1,
    },
    ...overrides,
  };
}

/** Latest props the mocked sheet was last rendered with. */
function lastSheetProps(): { visible: boolean; currentName: string | null } {
  const calls = EditNameSheetMock.mock.calls;
  const last = calls[calls.length - 1][0] as {
    visible: boolean;
    currentName: string | null;
  };
  return last;
}

async function mountScreen(): Promise<ReactTestRenderer> {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      React.createElement(MoreScreen, { navigation: mockNavigation } as never)
    );
  });
  return renderer;
}

beforeEach(() => {
  jest.clearAllMocks();
});

it("the account card opens the Edit profile page", async () => {
  useMyProfileMock.mockReturnValue({
    profile: makeProfile(),
    isLoading: false,
    error: null,
    refresh: jest.fn(),
    dismissError: jest.fn(),
    clear: jest.fn(),
  });

  const renderer = await mountScreen();

  // The card itself is the affordance — the label leads with "Edit profile"
  // and carries who the profile belongs to (a bare label would read as an
  // anonymous action on a screen that can hold a team).
  const card = renderer.root.find(
    (node) =>
      typeof node.props.accessibilityLabel === "string" &&
      node.props.accessibilityLabel.startsWith("Edit profile") &&
      typeof node.props.onPress === "function"
  );
  expect(card.props.accessibilityLabel).toBe(
    "Edit profile, Kumar Selvan, Admin"
  );
  await act(async () => {
    card.props.onPress();
  });

  expect(mockNavigation.navigate).toHaveBeenCalledWith("EditProfile");

  await act(async () => {
    renderer.unmount();
  });
});

/**
 * MoreScreen — the compact Account tab. Pins the row contracts the screen
 * owns: live trailing state only where a store already has it (employees,
 * customers, unread, leave), the grouped rows' routes, the viewer posture,
 * the legal links, and the logout/delete flows (unchanged behaviour).
 *
 * The stores themselves are mocked — their internals are their own tests'
 * job.
 */
const mockNavigate = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

// Company admin by default; a viewer where a test flips `mockCanWrite`.
let mockCanWrite = true;
jest.mock("../auth", () => ({
  useAuth: () => ({ reset: jest.fn() }),
  useCanWrite: () => mockCanWrite,
}));

// The profile the store reports. `mockTeam` flips `hasTeam` for the manager
// row; `mockAttendance` drives the Leave badge.
let mockRole = "company_admin";
let mockTechnicianCount = 200;
let mockAttendance: {
  attendanceEnabled: boolean;
  pendingLeaveRequests?: number;
} | null = null;
let mockTeam: { headcount: number } | undefined;
jest.mock("../profile", () => ({
  useMyProfile: () => ({
    profile: {
      name: "Ashish",
      role: mockRole,
      countryCode: "+91",
      phoneNumber: "9000000000",
      technicianCount: mockTechnicianCount,
      attendance: mockAttendance,
      team: mockTeam,
    },
    isLoading: false,
  }),
  EditNameSheet: () => null,
  formatRole: () => "Admin",
  formatPhone: () => "+91 90000 00000",
}));

jest.mock("../notifications", () => ({
  useNotifications: jest.fn(),
  loadUnreadCount: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../customers", () => ({
  useCustomers: jest.fn(),
  loadCustomers: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../../services", () => ({
  runAllResets: jest.fn(),
  accountDeletionApi: { requestAccountDeletion: jest.fn() },
}));

jest.mock("../../services/authToken", () => ({
  clearAuthToken: jest.fn(),
}));

jest.mock("../../utils/linking", () => ({
  openWebPage: jest.fn(),
}));

// Device facts are static, so the pair is driven through these two readers.
// This replaces jest.setup's device-info mock for the suite and must mirror
// its shape exactly (all three readers), or an added reader defaults to
// undefined here alone. The native version is deliberately NOT package.json's
// version: the healthy-path assertion has to prove the native read wins.
let mockDeviceVersion = () => "9.9.9";
let mockDeviceBuild = () => "10000";
jest.mock("react-native-device-info", () => ({
  __esModule: true,
  getVersion: () => mockDeviceVersion(),
  getBuildNumber: () => mockDeviceBuild(),
  getModel: () => "Pixel 6",
}));

import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Card, ConfirmDialog } from "../../components/ui";
import { SettingsRow } from "../../components/SettingsRow";
import { PRIVACY_POLICY_URL, TERMS_URL } from "../../config";
import { loadCustomers, useCustomers } from "../customers";
import { loadUnreadCount, useNotifications } from "../notifications";
import { accountDeletionApi, runAllResets } from "../../services";
import { clearAuthToken } from "../../services/authToken";
import { openWebPage } from "../../utils/linking";
import pkg from "../../../package.json";
import MoreScreen from "./MoreScreen";

/** The ConfirmDialogs currently PRESENTED in the tree — a Modal keeps its
 *  children composed while invisible, so presence reads props.visible,
 *  never element existence. */
function dialogsUp(root: ReactTestRenderer.ReactTestRenderer["root"]) {
  return root
    .findAllByType(ConfirmDialog)
    .filter((d) => d.props.visible === true);
}

const useNotificationsMock = useNotifications as jest.Mock;
const useCustomersMock = useCustomers as jest.Mock;
const useFocusEffectMock = useFocusEffect as jest.Mock;

function renderScreen() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <MoreScreen
        navigation={{ navigate: mockNavigate } as never}
        route={{} as never}
      />
    );
  });
  mounted.push(renderer);
  return renderer.root;
}

function row(root: ReactTestRenderer.ReactTestRenderer["root"], title: string) {
  return root.findAllByType(SettingsRow).find((r) => r.props.title === title);
}

import {
  resetAppModulesStoreForTests,
  seedModulesFromProfile,
} from "../appModules/visibilityStore";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  resetAppModulesStoreForTests();
});

beforeEach(() => {
  jest.clearAllMocks();
  mockCanWrite = true;
  mockRole = "company_admin";
  mockTechnicianCount = 200;
  mockAttendance = null;
  mockTeam = undefined;
  useNotificationsMock.mockReturnValue({ unreadCount: null });
  useCustomersMock.mockReturnValue({ count: 0, hasLoaded: true });
  mockDeviceVersion = () => "9.9.9";
  mockDeviceBuild = () => "10000";
});

describe("MoreScreen trailing state", () => {
  it("shows the employee count from the profile mirror", () => {
    expect(row(renderScreen(), "Employees")?.props.trailingText).toBe("200");
  });

  it("distinguishes a loading customers store from zero customers", () => {
    useCustomersMock.mockReturnValue({ count: 0, hasLoaded: false });
    expect(
      row(renderScreen(), "Customers")?.props.trailingText
    ).toBeUndefined();

    useCustomersMock.mockReturnValue({ count: 2, hasLoaded: true });
    expect(row(renderScreen(), "Customers")?.props.trailingText).toBe("2");
  });

  it("shows the unread count as a red badge only when there is one", () => {
    useNotificationsMock.mockReturnValue({ unreadCount: 3 });
    expect(row(renderScreen(), "Notifications")?.props.trailingBadge).toEqual({
      text: "3",
      tone: "danger",
    });

    useNotificationsMock.mockReturnValue({ unreadCount: 0 });
    expect(
      row(renderScreen(), "Notifications")?.props.trailingBadge
    ).toBeUndefined();

    useNotificationsMock.mockReturnValue({ unreadCount: null });
    expect(
      row(renderScreen(), "Notifications")?.props.trailingBadge
    ).toBeUndefined();
  });

  it("shows the owner’s pending leave count only when attendance is on", () => {
    mockAttendance = { attendanceEnabled: true, pendingLeaveRequests: 2 };
    expect(row(renderScreen(), "Leave")?.props.trailingBadge).toEqual({
      text: "2 to review",
      tone: "warning",
    });

    mockAttendance = { attendanceEnabled: false, pendingLeaveRequests: 2 };
    expect(row(renderScreen(), "Leave")?.props.trailingBadge).toBeUndefined();

    mockAttendance = { attendanceEnabled: true, pendingLeaveRequests: 0 };
    expect(row(renderScreen(), "Leave")?.props.trailingBadge).toBeUndefined();
  });
});

describe("MoreScreen — the install identity", () => {
  /** Every caption on the Account floor that names the version. Exactly one
   *  is allowed: a second would mean the fact was duplicated on the screen. */
  function versionLines(root: ReactTestRenderer.ReactTestRenderer["root"]) {
    return root
      .findAllByType(Text)
      .filter(
        (t) =>
          typeof t.props.children === "string" &&
          t.props.children.startsWith("Version ")
      );
  }

  it("shows the installed version and build on the account floor", () => {
    const lines = versionLines(renderScreen());
    expect(lines).toHaveLength(1);
    expect(lines[0].props.children).toBe("Version 9.9.9 (10000)");
    expect(lines[0].props.accessibilityLabel).toBe(
      "App version 9.9.9, build 10000"
    );
  });

  it("falls back to the bundled version when the native read fails", () => {
    // The support question is "which app am I on" — a broken native module
    // must never blank the answer.
    mockDeviceVersion = () => {
      throw new Error("native module missing");
    };
    expect(versionLines(renderScreen())[0].props.children).toBe(
      `Version ${pkg.version} (10000)`
    );
  });

  it("drops the build parenthetical when the build is unknown", () => {
    // installedAppBuild() reports '0' when it cannot answer; "(0)" reads as
    // a real build number to a user, so the line shows the version alone.
    mockDeviceBuild = () => {
      throw new Error("no build number");
    };
    expect(versionLines(renderScreen())[0].props.children).toBe(
      "Version 9.9.9"
    );
  });

  it("treats the 0 sentinel and a blank build as unknown", () => {
    mockDeviceBuild = () => "0";
    expect(versionLines(renderScreen())[0].props.children).toBe(
      "Version 9.9.9"
    );

    mockDeviceBuild = () => "  ";
    expect(versionLines(renderScreen())[0].props.children).toBe(
      "Version 9.9.9"
    );
  });
});

describe("MoreScreen wiring", () => {
  it("refreshes both shared stores on focus through the throttled loaders", () => {
    renderScreen();
    const focusCallback = useFocusEffectMock.mock.calls.at(
      -1
    )?.[0] as () => void;
    act(() => {
      focusCallback();
    });
    expect(loadUnreadCount).toHaveBeenCalled();
    expect(loadCustomers).toHaveBeenCalled();
  });

  it("navigates every row to its own route", () => {
    const root = renderScreen();
    for (const [title, route] of [
      ["Employees", "Technicians"],
      ["Customers", "Customers"],
      ["Attendance", "AttendanceHome"],
      ["Leave", "OwnerLeave"],
      ["Reports", "Reports"],
      ["Notifications", "Notifications"],
    ] as const) {
      act(() => {
        row(root, title)?.props.onPress();
      });
      expect(mockNavigate).toHaveBeenCalledWith(route);
    }
  });

  it("opens Edit profile from the whole profile card", () => {
    const root = renderScreen();
    const profileCard = root
      .findAllByType(Card)
      .find((c) =>
        String(c.props.accessibilityLabel ?? "").startsWith("Edit profile")
      );
    act(() => {
      profileCard?.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("EditProfile");
  });

  it("renders Your team only for a non-admin with reports", () => {
    mockRole = "manager";
    mockTeam = { headcount: 2 };
    expect(row(renderScreen(), "Your team")).toBeTruthy();

    mockRole = "company_admin";
    mockTeam = { headcount: 2 };
    expect(row(renderScreen(), "Your team")).toBeUndefined();
  });

  it("hides Your team when the owner turned that component off", () => {
    mockRole = "manager";
    mockTeam = { headcount: 2 };
    seedModulesFromProfile({ appModules: { your_team: false } });

    expect(row(renderScreen(), "Your team")).toBeUndefined();

    resetAppModulesStoreForTests();
    seedModulesFromProfile({ appModules: { your_team: true } });
    expect(row(renderScreen(), "Your team")).toBeTruthy();
  });

  it("logs out only through the ConfirmDialog, running the forced-logout flow after the confirm", () => {
    const root = renderScreen();
    const logoutRow = row(root, "Log out");

    act(() => {
      logoutRow?.props.onPress();
    });
    const dialog = dialogsUp(root)[0];
    expect(dialog.props.title).toBe("Log out");
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(runAllResets).not.toHaveBeenCalled();

    act(() => {
      dialog.props.onCancel();
    });
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(runAllResets).not.toHaveBeenCalled();
    expect(dialogsUp(root)).toHaveLength(0);

    act(() => {
      logoutRow?.props.onPress();
    });
    const confirm = dialogsUp(root)[0];
    act(() => {
      confirm.props.onConfirm();
    });
    expect(clearAuthToken).toHaveBeenCalled();
    expect(runAllResets).toHaveBeenCalled();
    expect(dialogsUp(root)).toHaveLength(0);
  });
});

describe("MoreScreen — a viewer (read-only)", () => {
  beforeEach(() => {
    mockCanWrite = false;
  });

  it("still reaches the same read surfaces", () => {
    const root = renderScreen();
    for (const expected of [
      "Employees",
      "Customers",
      "Reports",
      "Attendance",
      "Notifications",
      "Leave",
      "Log out",
    ]) {
      expect(row(root, expected)).toBeTruthy();
    }
  });

  it("never shows the owner’s pending leave badge", () => {
    mockAttendance = { attendanceEnabled: true, pendingLeaveRequests: 2 };
    expect(row(renderScreen(), "Leave")?.props.trailingBadge).toBeUndefined();
  });
});

describe("MoreScreen — the Play legal rows", () => {
  it("the privacy and terms rows open the configured fenzit.com pages", () => {
    const root = renderScreen();
    for (const [title, url] of [
      ["Privacy policy", PRIVACY_POLICY_URL],
      ["Terms of service", TERMS_URL],
    ] as const) {
      act(() => {
        row(root, title)?.props.onPress();
      });
      expect(openWebPage).toHaveBeenCalledWith(url);
    }
    expect(openWebPage).toHaveBeenCalledTimes(2);
  });
});

describe("MoreScreen — the delete-account flow (Play in-app path)", () => {
  function pressDeleteRow(root: ReactTestRenderer.ReactTestRenderer["root"]) {
    act(() => {
      root
        .findByProps({ accessibilityLabel: "Delete account" })
        .props.onPress();
    });
  }

  it("the admin sees the company-wipe consequences before anything is filed", () => {
    const root = renderScreen();
    pressDeleteRow(root);
    const dialog = dialogsUp(root)[0];
    expect(dialog.props.title).toBe("Delete your account?");
    expect(dialog.props.message).toContain("All of your company's data");
    expect(accountDeletionApi.requestAccountDeletion).not.toHaveBeenCalled();
  });

  it("an employee sees the personal-data copy, not the company wipe", () => {
    mockRole = "employee";
    const root = renderScreen();
    pressDeleteRow(root);
    const dialog = dialogsUp(root)[0];
    expect(dialog.props.message).toContain(
      "Your name, mobile number and sign-in details"
    );
    expect(dialog.props.message).not.toContain("All of your company's data");
  });

  it("a confirmed request files once, then runs the forced-logout flow", async () => {
    (
      accountDeletionApi.requestAccountDeletion as jest.Mock
    ).mockResolvedValueOnce({
      message: "ok",
    });
    const root = renderScreen();
    pressDeleteRow(root);
    act(() => {
      dialogsUp(root)[0].props.onConfirm();
    });
    await act(async () => {});
    expect(accountDeletionApi.requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(clearAuthToken).toHaveBeenCalled();
    expect(runAllResets).toHaveBeenCalled();
  });

  it("a failed request keeps the dialog up with the retry line and signs nobody out", async () => {
    (
      accountDeletionApi.requestAccountDeletion as jest.Mock
    ).mockRejectedValueOnce(new Error("offline"));
    const root = renderScreen();
    pressDeleteRow(root);
    act(() => {
      dialogsUp(root)[0].props.onConfirm();
    });
    await act(async () => {});
    const dialog = dialogsUp(root)[0];
    expect(dialogsUp(root)).toHaveLength(1);
    expect(dialog.props.message).toContain("We could not send your request");
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(runAllResets).not.toHaveBeenCalled();
  });
});

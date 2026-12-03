/**
 * ProfileScreen — the technician tab's contracts: the identity header and
 * the Play-mandated rows. The legal rows open the configured fenzit.com
 * pages, Delete account opens the shared role-specific dialog (an employee
 * gets the personal-data copy) and a confirmed request runs the shared
 * forced-logout flow. The profile store is mocked — its internals are its
 * own tests' job. These tests exist because the rows were originally added
 * only to the admin's More tab and this surface shipped without them.
 */
const mockReset = jest.fn();
import {
  resetAppModulesStoreForTests,
  seedModulesFromProfile,
} from "../appModules/visibilityStore";

jest.mock("../auth", () => ({
  useAuth: () => ({ reset: mockReset }),
}));

let mockRole = "employee";
// The failed-first-load case (the offline boot): profile null + an error, so
// the screen must explain and offer Retry instead of spinning forever.
let mockProfile: Record<string, unknown> | null = {
  name: "QA Technician",
  role: mockRole,
  status: "active",
  countryCode: "+91",
  phoneNumber: "9999900002",
};
let mockError: string | null = null;
let mockLoading = false;
const mockLoadMyProfile = jest.fn();
jest.mock("../profile", () => ({
  useMyProfile: () => ({
    profile: mockProfile,
    isLoading: mockLoading,
    error: mockError,
  }),
  loadMyProfile: (...args: unknown[]) => mockLoadMyProfile(...args),
  EditNameSheet: () => null,
  formatRole: () => "Employee",
  formatPhone: () => "+91 99999 00002",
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

// 2026-11-13 — the "My jobs" card is now an entry point (navigates to the
// TechMyJobs screen). This suite pins the identity + Play rows, not the
// card's destination, so useNavigation is mocked instead of mounting a
// NavigationContainer. MyJobsSummaryCard's own navigation contract is
// covered in my-jobs-summary-card.test.tsx.
const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { Text } from "react-native";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { ConfirmDialog } from "../../components/ui";
import { PRIVACY_POLICY_URL, TERMS_URL } from "../../config";
import { accountDeletionApi, runAllResets } from "../../services";
import { clearAuthToken } from "../../services/authToken";
import { openWebPage } from "../../utils/linking";
import ProfileScreen from "./ProfileScreen";

function dialogsUp(root: ReactTestRenderer.ReactTestRenderer["root"]) {
  return root
    .findAllByType(ConfirmDialog)
    .filter((d) => d.props.visible === true);
}

/** A row's visible texts — the action rows are Cards keyed by their label. */
function rowTexts(card: ReactTestInstance): string[] {
  return card
    .findAll((n) => n.type === Text)
    .map((t) => (typeof t.props.children === "string" ? t.props.children : ""))
    .filter(Boolean);
}

function pressRow(
  root: ReactTestRenderer.ReactTestRenderer["root"],
  label: string
) {
  const card = root
    .findAll(
      (n) =>
        typeof n.type === "function" && typeof n.props.onPress === "function"
    )
    .find((n) => rowTexts(n).includes(label));
  if (!card) throw new Error(`row not found: ${label}`);
  act(() => {
    card.props.onPress();
  });
}

/** Renders and flushes the summary card's fetch microtasks inside act —
 *  the card resolves `GET /job-reports/employee` on mount, and its state
 *  updates must land within the test's lifetime (React work leaking past
 *  teardown crashes the suite on this Node's partial `window`). */
async function renderScreen() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(<ProfileScreen />);
  });
  return renderer.root;
}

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
  mockRole = "employee";
  mockProfile = {
    name: "QA Technician",
    role: "employee",
    status: "active",
    countryCode: "+91",
    phoneNumber: "9999900002",
  };
  mockError = null;
  mockLoading = false;
});

describe("ProfileScreen — the owner's app-access switches", () => {
  const labels = (root: ReactTestRenderer.ReactTestRenderer["root"]) =>
    root
      .findAll((n) => typeof n.type === "function")
      .flatMap((n) => rowTexts(n));

  it("shows the Payslips and Your team rows when their components are on", async () => {
    mockProfile = { ...mockProfile, team: { headcount: 2 } };
    seedModulesFromProfile({ appModules: { payslips: true, your_team: true } });
    const root = await renderScreen();

    expect(labels(root)).toContain("Payslips");
    expect(labels(root)).toContain("Your team");
  });

  it("a component the owner turned off renders no row — no dead door", async () => {
    mockProfile = { ...mockProfile, team: { headcount: 2 } };
    seedModulesFromProfile({
      appModules: { payslips: false, your_team: false },
    });
    const root = await renderScreen();

    const visible = labels(root);
    expect(visible).not.toContain("Payslips");
    expect(visible).not.toContain("Your team");
    // The rest of the screen is untouched.
    expect(visible).toContain("Privacy policy");
  });
});

describe("ProfileScreen — identity + the Play rows", () => {
  it("shows the technician identity and all four rows", async () => {
    const root = await renderScreen();
    const labels = root
      .findAll((n) => n.type === Text && typeof n.props.children === "string")
      .map((t) => t.props.children as string);
    for (const expected of [
      "QA Technician",
      "Privacy policy",
      "Terms of service",
      "Delete account",
      "Log out",
    ]) {
      expect(labels).toContain(expected);
    }
  });

  it("the legal rows open the configured fenzit.com pages", async () => {
    const root = await renderScreen();
    pressRow(root, "Privacy policy");
    expect(openWebPage).toHaveBeenCalledWith(PRIVACY_POLICY_URL);
    pressRow(root, "Terms of service");
    expect(openWebPage).toHaveBeenCalledWith(TERMS_URL);
    expect(openWebPage).toHaveBeenCalledTimes(2);
  });

  it("Delete account opens the shared dialog with the employee consequences copy", async () => {
    const root = await renderScreen();
    pressRow(root, "Delete account");
    const dialog = dialogsUp(root)[0];
    expect(dialog.props.title).toBe("Delete your account?");
    expect(dialog.props.message).toContain(
      "Your name, mobile number and sign-in details"
    );
    expect(dialog.props.message).not.toContain("All of your company's data");
    expect(accountDeletionApi.requestAccountDeletion).not.toHaveBeenCalled();
  });

  it("a confirmed request files once, then runs the shared forced-logout flow", async () => {
    (
      accountDeletionApi.requestAccountDeletion as jest.Mock
    ).mockResolvedValueOnce({
      message: "ok",
    });
    const root = await renderScreen();
    pressRow(root, "Delete account");
    act(() => {
      dialogsUp(root)[0].props.onConfirm();
    });
    await act(async () => {});
    expect(accountDeletionApi.requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(clearAuthToken).toHaveBeenCalled();
    expect(runAllResets).toHaveBeenCalled();
    expect(mockReset).toHaveBeenCalled();
  });

  it("cancel runs nothing — the session stays intact", async () => {
    const root = await renderScreen();
    pressRow(root, "Delete account");
    act(() => {
      dialogsUp(root)[0].props.onCancel();
    });
    expect(accountDeletionApi.requestAccountDeletion).not.toHaveBeenCalled();
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(dialogsUp(root)).toHaveLength(0);
  });

  it("a failed first load shows the state, and Try again reloads the profile", async () => {
    mockProfile = null;
    mockError =
      "Could not reach the server. Check your connection and try again.";
    const root = await renderScreen();

    const texts = root
      .findAll((n) => n.type === Text && typeof n.props.children === "string")
      .map((t) => t.props.children as string);
    expect(texts).toContain("We could not load your profile.");
    expect(texts).toContain(
      "Something went wrong. Please try again in a moment."
    );

    const retry = root
      .findAll(
        (n) =>
          typeof n.type === "function" && typeof n.props.onPress === "function"
      )
      .find((n) => rowTexts(n).includes("Try again"));
    expect(retry).toBeDefined();
    act(() => {
      retry?.props.onPress();
    });
    expect(mockLoadMyProfile).toHaveBeenCalledWith({ force: true });
  });
});

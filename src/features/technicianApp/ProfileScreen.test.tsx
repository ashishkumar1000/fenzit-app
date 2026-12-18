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
let mockPhone = "+91 99999 00002";
let mockEditNameProps: Record<string, unknown> | null = null;
let mockAvatar: {
  busy: boolean;
  error: string;
  changePhoto: jest.Mock;
} = { busy: false, error: "", changePhoto: jest.fn() };
const mockLoadMyProfile = jest.fn();
jest.mock("../profile", () => ({
  useMyProfile: () => ({
    profile: mockProfile,
    isLoading: mockLoading,
    error: mockError,
  }),
  loadMyProfile: (...args: unknown[]) => mockLoadMyProfile(...args),
  EditNameSheet: (props: Record<string, unknown>) => {
    mockEditNameProps = props;
    return null;
  },
  formatRole: () => "Employee",
  formatPhone: () => mockPhone,
}));

jest.mock("../editProfile/useAvatarUpload", () => ({
  useAvatarUpload: () => mockAvatar,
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
import { ActivityIndicator, Text } from "react-native";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { ConfirmDialog } from "../../components/ui";
import { PRIVACY_POLICY_URL, TERMS_URL } from "../../config";
import { colors } from "../../theme";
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

function flatStyle(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) {
    return style.reduce<Record<string, unknown>>(
      (acc, item) => ({ ...acc, ...flatStyle(item) }),
      {}
    );
  }
  return style && typeof style === "object"
    ? (style as Record<string, unknown>)
    : {};
}

/** The status pill, its dot and its label style around a status word. */
function statusPillParts(root: ReactTestInstance, label: string) {
  const text = root.findAll(
    (n) => n.type === Text && n.props.children === label
  )[0];
  expect(text).toBeDefined();
  let pill: ReactTestInstance | null = text.parent;
  while (pill && flatStyle(pill.props.style).backgroundColor === undefined) {
    pill = pill.parent;
  }
  expect(pill).not.toBeNull();
  const dot = pill!.findAll((n) => {
    const s = flatStyle(n.props.style);
    return s.width === 6 && s.height === 6;
  })[0];
  expect(dot).toBeDefined();
  return {
    pill: flatStyle(pill!.props.style),
    dot: flatStyle(dot.props.style),
    text: flatStyle(text.props.style),
  };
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
  mounted.push(renderer);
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
  mockPhone = "+91 99999 00002";
  mockEditNameProps = null;
  mockAvatar = { busy: false, error: "", changePhoto: jest.fn() };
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

describe("ProfileScreen — identity postures", () => {
  it("shows a spinner while the first profile load is in flight", async () => {
    mockLoading = true;
    const root = await renderScreen();
    expect(root.findAllByType(ActivityIndicator).length).toBeGreaterThan(0);
    expect(
      root.findAll(
        (n) => n.type === Text && n.props.children === "QA Technician"
      )
    ).toHaveLength(0);
  });

  it("a missing status reads as Active; a non-active status is styled as danger from tokens", async () => {
    mockProfile = { ...mockProfile, status: undefined };
    const active = await renderScreen();
    const activePill = statusPillParts(active, "Active");
    expect(activePill.pill.backgroundColor).toBe(colors.status.done.bg);
    expect(activePill.dot.backgroundColor).toBe(colors.status.done.solid);
    expect(activePill.text.color).toBe(colors.status.done.fg);

    mockProfile = { ...mockProfile, status: "suspended" };
    const suspended = await renderScreen();
    const suspendedPill = statusPillParts(suspended, "Suspended");
    expect(suspendedPill.pill.backgroundColor).toBe(colors.status.neutral.bg);
    expect(suspendedPill.dot.backgroundColor).toBe(colors.status.neutral.solid);
    expect(suspendedPill.text.color).toBe(colors.textMuted);
    expect(suspendedPill.pill.backgroundColor).not.toBe(
      activePill.pill.backgroundColor
    );
    expect(suspendedPill.dot.backgroundColor).not.toBe(
      activePill.dot.backgroundColor
    );
    expect(suspendedPill.text.color).not.toBe(activePill.text.color);
  });

  it("a nameless profile still renders without crashing", async () => {
    mockProfile = { ...mockProfile, name: null };
    const root = await renderScreen();
    const labels = root
      .findAll((n) => n.type === Text && typeof n.props.children === "string")
      .map((n) => n.props.children as string);
    expect(labels).toContain("Privacy policy");
  });

  it("hides the phone row when there is no formatted phone", async () => {
    const sentinel = "+91 99999 00002";
    mockPhone = sentinel;
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = create(<ProfileScreen />);
    });
    mounted.push(renderer);
    const phoneNodes = () =>
      renderer.root.findAll(
        (n) => n.type === Text && n.props.children === sentinel
      );
    expect(phoneNodes()).toHaveLength(1);

    mockPhone = "";
    await act(async () => {
      renderer.update(<ProfileScreen />);
    });
    expect(phoneNodes()).toHaveLength(0);
    const labels = renderer.root
      .findAll((n) => n.type === Text && typeof n.props.children === "string")
      .map((n) => n.props.children as string);
    expect(labels).toContain("QA Technician");
    expect(labels).not.toContain(sentinel);
  });
});

describe("ProfileScreen — photo, name editing and logout", () => {
  it("Add photo vs Change photo label follows avatarUrl and calls changePhoto", async () => {
    const addRoot = await renderScreen();
    const add = addRoot
      .findAllByProps({ accessibilityLabel: "Add photo" })
      .find((n) => typeof n.props.onPress === "function");
    expect(add).toBeDefined();
    act(() => {
      add!.props.onPress();
    });
    expect(mockAvatar.changePhoto).toHaveBeenCalledTimes(1);

    mockAvatar = { busy: false, error: "", changePhoto: jest.fn() };
    mockProfile = { ...mockProfile, avatarUrl: "https://cdn/avatar.jpg" };
    const changeRoot = await renderScreen();
    const change = changeRoot
      .findAllByProps({ accessibilityLabel: "Change photo" })
      .find((n) => typeof n.props.onPress === "function");
    expect(change).toBeDefined();
    act(() => {
      change!.props.onPress();
    });
    expect(mockAvatar.changePhoto).toHaveBeenCalledTimes(1);
  });

  it("busy photo upload disables the badge and shows a spinner; an error shows inline", async () => {
    mockAvatar = { busy: true, error: "", changePhoto: jest.fn() };
    const busyRoot = await renderScreen();
    const busyBtn = busyRoot
      .findAllByProps({ accessibilityLabel: "Add photo" })
      .find((n) => typeof n.props.onPress === "function");
    expect(busyBtn!.props.disabled).toBe(true);
    expect(busyRoot.findAllByType(ActivityIndicator).length).toBeGreaterThan(0);

    mockAvatar = {
      busy: false,
      error: "Photo must be 2 MB or smaller.",
      changePhoto: jest.fn(),
    };
    const errRoot = await renderScreen();
    const labels = errRoot
      .findAll((n) => n.type === Text && typeof n.props.children === "string")
      .map((n) => n.props.children as string);
    expect(labels).toContain("Photo must be 2 MB or smaller.");
  });

  it("Edit name opens the shared sheet and its close callback puts it back down", async () => {
    const root = await renderScreen();
    expect(mockEditNameProps!.visible).toBe(false);
    const edit = root
      .findAllByProps({ accessibilityLabel: "Edit name" })
      .find((n) => typeof n.props.onPress === "function");
    act(() => {
      edit!.props.onPress();
    });
    expect(mockEditNameProps!.visible).toBe(true);
    act(() => {
      (mockEditNameProps!.onClose as () => void)();
    });
    expect(mockEditNameProps!.visible).toBe(false);
  });

  it("Log out opens the confirm dialog; Cancel keeps the session, Confirm signs out", async () => {
    const root = await renderScreen();
    pressRow(root, "Log out");
    expect(dialogsUp(root)).toHaveLength(1);
    expect(dialogsUp(root)[0].props.title).toBe("Log out");
    expect(clearAuthToken).not.toHaveBeenCalled();

    act(() => {
      dialogsUp(root)[0].props.onCancel();
    });
    expect(dialogsUp(root)).toHaveLength(0);
    expect(clearAuthToken).not.toHaveBeenCalled();
    expect(runAllResets).not.toHaveBeenCalled();
    expect(mockReset).not.toHaveBeenCalled();

    pressRow(root, "Log out");
    act(() => {
      dialogsUp(root)[0].props.onConfirm();
    });
    expect(dialogsUp(root)).toHaveLength(0);
    expect(clearAuthToken).toHaveBeenCalledTimes(1);
    expect(runAllResets).toHaveBeenCalledTimes(1);
    expect(mockReset).toHaveBeenCalledTimes(1);
  });
});

describe("ProfileScreen — gated navigation rows", () => {
  it("Your team row carries the headcount label and opens YourTeam", async () => {
    mockProfile = { ...mockProfile, team: { headcount: 1 } };
    seedModulesFromProfile({ appModules: { your_team: true, payslips: true } });
    const root = await renderScreen();
    const one = root.findAllByProps({
      accessibilityLabel: "Your team, 1 person",
    });
    expect(one.length).toBeGreaterThan(0);
    pressRow(root, "Your team");
    expect(mockNavigate).toHaveBeenCalledWith("YourTeam");

    act(() => {
      resetAppModulesStoreForTests();
    });
    mockProfile = { ...mockProfile, team: { headcount: 3 } };
    act(() => {
      seedModulesFromProfile({
        appModules: { your_team: true, payslips: true },
      });
    });
    const root2 = await renderScreen();
    expect(
      root2.findAllByProps({ accessibilityLabel: "Your team, 3 people" }).length
    ).toBeGreaterThan(0);
  });

  it("a company admin with reports still sees no Your team row", async () => {
    mockProfile = {
      ...mockProfile,
      role: "company_admin",
      team: { headcount: 4 },
    };
    seedModulesFromProfile({ appModules: { your_team: true } });
    const root = await renderScreen();
    const labels = root
      .findAll((n) => n.type === Text && typeof n.props.children === "string")
      .map((n) => n.props.children as string);
    expect(labels).not.toContain("Your team");
  });

  it("Payslips row opens MyPayslips when the module is on", async () => {
    seedModulesFromProfile({ appModules: { payslips: true } });
    const root = await renderScreen();
    pressRow(root, "Payslips");
    expect(mockNavigate).toHaveBeenCalledWith("MyPayslips");
  });
});

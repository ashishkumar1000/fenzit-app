/**
 * EditProfileScreen — the contracts the 2026-11 revamp pinned:
 *   - the sign-in number is READ-ONLY identity (lock + support line), never
 *     an editable field, and the page carries no section eyebrows and no
 *     "Change something to save" footer hint;
 *   - the sticky Save is dirty-gated: disabled on load, enabled only when a
 *     value actually differs from the store, and it sends only what changed;
 *   - a viewer can still change their own name but never the company fields;
 *   - a failed save keeps the user on the page with the server's message.
 *
 * The stores and the two side-effecting hooks are mocked; the form fields
 * themselves (Input / CompanyDetailsFields) are the real components.
 */
const mockGoBack = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ goBack: mockGoBack }),
}));

// `canWrite` is flipped by the viewer test.
let mockCanWrite = true;
jest.mock("../auth", () => ({
  useCanWrite: () => mockCanWrite,
}));

const mockLoadMyProfile = jest.fn().mockResolvedValue(undefined);
const mockSetProfileFromServer = jest.fn();
let mockProfile: Record<string, unknown> | null = null;
let mockProfileError: string | null = null;

jest.mock("../profile", () => ({
  useMyProfile: () => ({ profile: mockProfile, error: mockProfileError }),
  loadMyProfile: (...args: unknown[]) => mockLoadMyProfile(...args),
  setProfileFromServer: (...args: unknown[]) =>
    mockSetProfileFromServer(...args),
  formatPhone: () => "+91 90000 00000",
}));

jest.mock("./useAvatarUpload", () => ({
  useAvatarUpload: () => ({
    busy: false,
    error: "",
    changePhoto: jest.fn(),
  }),
}));

jest.mock("./useBusinessTypeOptions", () => ({
  useBusinessTypeOptions: () => ({
    status: "ready",
    options: [],
    retry: jest.fn(),
  }),
}));

jest.mock("../../services", () => ({
  usersApi: { updateMe: jest.fn() },
  companyApi: { updateCompany: jest.fn() },
}));

jest.mock("../../services/resetRegistry", () => ({
  currentResetEpoch: () => 0,
}));

jest.mock("@lodev09/react-native-true-sheet", () => {
  const React = require("react");
  return {
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) =>
      React.createElement("TrueSheet", null, children),
  };
});

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ActivityIndicator, Text } from "react-native";
import { Button, IconButton, InlineError, Input } from "../../components/ui";
import { companyApi, usersApi } from "../../services";
import { EditProfileScreen } from "./EditProfileScreen";

const updateMeMock = usersApi.updateMe as jest.Mock;
const updateCompanyMock = companyApi.updateCompany as jest.Mock;

function makeProfile(overrides: Record<string, unknown> = {}) {
  return {
    name: "Ravi Kumar",
    avatarUrl: null,
    countryCode: "+91",
    phoneNumber: "9000000000",
    tenant: {
      gstin: null,
      businessTypes: [],
    },
    ...overrides,
  };
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function renderScreen() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<EditProfileScreen />);
  });
  mounted.push(renderer);
  return renderer.root;
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  jest.clearAllMocks();
  mockProfile = null;
  mockProfileError = null;
  mockCanWrite = true;
});

/** Every string a Text node renders, flattened. */
function texts(root: ReactTestRenderer.ReactTestRenderer["root"]): string[] {
  return root
    .findAllByType(Text)
    .flatMap((node) => [node.props.children])
    .flat()
    .filter((child): child is string => typeof child === "string");
}

function saveButton(root: ReactTestRenderer.ReactTestRenderer["root"]) {
  return root
    .findAllByType(Button)
    .find((b) => b.props.children === "Save changes");
}

function nameField(root: ReactTestRenderer.ReactTestRenderer["root"]) {
  return root.findAllByType(Input).find((i) => i.props.label === "Your name");
}

beforeEach(() => {
  mockProfile = makeProfile();
});

describe("the page", () => {
  it("shows the name field and the read-only sign-in number", () => {
    const root = renderScreen();
    expect(nameField(root)).toBeDefined();

    const shown = texts(root);
    expect(shown).toContain("Sign-in number");
    expect(shown).toContain("+91 90000 00000");
    expect(shown).toContain("Contact support to change your sign-in number.");

    // Identity, not a field: no input carries the phone number as a value.
    expect(
      root.findAllByType(Input).some((i) => i.props.value === "9000000000")
    ).toBe(false);
  });

  it('carries no section eyebrows and no "Change something to save" hint', () => {
    const shown = texts(renderScreen());
    expect(shown).not.toContain("You");
    expect(shown).not.toContain("Your business");
    expect(shown).not.toContain("Change something to save");
  });

  it("goes back from the header", () => {
    const root = renderScreen();
    const back = root
      .findAllByType(IconButton)
      .find((b) => b.props.label === "Go back");
    expect(back).toBeDefined();
    act(() => {
      back!.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});

describe("the sticky Save", () => {
  it("is disabled until a value changes", () => {
    const root = renderScreen();
    expect(saveButton(root)!.props.disabled).toBe(true);
  });

  it("enables once the name differs and sends only the name", async () => {
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi K");
    });
    const save = saveButton(root)!;
    expect(save.props.disabled).toBe(false);

    updateMeMock.mockResolvedValue(makeProfile({ name: "Ravi K" }));
    await act(async () => {
      await save.props.onPress();
    });

    expect(updateMeMock).toHaveBeenCalledWith({ name: "Ravi K" });
    // A viewer-less owner with no company edit sends no company patch.
    expect(updateCompanyMock).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("treats trailing whitespace as no change", () => {
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi Kumar  ");
    });
    expect(saveButton(root)!.props.disabled).toBe(true);
  });

  it("keeps the user on the page with the server message when the save fails", async () => {
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi K");
    });
    updateMeMock.mockRejectedValue({
      status: 422,
      message: "That name is already in use.",
    });

    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(mockGoBack).not.toHaveBeenCalled();
    const error = root.findAllByType(InlineError).find((e) => e.props.message);
    expect(error!.props.message).toBe("That name is already in use.");
  });
});

describe("a viewer", () => {
  beforeEach(() => {
    mockCanWrite = false;
  });

  it("sees the company fields read-only, with the reason", () => {
    const root = renderScreen();
    const gst = root
      .findAllByType(Input)
      .find((i) => i.props.label === "GST number (optional)");
    expect(gst!.props.disabled).toBe(true);
    expect(texts(root)).toContain("Only the company owner can change this.");
  });

  it("can still edit their own name", async () => {
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi K");
    });
    updateMeMock.mockResolvedValue(makeProfile({ name: "Ravi K" }));
    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(updateMeMock).toHaveBeenCalledWith({ name: "Ravi K" });
    expect(updateCompanyMock).not.toHaveBeenCalled();
  });
});

describe("loading and failure", () => {
  it("shows a spinner while the profile is not loaded", () => {
    mockProfile = null;
    const root = renderScreen();
    expect(root.findAllByType(ActivityIndicator)).toHaveLength(1);
  });

  it("offers a retry when the profile failed to load", () => {
    mockProfile = null;
    mockProfileError = "Could not load your profile.";
    const root = renderScreen();

    expect(texts(root)).toContain("Could not load your profile.");
    const retry = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Try again");
    expect(retry).toBeDefined();
    act(() => {
      retry!.props.onPress();
    });
    expect(mockLoadMyProfile).toHaveBeenCalledWith({ force: true });
  });
});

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

let mockBusinessOptions: {
  status: "loading" | "ready" | "error";
  options: { code: string; label: string }[];
  retry: jest.Mock;
} = { status: "ready", options: [], retry: jest.fn() };

jest.mock("./useBusinessTypeOptions", () => ({
  useBusinessTypeOptions: () => mockBusinessOptions,
}));

jest.mock("../../services", () => ({
  usersApi: { updateMe: jest.fn() },
  companyApi: { updateCompany: jest.fn() },
}));

let mockEpoch = 0;
jest.mock("../../services/resetRegistry", () => ({
  currentResetEpoch: () => mockEpoch,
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
import {
  Button,
  IconButton,
  InlineError,
  Input,
  MultiSelect,
} from "../../components/ui";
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
  mockEpoch = 0;
  mockBusinessOptions = { status: "ready", options: [], retry: jest.fn() };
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

function gstField(root: ReactTestRenderer.ReactTestRenderer["root"]) {
  return root
    .findAllByType(Input)
    .find((i) => i.props.label === "GST number (optional)");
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

describe("company details saving (owner)", () => {
  beforeEach(() => {
    mockBusinessOptions = {
      status: "ready",
      options: [
        { code: "ac", label: "AC service" },
        { code: "plumbing", label: "Plumbing" },
      ],
      retry: jest.fn(),
    };
  });

  it("sends only the changed GSTIN, normalized, and refreshes the profile", async () => {
    const root = renderScreen();
    act(() => {
      gstField(root)!.props.onChangeText("  29abcde1234f1z5  ");
    });
    expect(saveButton(root)!.props.disabled).toBe(false);

    updateCompanyMock.mockResolvedValueOnce({});
    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(updateMeMock).not.toHaveBeenCalled();
    expect(updateCompanyMock).toHaveBeenCalledWith({
      gstin: "29ABCDE1234F1Z5",
    });
    expect(mockLoadMyProfile).toHaveBeenCalledWith({ force: true });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("sends only the changed business types", async () => {
    mockProfile = makeProfile({
      tenant: {
        gstin: null,
        businessTypes: [{ code: "ac", label: "AC service" }],
      },
    });
    const root = renderScreen();
    const multi = root.findByType(MultiSelect);
    expect(multi.props.value).toEqual(["ac"]);

    act(() => {
      multi.props.onChange(["ac", "plumbing"]);
    });
    expect(saveButton(root)!.props.disabled).toBe(false);

    updateCompanyMock.mockResolvedValueOnce({});
    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(updateCompanyMock).toHaveBeenCalledWith({
      businessTypeCodes: ["ac", "plumbing"],
    });
    expect(updateMeMock).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("blocks save on an invalid GSTIN with the inline error", async () => {
    const root = renderScreen();
    act(() => {
      gstField(root)!.props.onChangeText("123");
    });

    expect(gstField(root)!.props.error).toBe(
      "Enter a 15-character GST number, like 29ABCDE1234F1Z5."
    );
    expect(saveButton(root)!.props.disabled).toBe(true);
    await act(async () => {
      await saveButton(root)!.props.onPress();
    });
    expect(updateCompanyMock).not.toHaveBeenCalled();
  });

  it("blocks save when the owner deselects every business type", async () => {
    mockProfile = makeProfile({
      tenant: {
        gstin: null,
        businessTypes: [{ code: "ac", label: "AC service" }],
      },
    });
    const root = renderScreen();
    act(() => {
      root.findByType(MultiSelect).props.onChange([]);
    });

    expect(saveButton(root)!.props.disabled).toBe(true);
    expect(texts(root)).toContain("Pick at least one business type.");
    await act(async () => {
      await saveButton(root)!.props.onPress();
    });
    expect(updateCompanyMock).not.toHaveBeenCalled();
  });

  it("a 403 from the company save shows the owner-only copy and keeps the screen", async () => {
    mockProfile = makeProfile({
      tenant: {
        gstin: "29ABCDE1234F1Z5",
        businessTypes: [],
      },
    });
    const root = renderScreen();
    act(() => {
      gstField(root)!.props.onChangeText("");
    });
    updateCompanyMock.mockRejectedValueOnce({
      status: 403,
      message: "raw forbidden",
    });

    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(mockGoBack).not.toHaveBeenCalled();
    const error = root.findAllByType(InlineError).find((e) => e.props.message);
    expect(error!.props.message).toBe(
      "Only the company owner can change these details."
    );
  });

  it("an unexpected error gets the generic connection copy", async () => {
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi K");
    });
    updateMeMock.mockRejectedValueOnce(new Error("boom"));

    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(mockGoBack).not.toHaveBeenCalled();
    const error = root.findAllByType(InlineError).find((e) => e.props.message);
    expect(error!.props.message).toBe(
      "Could not save. Check your connection and try again."
    );
  });

  it("when the name saves but the company save fails, the message says so", async () => {
    mockProfile = makeProfile({
      tenant: { gstin: null },
    });
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi K");
      gstField(root)!.props.onChangeText("29ABCDE1234F1Z5");
    });
    updateMeMock.mockResolvedValueOnce(makeProfile({ name: "Ravi K" }));
    updateCompanyMock.mockRejectedValueOnce({
      status: 422,
      message: "Bad GST number.",
    });

    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(mockSetProfileFromServer).toHaveBeenCalledTimes(1);
    expect(mockGoBack).not.toHaveBeenCalled();
    const error = root.findAllByType(InlineError).find((e) => e.props.message);
    expect(error!.props.message).toBe(
      "Your name was saved, but the company details were not. Bad GST number."
    );
  });

  it("a failed refresh after a successful company save is ignored and the screen still closes", async () => {
    const root = renderScreen();
    act(() => {
      gstField(root)!.props.onChangeText("29ABCDE1234F1Z5");
    });
    updateCompanyMock.mockResolvedValueOnce({});
    mockLoadMyProfile.mockRejectedValueOnce(new Error("refresh failed"));

    await act(async () => {
      await saveButton(root)!.props.onPress();
    });

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(
      root.findAllByType(InlineError).find((e) => e.props.message)
    ).toBeUndefined();
  });

  it("a reset mid-save after the name PATCH discards the response and does nothing else", async () => {
    let resolveName!: (profile: unknown) => void;
    updateMeMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveName = resolve;
      })
    );
    const root = renderScreen();
    act(() => {
      nameField(root)!.props.onChangeText("Ravi K");
    });

    let pending!: Promise<void>;
    await act(async () => {
      pending = saveButton(root)!.props.onPress();
    });
    mockEpoch = 1;
    await act(async () => {
      resolveName(makeProfile({ name: "Ravi K" }));
      await pending;
    });

    expect(mockSetProfileFromServer).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(updateCompanyMock).not.toHaveBeenCalled();
  });

  it("a reset mid-save after the company PATCH skips the refresh and close", async () => {
    let resolveCompany!: (value: unknown) => void;
    updateCompanyMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCompany = resolve;
      })
    );
    const root = renderScreen();
    act(() => {
      gstField(root)!.props.onChangeText("29ABCDE1234F1Z5");
    });

    let pending!: Promise<void>;
    await act(async () => {
      pending = saveButton(root)!.props.onPress();
    });
    mockEpoch = 1;
    await act(async () => {
      resolveCompany({});
      await pending;
    });

    expect(mockLoadMyProfile).not.toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it("renders a null name and a tenant without businessTypes safely", () => {
    mockProfile = makeProfile({
      name: null,
      tenant: { gstin: null },
    });
    const root = renderScreen();

    expect(nameField(root)!.props.value).toBe("");
    expect(saveButton(root)!.props.disabled).toBe(true);
  });
});

describe("a viewer with saved business types", () => {
  it("sees the saved labels read-only, joined", () => {
    mockCanWrite = false;
    mockProfile = makeProfile({
      tenant: {
        gstin: "29ABCDE1234F1Z5",
        businessTypes: [
          { code: "ac", label: "AC service" },
          { code: "plumbing", label: "Plumbing" },
        ],
      },
    });
    const root = renderScreen();

    expect(texts(root)).toContain("AC service, Plumbing");
    expect(texts(root)).toContain("Only the company owner can change this.");
  });
});

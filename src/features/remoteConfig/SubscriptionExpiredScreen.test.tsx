/**
 * SubscriptionExpiredScreen — the owner's blocking card once the company plan
 * has ended (approved copy, 2026-12-01).
 *
 * These tests pin the REQUIREMENTS, not the markup: the approved copy renders,
 * the reassurance never claims the team's attendance stopped, the two contact
 * actions reach the right dialler/mail client, and "Check now" re-reads the
 * profile and tells the truth about the answer (still expired / could not
 * check) without pretending a renewal landed.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AccessibilityInfo, Linking, Modal, Text } from "react-native";
import { SubscriptionExpiredScreen } from "./SubscriptionExpiredScreen";
import {
  getMyProfileError,
  getMyProfileSnapshot,
  loadMyProfile,
} from "../profile/useMyProfile";

jest.mock("../profile/useMyProfile", () => ({
  loadMyProfile: jest.fn(),
  getMyProfileError: jest.fn(),
  getMyProfileSnapshot: jest.fn(),
}));

const load = loadMyProfile as jest.Mock;
const loadError = getMyProfileError as jest.Mock;
const snapshot = getMyProfileSnapshot as jest.Mock;

const SUPPORT_PHONE_CONFIGURED = "+919279230451";
const SUPPORT_EMAIL = "hello@fenzit.com";
const PAST_END = "2026-11-08T00:00:00.000Z";
const PAST_END_LABEL = "8 Nov 2026";

type ScreenProps = React.ComponentProps<typeof SubscriptionExpiredScreen>;

function renderScreen(over: Partial<ScreenProps> = {}) {
  const props: ScreenProps = {
    validUntil: PAST_END,
    supportEmail: SUPPORT_EMAIL,
    supportPhone: SUPPORT_PHONE_CONFIGURED,
    ...over,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<SubscriptionExpiredScreen {...props} />);
  });
  return renderer;
}

/** Every visible Text node's content, joined when JSX split it across lines. */
function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAll((node) => node.type === Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children.filter(Boolean).join("")
        : String(node.props.children)
    );
}

/** The Pressable owning a testID (Button forwards it to the pressable). */
function pressByTestId(
  root: ReactTestRenderer.ReactTestInstance,
  testID: string
) {
  const target = root.find(
    (node) =>
      node.props.testID === testID && typeof node.props.onPress === "function"
  );
  target.props.onPress();
}

beforeEach(() => {
  jest.restoreAllMocks();
  load.mockReset();
  load.mockResolvedValue(undefined);
  loadError.mockReset();
  loadError.mockReturnValue(null);
  snapshot.mockReset();
  snapshot.mockReturnValue(null);
  jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  jest
    .spyOn(AccessibilityInfo, "setAccessibilityFocus")
    .mockImplementation(() => undefined);
});

describe("approved copy", () => {
  it("renders the pill, headline, blocked list and green reassurance", () => {
    const rendered = texts(renderScreen().root);

    expect(rendered).toContain("Plan ended");
    expect(rendered).toContain("Your plan has ended. Renew to continue.");
    expect(rendered).toContain("What you cannot do right now");
    expect(rendered).toContain("New jobs");
    expect(rendered).toContain("Team and customer changes");
    expect(rendered).toContain("Reports and payroll");
    expect(rendered).toContain("Your team can keep working");
    expect(rendered).toContain(
      "Attendance and job updates still work. Nothing is deleted. Everything returns when you renew."
    );
    expect(rendered).toContain("Renew now");
    expect(rendered).toContain("Email us");
    expect(rendered).toContain("Need help? Call +91 92792 30451");
    expect(rendered).toContain("Renewal takes a few minutes.");
    expect(rendered).toContain("Already renewed? Check now");
  });

  it("never claims attendance stopped — the only attendance line is the reassurance", () => {
    const rendered = texts(renderScreen().root);
    const attendanceLines = rendered.filter((line) => /attendance/i.test(line));

    expect(attendanceLines).toEqual([
      "Attendance and job updates still work. Nothing is deleted. Everything returns when you renew.",
    ]);
    // The blocked rows speak about jobs, team/customers and reports only.
    expect(rendered.filter((line) => /cannot|paused/i.test(line))).toEqual([
      "What you cannot do right now",
      "You cannot assign, send or close jobs.",
      "You cannot add or update customers, employees or rates.",
      "Salary slips, reports and downloads are paused.",
    ]);
  });

  it("cannot be dismissed by the Android back button", () => {
    const renderer = renderScreen();

    // There is no way out but renewal: onRequestClose must be inert.
    const modal = renderer.root.findByType(Modal);
    expect(modal.props.onRequestClose?.()).toBeUndefined();
    expect(
      renderer.root.findAll(
        (node) => node.props.testID === "subscription-expired-screen"
      )
    ).not.toHaveLength(0);
  });
});

describe("supporting line date variant", () => {
  it("names the IST end date when the company has one", () => {
    const rendered = texts(renderScreen({ validUntil: PAST_END }).root);

    expect(rendered).toContain(
      `Your plan ended on ${PAST_END_LABEL}. Renew to manage your company on Fenzit.`
    );
  });

  it("drops the date when none is set", () => {
    const rendered = texts(renderScreen({ validUntil: null }).root);

    expect(rendered).toContain(
      "Your plan has ended. Renew to manage your company on Fenzit."
    );
    expect(rendered.some((line) => line.startsWith("Your plan ended on"))).toBe(
      false
    );
  });

  it("also drops the date when the stored value cannot be read", () => {
    const rendered = texts(renderScreen({ validUntil: "not-a-date" }).root);

    expect(rendered).toContain(
      "Your plan has ended. Renew to manage your company on Fenzit."
    );
  });
});

describe("contact actions", () => {
  it('"Renew now" opens the dialler on the support number', () => {
    pressByTestId(renderScreen().root, "subscription-renew-now");

    expect(Linking.openURL).toHaveBeenCalledWith("tel:+919279230451");
  });

  it('"Email us" opens the mail client for the support address', () => {
    pressByTestId(renderScreen().root, "subscription-email-support");

    expect(Linking.openURL).toHaveBeenCalledWith(`mailto:${SUPPORT_EMAIL}`);
  });

  it("the help line is the same dialler action and is formatted for reading", () => {
    const renderer = renderScreen();
    const help = renderer.root.find(
      (node) =>
        node.props.accessibilityLabel === "Need help? Call +91 92792 30451"
    );

    help.props.onPress();

    expect(Linking.openURL).toHaveBeenCalledWith("tel:+919279230451");
  });

  it('hides "Email us" when the server sends no support address', () => {
    const rendered = texts(renderScreen({ supportEmail: "" }).root);

    expect(rendered).not.toContain("Email us");
  });

  it("tells the owner what to do when the dialler cannot open", async () => {
    (Linking.openURL as jest.Mock).mockRejectedValueOnce(
      new Error("no dialler")
    );
    const renderer = renderScreen();

    await act(async () => {
      pressByTestId(renderer.root, "subscription-renew-now");
    });

    expect(texts(renderer.root)).toContain(
      "Could not open the phone app. Call +91 92792 30451."
    );
  });
});

describe('"Already renewed? Check now"', () => {
  it("forces a profile re-read and says so when the server still says expired", async () => {
    loadError.mockReturnValue(null);
    snapshot.mockReturnValue({
      subscription: { validUntil: PAST_END, access: "expired" },
    });
    const renderer = renderScreen();

    await act(async () => {
      pressByTestId(renderer.root, "subscription-check-renewal");
    });

    expect(load).toHaveBeenCalledWith({ force: true });
    expect(texts(renderer.root)).toContain(
      "Still expired. Please renew and try again."
    );
  });

  it("falls back to the date when an older backend sends no access answer", async () => {
    snapshot.mockReturnValue({ subscription: { validUntil: PAST_END } });
    const renderer = renderScreen();

    await act(async () => {
      pressByTestId(renderer.root, "subscription-check-renewal");
    });

    expect(texts(renderer.root)).toContain(
      "Still expired. Please renew and try again."
    );
  });

  it("stays quiet when the reloaded profile is active", async () => {
    snapshot.mockReturnValue({
      subscription: {
        validUntil: "2027-11-08T00:00:00.000Z",
        access: "active",
      },
    });
    const renderer = renderScreen();

    await act(async () => {
      pressByTestId(renderer.root, "subscription-check-renewal");
    });

    const rendered = texts(renderer.root);
    expect(rendered).not.toContain(
      "Still expired. Please renew and try again."
    );
    expect(rendered).not.toContain(
      "Could not check. Check your internet and try again."
    );
  });

  it("shows the failure message when the loader stores an error instead of throwing", async () => {
    loadError.mockReturnValue("Network request failed");
    const renderer = renderScreen();

    await act(async () => {
      pressByTestId(renderer.root, "subscription-check-renewal");
    });

    expect(texts(renderer.root)).toContain(
      "Could not check. Check your internet and try again."
    );
  });

  it("shows the failure message when the reload rejects", async () => {
    load.mockRejectedValueOnce(new Error("offline"));
    const renderer = renderScreen();

    await act(async () => {
      pressByTestId(renderer.root, "subscription-check-renewal");
    });

    expect(texts(renderer.root)).toContain(
      "Could not check. Check your internet and try again."
    );
  });

  it('does not show a stale "still expired" before any check', () => {
    const rendered = texts(renderScreen().root);

    expect(rendered).not.toContain(
      "Still expired. Please renew and try again."
    );
    expect(rendered).not.toContain(
      "Could not check. Check your internet and try again."
    );
  });
});

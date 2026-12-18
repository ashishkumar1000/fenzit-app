/**
 * TrialSurfaces ordering (180-day free trial).
 *
 * Two owner cards share this component, and only one may ever be open:
 * the one-time welcome comes FIRST, and the final-week reminder waits for a
 * later launch — dismissing the welcome must not pop the reminder in the same
 * sitting. The reminder is also server-gated (`renewalDue`) and must fail
 * hidden when the data it needs (`daysLeft`, `validUntil`) is missing.
 *
 * Recording the welcome is the gate's job: `markTrialWelcomeSeen` fires when
 * the card APPEARS (not on dismiss), exactly once; a failed save keeps the
 * card usable and is retried on the way out.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { TrialSurfaces } from "./TrialSurfaces";
import { usersApi } from "../../services/resources/users";

jest.mock("../../services/resources/users", () => ({
  usersApi: { markTrialWelcomeSeen: jest.fn() },
}));

const markSeen = usersApi.markTrialWelcomeSeen as jest.Mock;

const END = "2026-11-08T00:00:00.000Z";
const SUPPORT_PHONE = "+91 92792 30451";

type SurfacesProps = React.ComponentProps<typeof TrialSurfaces>;

function renderSurfaces(over: Partial<SurfacesProps> = {}) {
  const props: SurfacesProps = {
    trial: { endsAt: END, welcomeSeen: true },
    renewalDue: false,
    daysLeft: null,
    validUntil: END,
    supportPhone: SUPPORT_PHONE,
    ...over,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<TrialSurfaces {...props} />);
  });
  return renderer;
}

/** A modal is present when its scrim testID is in the tree. */
function hasModal(root: ReactTestRenderer.ReactTestInstance, testID: string) {
  return root.findAll((node) => node.props.testID === testID).length > 0;
}

/** The Pressable behind a Button whose visible label is `label`. */
function pressButton(root: ReactTestRenderer.ReactTestInstance, label: string) {
  const texts = root.findAll(
    (node) => node.type === Text && node.props.children === label
  );
  for (const text of texts) {
    let cur: ReactTestRenderer.ReactTestInstance | null = text.parent;
    while (cur) {
      if (typeof cur.props.onPress === "function") {
        cur.props.onPress();
        return;
      }
      cur = cur.parent;
    }
  }
  throw new Error(`No Button Pressable labelled "${label}"`);
}

beforeEach(() => {
  markSeen.mockReset();
  markSeen.mockResolvedValue({ welcomeSeen: true });
});

describe("welcome first", () => {
  it("shows the welcome when the server says it has not been seen", () => {
    const renderer = renderSurfaces({
      trial: { endsAt: END, welcomeSeen: false },
    });

    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(true);
    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });

  it("shows neither card when the welcome is seen and no renewal is due", () => {
    const renderer = renderSurfaces();

    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(false);
    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });

  it("shows the reminder when renewal is due and the welcome is behind us", () => {
    const renderer = renderSurfaces({ renewalDue: true, daysLeft: 5 });

    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(true);
    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(false);
  });

  it("shows the welcome ALONE when both are due", () => {
    const renderer = renderSurfaces({
      trial: { endsAt: END, welcomeSeen: false },
      renewalDue: true,
      daysLeft: 5,
    });

    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(true);
    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });

  it("keeps the reminder back for a later launch after the welcome is dismissed", () => {
    const renderer = renderSurfaces({
      trial: { endsAt: END, welcomeSeen: false },
      renewalDue: true,
      daysLeft: 5,
    });

    act(() => {
      pressButton(renderer.root, "Start exploring");
    });

    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(false);
    // "Welcome first, reminder next login" — not in the same sitting.
    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });
});

describe("reminder eligibility", () => {
  it("never shows the reminder when the server says renewal is not due", () => {
    const renderer = renderSurfaces({ renewalDue: false, daysLeft: 6 });

    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });

  it("fails hidden when the reminder is missing the days it needs", () => {
    const renderer = renderSurfaces({ renewalDue: true, daysLeft: null });

    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });

  it("fails hidden when there is no end date to show", () => {
    const renderer = renderSurfaces({
      renewalDue: true,
      daysLeft: 5,
      validUntil: null,
    });

    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(false);
  });

  it("still shows the reminder when no trial window is present but renewal is due", () => {
    // A non-trial company paying late: the trial window is null, the server
    // still marks the final week as due.
    const renderer = renderSurfaces({
      trial: null,
      renewalDue: true,
      daysLeft: 2,
    });

    expect(hasModal(renderer.root, "trial-renewal-reminder")).toBe(true);
  });
});

describe("recording the welcome as seen", () => {
  it("marks it seen as soon as the card is displayed, once", () => {
    renderSurfaces({ trial: { endsAt: END, welcomeSeen: false } });

    expect(markSeen).toHaveBeenCalledTimes(1);
  });

  it("does not call the server when the welcome is not shown", () => {
    renderSurfaces({
      trial: { endsAt: END, welcomeSeen: true },
      renewalDue: true,
      daysLeft: 3,
    });

    expect(markSeen).not.toHaveBeenCalled();
  });

  it("keeps the card usable when the save fails, and retries on dismiss", async () => {
    markSeen.mockRejectedValueOnce(new Error("offline"));
    const renderer = renderSurfaces({
      trial: { endsAt: END, welcomeSeen: false },
    });

    await act(async () => {
      await Promise.resolve();
    });

    // The failure never blocks the card — it only adds a quiet note.
    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(true);
    const texts = renderer.root
      .findAll((node) => node.type === Text)
      .map((node) =>
        Array.isArray(node.props.children)
          ? node.props.children.join("")
          : String(node.props.children)
      );
    expect(texts).toContain(
      "We could not save this just now. It will be tried again."
    );

    act(() => {
      pressButton(renderer.root, "Start exploring");
    });

    // The retry rides the way out (the endpoint is idempotent).
    expect(markSeen).toHaveBeenCalledTimes(2);
    expect(hasModal(renderer.root, "trial-welcome-modal")).toBe(false);
  });

  it("does not retry on dismiss when the first save succeeded", () => {
    const renderer = renderSurfaces({
      trial: { endsAt: END, welcomeSeen: false },
    });

    act(() => {
      pressButton(renderer.root, "Start exploring");
    });

    expect(markSeen).toHaveBeenCalledTimes(1);
  });
});

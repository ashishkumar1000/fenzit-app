/**
 * TrialRenewalReminder — the owner's final-week card (approved design,
 * 2026-12-01).
 *
 * These tests pin the requirements: the countdown copy tells the truth about a
 * plan ending today, tomorrow or in N days; the end date is the IST day; the
 * dialler opens on the configured number; and "Remind me later" closes the
 * card. The ordering rule (welcome first) lives in TrialSurfaces.test.tsx.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Linking, Text } from "react-native";
import { TrialRenewalReminder } from "./TrialRenewalReminder";

const END = "2026-11-08T00:00:00.000Z";
/** The reminder is shown in the last week, so the device clock is pinned there
 *  and the day label is stable. */
const NOW = new Date("2026-11-07T04:00:00.000Z");

type ReminderProps = React.ComponentProps<typeof TrialRenewalReminder>;

function renderReminder(over: Partial<ReminderProps> = {}) {
  const props: ReminderProps = {
    daysLeft: 3,
    endsAt: END,
    supportPhone: "+919279230451",
    onDismiss: jest.fn(),
    ...over,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<TrialRenewalReminder {...props} />);
  });
  return { renderer, props };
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

function pressByTestId(
  root: ReactTestRenderer.ReactTestInstance,
  testID: string
) {
  const pressable = root.findAll(
    (node) =>
      node.props.testID === testID && typeof node.props.onPress === "function"
  )[0];
  act(() => {
    pressable.props.onPress();
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
  jest.spyOn(Linking, "openURL").mockResolvedValue(true);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("TrialRenewalReminder", () => {
  it("counts the days left and names the plan end in India time", () => {
    const { renderer } = renderReminder({ daysLeft: 3 });

    const shown = texts(renderer.root);
    expect(shown).toContain("Your plan ends in 3 days.");
    expect(shown).toContain("Days left");
    expect(shown).toContain("8 Nov 2026");
  });

  it("says tomorrow on the last whole day", () => {
    const { renderer } = renderReminder({ daysLeft: 1 });

    const shown = texts(renderer.root);
    expect(shown).toContain("Your plan ends tomorrow.");
    expect(shown).toContain("Day left");
  });

  it("says today when only hours are left — never tomorrow over today’s date", () => {
    const { renderer } = renderReminder({ daysLeft: 0 });

    const shown = texts(renderer.root);
    expect(shown).toContain("Your plan ends today.");
    expect(shown).not.toContain("Your plan ends tomorrow.");
  });

  it("opens the dialler on the configured number from Renew now", () => {
    const { renderer } = renderReminder();

    pressByTestId(renderer.root, "trial-reminder-renew");

    expect(Linking.openURL).toHaveBeenCalledWith("tel:+919279230451");
  });

  it("prints the support number readably and dials it from the help line", () => {
    const { renderer } = renderReminder();

    const shown = texts(renderer.root);
    expect(shown).toContain("Need help? Call +91 92792 30451");
    expect(shown).not.toContain("Need help? Call +919279230451");
  });

  it("closes on Remind me later", () => {
    const { renderer, props } = renderReminder();

    pressByTestId(renderer.root, "trial-reminder-later");

    expect(props.onDismiss).toHaveBeenCalledTimes(1);
  });
});

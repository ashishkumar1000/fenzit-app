/**
 * Behaviour probes for shared app-level components: the home header's
 * nameless greeting and tile/bell wiring, Tile's press/disabled posture,
 * StatusBanner's customer chip combinations, and SettingsRow's no-action,
 * trailing precedence and pressed-state branches.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { colors } from "../theme";
import { SettingsRow } from "./SettingsRow";
import { StatusBanner } from "./StatusBanner";
import { Tile } from "./Tile";
import HomeHeader from "./HomeHeader";
import type { OwnerNotificationBanner } from "../features/notifications/useRealtimeNotifications";

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function render(element: React.ReactElement) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        {element}
      </SafeAreaProvider>
    );
  });
  mounted.push(renderer);
  return renderer;
}

function texts(renderer: ReactTestRenderer.ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""))
    .filter(Boolean);
}

describe("HomeHeader", () => {
  const jobCounts = {
    today: 2,
    upcoming: 3,
    overdue: 0,
    completed: 5,
    cancelled: 0,
  };

  it("drops the name from the greeting when the owner has none", () => {
    const renderer = render(
      <HomeHeader
        ownerName=""
        businessName="Acme Services"
        jobCounts={jobCounts}
        onTilePress={jest.fn()}
        unreadCount={null}
        onBellPress={jest.fn()}
      />
    );
    const shown = texts(renderer);
    expect(shown).toContain("Acme Services");
    expect(shown.some((s) => s.includes("Good ") && !s.includes(","))).toBe(
      true
    );
  });

  it("greets the owner by name and wires both stat tiles and the bell", () => {
    const onTilePress = jest.fn();
    const onBellPress = jest.fn();
    const renderer = render(
      <HomeHeader
        ownerName="Ashish"
        businessName="Acme Services"
        jobCounts={jobCounts}
        onTilePress={onTilePress}
        unreadCount={4}
        onBellPress={onBellPress}
      />
    );
    expect(
      texts(renderer).some((s) => s.includes("Good ") && s.includes(", Ashish"))
    ).toBe(true);

    const tile = (label: string) =>
      renderer.root.findAll(
        (n) =>
          n.props.accessibilityRole === "button" &&
          typeof n.props.onPress === "function" &&
          n.props.accessibilityLabel === label
      )[0];
    act(() => {
      tile("Today 2").props.onPress();
    });
    expect(onTilePress).toHaveBeenCalledWith("today");
    act(() => {
      tile("Upcoming 3").props.onPress();
    });
    expect(onTilePress).toHaveBeenCalledWith("upcoming");

    const bell = renderer.root
      .findAll(
        (n) =>
          typeof n.props.onPress === "function" &&
          String(n.props.accessibilityLabel ?? "")
            .toLowerCase()
            .includes("notification")
      )
      .find(Boolean);
    expect(bell).toBeDefined();
    act(() => {
      bell!.props.onPress();
    });
    expect(onBellPress).toHaveBeenCalledTimes(1);
  });
});

describe("Tile", () => {
  const baseProps = {
    icon: <Text>icon</Text>,
    iconBg: colors.primarySoft,
    title: "Offices",
    subtitle: "Manage locations",
    onPress: jest.fn(),
  };

  it("reports the press and renders title/subtitle", () => {
    const onPress = jest.fn();
    const renderer = render(<Tile {...baseProps} onPress={onPress} />);
    expect(texts(renderer)).toEqual(
      expect.arrayContaining(["icon", "Offices", "Manage locations"])
    );
    const pressable = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Offices" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => {
      pressable.props.onPress();
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("a disabled tile announces disabled and its pressed style stays undimmed", () => {
    const renderer = render(<Tile {...baseProps} disabled />);
    const pressable = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Offices" &&
        typeof n.props.onPress === "function"
    )[0];
    expect(pressable.props.disabled).toBe(true);
    expect(pressable.props.accessibilityState).toEqual({ disabled: true });
    const styleFn = pressable.props.style as (s: {
      pressed: boolean;
    }) => Record<string, unknown>;
    expect(
      StyleSheet.flatten(styleFn({ pressed: true }))!.opacity
    ).toBeUndefined();
    const enabled = render(<Tile {...baseProps} />);
    const enabledPressable = enabled.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Offices" &&
        typeof n.props.onPress === "function"
    )[0];
    const enabledStyle = enabledPressable.props.style as (s: {
      pressed: boolean;
    }) => Record<string, unknown>;
    expect(StyleSheet.flatten(enabledStyle({ pressed: true }))!.opacity).toBe(
      0.85
    );
  });
});

describe("StatusBanner customer field", () => {
  const base: OwnerNotificationBanner = {
    customerName: null,
    text: "text",
    technicianName: "Priya",
    jobNumber: "JOB-1",
    stepLabel: "On my way",
    stepStatus: "progress",
  };

  it("renders the customer chip when present alongside name and job", () => {
    const renderer = render(
      <StatusBanner banner={{ ...base, customerName: "Suresh" }} />
    );
    expect(texts(renderer)).toContain("Suresh");
    expect(texts(renderer)).toContain("Priya");
    expect(texts(renderer)).toContain("JOB-1");
  });

  it("a customer-only banner keeps the customer chip and drops the absent fields", () => {
    const renderer = render(
      <StatusBanner
        banner={{
          customerName: "Suresh",
          text: "Customer updated",
          technicianName: null,
          jobNumber: null,
          stepLabel: null,
          stepStatus: "neutral",
        }}
      />
    );
    expect(texts(renderer)).toContain("Suresh");
    expect(texts(renderer)).not.toContain("Customer updated");
  });

  it("a job-only banner still shows the job chip with no separator noise", () => {
    const renderer = render(
      <StatusBanner
        banner={{
          customerName: null,
          text: "Job updated",
          technicianName: null,
          jobNumber: "JOB-2",
          stepLabel: null,
          stepStatus: "neutral",
        }}
      />
    );
    const shown = texts(renderer);
    expect(shown).toContain("JOB-2");
    expect(shown).not.toContain("Job updated");
  });
});

describe("SettingsRow", () => {
  it("renders no chevron and no button role when there is no onPress", () => {
    const renderer = render(
      <SettingsRow
        icon={<Text>i</Text>}
        iconBg={colors.surfaceSunken}
        title="Info"
      />
    );
    const label = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Info" && n.props.disabled !== undefined
    )[0];
    expect(label.props.accessibilityRole).toBeUndefined();
    expect(label.props.disabled).toBe(true);
    expect(texts(renderer)).toEqual(expect.arrayContaining(["Info", "i"]));
  });

  it("prefers the badge text over trailingText in the accessible label", () => {
    const renderer = render(
      <SettingsRow
        icon={<Text>i</Text>}
        iconBg={colors.surfaceSunken}
        title="Notifications"
        trailingText="3"
        trailingBadge={{ text: "3 new", tone: "danger" }}
        onPress={jest.fn()}
      />
    );
    const row = renderer.root.findAll(
      (n) => typeof n.props.onPress === "function" && n.props.disabled === false
    )[0];
    expect(row.props.accessibilityLabel).toBe("Notifications, 3 new");
    expect(row.props.accessibilityRole).toBe("button");
    // trailingText is hidden when a badge owns the trailing slot.
    expect(texts(renderer)).not.toContain("3");
  });

  it("renders subtitle, trailingText and danger styling when no badge exists", () => {
    const renderer = render(
      <SettingsRow
        icon={<Text>i</Text>}
        iconBg={colors.surfaceSunken}
        title="Delete account"
        subtitle="Removes everything"
        trailingText="Now"
        danger
        onPress={jest.fn()}
      />
    );
    expect(texts(renderer)).toEqual(
      expect.arrayContaining(["Delete account", "Removes everything", "Now"])
    );
    const title = renderer.root
      .findAllByType(Text)
      .find((t) => t.props.children === "Delete account")!;
    const style = StyleSheet.flatten(title.props.style);
    expect(style.color).toBe(colors.danger);
  });

  it("the press style function dims only when pressable and pressed", () => {
    const renderer = render(
      <SettingsRow
        icon={<Text>i</Text>}
        iconBg={colors.surfaceSunken}
        title="Reports"
        onPress={jest.fn()}
      />
    );
    const row = renderer.root.findAll(
      (n) => typeof n.props.onPress === "function" && n.props.disabled === false
    )[0];
    const styleFn = row.props.style as (s: {
      pressed: boolean;
    }) => Record<string, unknown>;
    expect(StyleSheet.flatten(styleFn({ pressed: true }))!.opacity).toBe(0.72);
    expect(
      StyleSheet.flatten(styleFn({ pressed: false }))!.opacity
    ).toBeUndefined();

    const inert = render(
      <SettingsRow
        icon={<Text>i</Text>}
        iconBg={colors.surfaceSunken}
        title="Info"
      />
    );
    const inertRow = inert.root
      .findAll(
        (n) =>
          n.props.accessibilityLabel === "Info" && n.props.disabled === true
      )
      .find((n) => typeof n.props.style === "function")!;
    const inertStyle = inertRow.props.style as (s: {
      pressed: boolean;
    }) => Record<string, unknown>;
    expect(
      StyleSheet.flatten(inertStyle({ pressed: true }))!.opacity
    ).toBeUndefined();
  });
});

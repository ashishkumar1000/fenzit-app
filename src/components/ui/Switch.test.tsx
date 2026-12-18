/**
 * Switch — the designed pill toggle (Stitch "Job settings", 2026-12-01).
 * Pins the control's accessible contract and its two visual states:
 *
 *  - one role="switch" node carrying checked/disabled, with the label row
 *    toggling on any press (the whole row is the target);
 *  - a disabled switch never fires;
 *  - the track/thumb actually follow `value` (brand track + 20dp travel on,
 *    neutral track + 0 travel off), and a label is capped at 1.6× so the
 *    track can never clip it.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { Switch, type SwitchProps } from "./Switch";
import { colors } from "../../theme";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(props: SwitchProps) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<Switch {...props} />);
  });
  mounted.push(renderer);
  return renderer;
}

/** The one control, whichever host instance the renderer exposes. */
function control(root: ReactTestRenderer.ReactTestInstance) {
  const nodes = root.findAll(
    (node) => node.props.accessibilityRole === "switch"
  );
  expect(nodes.length).toBeGreaterThan(0);
  return nodes[0]!;
}

/** A testID's host node (the composite carries the same prop). */
function host(root: ReactTestRenderer.ReactTestInstance, testID: string) {
  const nodes = root
    .findAll((node) => node.props.testID === testID)
    .filter((node) => typeof node.type === "string");
  expect(nodes.length).toBeGreaterThan(0);
  return nodes[0]!;
}

function animatedStyle(node: ReactTestRenderer.ReactTestInstance) {
  return StyleSheet.flatten(node.props.style) as Record<string, unknown>;
}

/** An Animated node's current value (already resolved under some mocks). */
function resolved(value: unknown) {
  if (value != null && typeof value === "object" && "__getValue" in value) {
    return (value as { __getValue: () => unknown }).__getValue();
  }
  return value;
}

afterEach(() => {
  act(() => {
    mounted.forEach((renderer) => renderer.unmount());
  });
  mounted.length = 0;
});

it("is one accessible switch that flips on press", () => {
  const onValueChange = jest.fn();
  const renderer = render({ value: false, onValueChange });

  const row = control(renderer.root);
  expect(row.props.accessibilityState).toEqual({
    checked: false,
    disabled: false,
  });

  act(() => row.props.onPress());
  expect(onValueChange).toHaveBeenCalledWith(true);
});

it("does not fire while disabled", () => {
  const onValueChange = jest.fn();
  const renderer = render({ value: true, onValueChange, disabled: true });

  const row = control(renderer.root);
  expect(row.props.accessibilityState).toEqual({
    checked: true,
    disabled: true,
  });
  act(() => row.props.onPress());
  expect(onValueChange).not.toHaveBeenCalled();
});

it("labels the row, keeps the whole row tappable and caps the label scale", () => {
  const onValueChange = jest.fn();
  const renderer = render({
    value: false,
    onValueChange,
    label: "Needs your approval",
  });

  const row = control(renderer.root);
  expect(row.props.accessibilityLabel).toBeUndefined();
  expect(
    renderer.root.findAllByType(Text).map((node) => node.props.children)
  ).toContain("Needs your approval");

  const label = renderer.root
    .findAllByType(Text)
    .find((node) => node.props.children === "Needs your approval");
  expect(label?.props.maxFontSizeMultiplier).toBe(1.6);

  act(() => row.props.onPress());
  expect(onValueChange).toHaveBeenCalledWith(true);
});

/** Animated colour interpolation resolves to `rgba(...)` in tests. */
function rgba(hex: string) {
  const red = parseInt(hex.slice(1, 3), 16);
  const green = parseInt(hex.slice(3, 5), 16);
  const blue = parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, 1)`;
}

it("draws the brand track and travels the thumb when on, and the neutral off", () => {
  const on = render({ value: true, onValueChange: () => undefined });
  const onTrack = animatedStyle(host(on.root, "switch-track"));
  const onThumb = animatedStyle(host(on.root, "switch-thumb"));
  expect(resolved(onTrack.backgroundColor)).toBe(rgba(colors.primary));
  expect(
    resolved((onThumb.transform as { translateX: unknown }[])[0]!.translateX)
  ).toBe(20);

  const off = render({ value: false, onValueChange: () => undefined });
  const offTrack = animatedStyle(host(off.root, "switch-track"));
  const offThumb = animatedStyle(host(off.root, "switch-thumb"));
  expect(resolved(offTrack.backgroundColor)).toBe(rgba(colors.borderDefault));
  expect(
    resolved((offThumb.transform as { translateX: unknown }[])[0]!.translateX)
  ).toBe(0);
});

it("keeps the thumb unpressable so it can never swallow the row press", () => {
  const renderer = render({ value: false, onValueChange: jest.fn() });
  const thumb = host(renderer.root, "switch-thumb");
  // The thumb is a plain animated View — no handler, no role.
  expect(thumb.props.onPress).toBeUndefined();
  expect(thumb.props.accessibilityRole).toBeUndefined();
});

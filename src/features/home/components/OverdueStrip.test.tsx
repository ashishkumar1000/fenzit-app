/**
 * OverdueStrip — the pointer row on Home's Today section.
 * Its accessible label must say one job singular vs many plural, and the
 * whole row is one press target (routing is the caller's job).
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { OverdueStrip } from "./OverdueStrip";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(count: number, onPress = jest.fn()) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<OverdueStrip count={count} onPress={onPress} />);
  });
  mounted.push(renderer);
  return { root: renderer.root, onPress };
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function pressTarget(root: ReactTestRenderer.ReactTestInstance) {
  const node = root.findAll(
    (n) =>
      typeof n.props.accessibilityLabel === "string" &&
      n.props.accessibilityLabel.startsWith("Overdue,") &&
      typeof n.props.onPress === "function"
  )[0];
  if (!node) throw new Error("overdue pressable not found");
  return node;
}

describe("OverdueStrip", () => {
  it('uses "1 job" (singular) for a single overdue job and fires the press callback', () => {
    const { root, onPress } = render(1);
    const target = pressTarget(root);
    expect(target.props.accessibilityLabel).toBe("Overdue, 1 job");

    act(() => target.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('uses "jobs" (plural) for many overdue jobs', () => {
    const { root } = render(3);
    expect(pressTarget(root).props.accessibilityLabel).toBe("Overdue, 3 jobs");
  });
});

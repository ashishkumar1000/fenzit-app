/**
 * NotificationFilterBar — All / Ongoing / Finished chip row. Pins the
 * count labels (singular/plural "job"/"jobs"), selected state per value,
 * the onChange value each chip reports, and the pressed style branch.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { NotificationFilterBar } from "./NotificationFilterBar";
import type { NotificationFilter } from "../notificationCardModel";

function mount(
  value: NotificationFilter,
  counts: Record<NotificationFilter, number>,
  onChange = jest.fn()
) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(
      <NotificationFilterBar
        value={value}
        counts={counts}
        onChange={onChange}
      />
    );
  });
  return { renderer, onChange };
}

const chip = (
  renderer: ReactTestRenderer.ReactTestRenderer,
  accessibilityLabelPrefix: string
) => {
  const matches = renderer.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      typeof node.props.accessibilityLabel === "string" &&
      node.props.accessibilityLabel.startsWith(accessibilityLabelPrefix)
  );
  const withStyleCallback = matches.find(
    (node) => typeof node.props.style === "function"
  );
  if (!withStyleCallback)
    throw new Error(`chip ${accessibilityLabelPrefix} not found`);
  return withStyleCallback;
};

describe("NotificationFilterBar", () => {
  it("labels counts with singular/plural jobs wording", () => {
    const { renderer } = mount("all", { all: 1, active: 0, completed: 2 });
    expect(chip(renderer, "All").props.accessibilityLabel).toBe("All, 1 job");
    expect(chip(renderer, "Ongoing").props.accessibilityLabel).toBe(
      "Ongoing, 0 jobs"
    );
    expect(chip(renderer, "Finished").props.accessibilityLabel).toBe(
      "Finished, 2 jobs"
    );
    const texts = renderer.root
      .findAllByType(Text)
      .map((t) =>
        Array.isArray(t.props.children)
          ? t.props.children.join("")
          : t.props.children
      );
    expect(texts).toEqual(["All (1)", "Ongoing (0)", "Finished (2)"]);
  });

  it("marks only the selected chip as accessibilityState.selected", () => {
    const { renderer } = mount("active", { all: 5, active: 2, completed: 1 });
    expect(chip(renderer, "All").props.accessibilityState).toEqual({
      selected: false,
    });
    expect(chip(renderer, "Ongoing").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(chip(renderer, "Finished").props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it("reports each chip's own filter value on press", () => {
    const { renderer, onChange } = mount("all", {
      all: 3,
      active: 1,
      completed: 1,
    });
    act(() => chip(renderer, "Ongoing").props.onPress());
    act(() => chip(renderer, "Finished").props.onPress());
    act(() => chip(renderer, "All").props.onPress());

    expect(onChange.mock.calls.map((c) => c[0])).toEqual([
      "active",
      "completed",
      "all",
    ]);
  });

  it("applies the pressed style through the style callback", () => {
    const { renderer } = mount("all", { all: 0, active: 0, completed: 0 });
    const allChip = chip(renderer, "All");
    const pressed = StyleSheet.flatten(
      allChip.props.style({ pressed: true })
    ) as { opacity?: number };
    const idle = StyleSheet.flatten(
      allChip.props.style({ pressed: false })
    ) as { opacity?: number };
    expect(pressed).not.toEqual(idle);
    expect(pressed.opacity).toBeLessThan(1);
    expect(idle.opacity ?? 1).toBe(1);
  });
});

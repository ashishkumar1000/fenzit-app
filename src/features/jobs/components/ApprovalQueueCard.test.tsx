/**
 * ApprovalQueueCard — the Pending queue row: human-readable wait age across
 * the whole-hour/day boundaries, the submitter/customer fallbacks, and the
 * whole-row tap opening the job detail.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import type { ApprovalQueueItem } from "../../../services";
import { ApprovalQueueCard } from "./ApprovalQueueCard";

function item(overrides: Partial<ApprovalQueueItem> = {}): ApprovalQueueItem {
  return {
    id: "q-1",
    jobNumber: "JB-2026-0099",
    submittedAt: "2026-11-13T08:00:00Z",
    ageHours: 3,
    employee: { id: "u-2", name: "Amit Sharma" },
    customerName: "Ravi Kumar",
    ...overrides,
  };
}

function render(
  overrides: Partial<ApprovalQueueItem> = {},
  onPress = jest.fn()
) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <ApprovalQueueCard item={item(overrides)} onPress={onPress} />
    );
  });
  return { renderer, onPress };
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children)
    );
}

describe("ApprovalQueueCard", () => {
  it.each([
    [0, "Just now"],
    [0.9, "Just now"],
    [1, "1h ago"],
    [23, "23h ago"],
    [24, "1d ago"],
    [47.9, "1d ago"],
    [48, "2d ago"],
    [72, "3d ago"],
  ])("shows the wait age for %s hours as %s", (ageHours, expected) => {
    const { renderer } = render({ ageHours });
    expect(texts(renderer)).toContain(expected);
  });

  it("shows the submitter and customer names and opens the job on press", () => {
    const { renderer, onPress } = render();
    expect(texts(renderer)).toEqual(
      expect.arrayContaining(["JB-2026-0099", "Amit Sharma", "Ravi Kumar"])
    );
    const pressable = renderer.root.findAll(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.onPress === "function"
    )[0]!;
    expect(pressable.props.accessibilityLabel).toBe(
      "Review job JB-2026-0099 from Amit Sharma"
    );
    act(() => {
      pressable.props.onPress();
    });
    expect(onPress).toHaveBeenCalledWith("q-1");
  });

  it("falls back to An employee and an em dash for missing embeds", () => {
    const { renderer } = render({
      employee: null as never,
      customerName: null,
    });
    const copy = texts(renderer);
    expect(copy).toEqual(expect.arrayContaining(["An employee", "—"]));
    expect(copy.join(" ")).not.toContain("null");
    expect(copy.join(" ")).not.toContain("undefined");
    const pressable = renderer.root.findAll(
      (node) =>
        node.props.accessibilityRole === "button" &&
        typeof node.props.onPress === "function"
    )[0]!;
    expect(pressable.props.accessibilityLabel).toBe(
      "Review job JB-2026-0099 from An employee"
    );
  });
});

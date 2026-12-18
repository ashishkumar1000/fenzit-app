/**
 * Select interaction behaviour — the options sheet's dismissal paths
 * (back, scrim, picking a row), selection wiring (label shown, selected
 * styling, sheet closes after a pick), helper/placeholder and the disabled
 * field styling.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Modal, StyleSheet, Text } from "react-native";
import { colors } from "../../theme";
import { FloatingLabel } from "./FloatingLabel";
import { Select } from "./Select";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function render(props: Partial<React.ComponentProps<typeof Select>> = {}) {
  const onChange = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <Select
        label="Customer"
        value="a"
        onChange={onChange}
        options={[
          { value: "a", label: "Asha" },
          { value: "b", label: "Bala" },
        ]}
        {...props}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, onChange, renderer };
}

function trigger(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAll(
    (n) =>
      n.props.accessibilityRole === "button" &&
      typeof n.props.onPress === "function"
  )[0];
}

function open(root: ReactTestRenderer.ReactTestInstance) {
  act(() => {
    trigger(root).props.onPress();
  });
}

function optionRow(root: ReactTestRenderer.ReactTestInstance, label: string) {
  const text = root
    .findByType(Modal)
    .find(
      (n) => n.props.children === label && typeof n.props.onPress !== "function"
    );
  let node: ReactTestRenderer.ReactTestInstance | null = text;
  while (node && typeof node.props.onPress !== "function") node = node.parent;
  if (!node) throw new Error(`no row for ${label}`);
  return node;
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""))
    .filter(Boolean);
}

function flatStyle(
  node: ReactTestRenderer.ReactTestInstance
): Record<string, unknown> {
  return (StyleSheet.flatten(node.props.style) ?? {}) as Record<
    string,
    unknown
  >;
}

function ancestorWithPress(
  node: ReactTestRenderer.ReactTestInstance | null
): ReactTestRenderer.ReactTestInstance {
  let current = node;
  while (current && typeof current.props.onPress !== "function") {
    current = current.parent;
  }
  if (!current) throw new Error("no pressable ancestor");
  return current;
}

describe("Select interactions", () => {
  it("opens the modal on press and shows the selected option label", () => {
    const { root } = render();
    expect(root.findByType(Modal).props.visible).toBe(false);
    open(root);
    expect(root.findByType(Modal).props.visible).toBe(true);
    expect(texts(root)).toContain("Asha");
  });

  it("picking an option reports its value and closes the sheet", () => {
    const { root, onChange } = render();
    open(root);
    act(() => {
      optionRow(root, "Bala").props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith("b");
    expect(root.findByType(Modal).props.visible).toBe(false);
  });

  it("styles the selected trigger label strongly and marks the selected option with the primary colour", () => {
    const { root } = render();
    const triggerLabel = root
      .findAllByType(Text)
      .find((t) => t.props.children === "Asha");
    expect(triggerLabel).toBeDefined();
    expect(flatStyle(triggerLabel!).color).toBe(colors.textStrong);
    open(root);
    const selected = optionRow(root, "Asha").findByType(Text);
    const other = optionRow(root, "Bala").findByType(Text);
    expect(flatStyle(selected).color).toBe(colors.primary);
    expect(flatStyle(other).color).toBe(colors.textBody);
  });

  it("shows the muted placeholder while no option matches the value", () => {
    const { root } = render({ value: "missing", placeholder: "Pick one" });
    const placeholder = root
      .findAllByType(Text)
      .find((t) => t.props.children === "Pick one");
    expect(placeholder).toBeDefined();
    expect(flatStyle(placeholder!).color).toBe(colors.textMuted);
    open(root);
    const option = optionRow(root, "Asha").findByType(Text);
    expect(flatStyle(option).color).toBe(colors.textBody);
  });

  it("closes via Android back (onRequestClose)", () => {
    const { root } = render();
    open(root);
    act(() => {
      root.findByType(Modal).props.onRequestClose();
    });
    expect(root.findByType(Modal).props.visible).toBe(false);
  });

  it("closes when the scrim is pressed, but never when the sheet is tapped", () => {
    const { root } = render();
    open(root);
    // The sheet is the pressable around the sheet title; tapping it calls
    // stopPropagation and must keep it open.
    const modal = root.findByType(Modal);
    const sheetTitle = modal
      .findAllByType(Text)
      .find((t) => t.props.children === "Customer");
    expect(sheetTitle).toBeDefined();
    const sheet = ancestorWithPress(sheetTitle!);
    const stopPropagation = jest.fn();
    act(() => {
      sheet.props.onPress({ stopPropagation });
    });
    expect(stopPropagation).toHaveBeenCalled();
    expect(root.findByType(Modal).props.visible).toBe(true);

    const backdrop = ancestorWithPress(sheet.parent);
    expect(backdrop).not.toBe(sheet);
    act(() => {
      backdrop.props.onPress();
    });
    expect(root.findByType(Modal).props.visible).toBe(false);
  });

  it("renders the helper only when provided", () => {
    const withHelper = texts(
      render({ helper: "Pick the billing contact" }).root
    );
    expect(withHelper).toContain("Pick the billing contact");
    const withoutHelper = texts(render().root);
    expect(withoutHelper).toHaveLength(withHelper.length - 1);
    expect(withoutHelper).not.toContain("Pick the billing contact");
  });

  it("marks a disabled field with the sunken background and floating label mask", () => {
    const { root } = render({ disabled: true });
    const field = trigger(root);
    expect(field.props.disabled).toBe(true);
    expect(flatStyle(field).backgroundColor).toBe(colors.surfaceSunken);
    expect(root.findByType(FloatingLabel).props.maskColor).toBe(
      colors.surfaceSunken
    );
  });

  it("uses the card mask for an enabled notched field and marks focus while open", () => {
    const { root } = render();
    expect(root.findByType(FloatingLabel).props.maskColor).toBe(
      colors.surfaceCard
    );
    expect(root.findByType(FloatingLabel).props.focused).toBe(false);
    open(root);
    expect(root.findByType(FloatingLabel).props.focused).toBe(true);
  });

  it("renders without a label when none is supplied (compact height)", () => {
    const { root } = render({ label: undefined });
    expect(root.findAllByType(FloatingLabel)).toHaveLength(0);
    expect(trigger(root).props.accessibilityLabel).toBe("Select…");
  });
});

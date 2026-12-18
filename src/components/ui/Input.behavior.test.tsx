/**
 * Input focus/blur wiring, disabled vs read-only touch behaviour, multiline
 * geometry, adornment slots, stacked-label required marker and the error
 * helper styling.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { StyleSheet, Text, TextInput } from "react-native";
import { colors } from "../../theme";
import { Input, type InputProps } from "./Input";

function render(props: InputProps) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<Input {...props} />);
  });
  return renderer.root;
}

function input(root: ReactTestRenderer.ReactTestInstance) {
  return root.findByType(TextInput);
}

function fieldStyle(root: ReactTestRenderer.ReactTestInstance) {
  return StyleSheet.flatten(input(root).parent!.props.style);
}

function textOf(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) {
    return textOf((node as { props: { children?: unknown } }).props.children);
  }
  return "";
}

/** Text rendered by the field's top-level Text nodes (nested required star included once). */
function renderedLabelText(root: ReactTestRenderer.ReactTestInstance): string {
  const isNestedInText = (node: ReactTestRenderer.ReactTestInstance) => {
    let parent = node.parent;
    while (parent) {
      if (parent.type === Text) return true;
      parent = parent.parent;
    }
    return false;
  };
  return root
    .findAllByType(Text)
    .filter((t) => !isNestedInText(t))
    .map((t) => textOf(t.props.children))
    .join("");
}

describe("Input focus and blur", () => {
  it("forwards onFocus/onBlur and switches the border through the focus token", () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    const root = render({
      label: "Name",
      value: "",
      onFocus,
      onBlur,
    });
    const event = { nativeEvent: { target: 1 } } as never;
    act(() => {
      input(root).props.onFocus(event);
    });
    expect(onFocus).toHaveBeenCalledWith(event);
    expect(fieldStyle(root).borderColor).toBe(colors.borderFocus);

    act(() => {
      input(root).props.onBlur(event);
    });
    expect(onBlur).toHaveBeenCalledWith(event);
    expect(fieldStyle(root).borderColor).toBe(colors.borderDefault);
  });

  it("keeps the error border while focused so the invalid state is never hidden", () => {
    const root = render({ label: "Name", value: "", error: "Required" });
    act(() => {
      input(root).props.onFocus({} as never);
    });
    expect(fieldStyle(root).borderColor).toBe(colors.danger);
  });

  it("shows the error copy in the danger colour and drops the helper", () => {
    const root = render({
      label: "Name",
      value: "",
      helper: "As staff see it",
      error: "Name is required",
    });
    const copy = root
      .findAllByType(Text)
      .find((t) => t.props.children === "Name is required");
    expect(copy).toBeDefined();
    expect(StyleSheet.flatten(copy!.props.style).color).toBe(colors.danger);
    expect(
      root
        .findAllByType(Text)
        .some((t) => t.props.children === "As staff see it")
    ).toBe(false);
  });
});

describe("Input disabled and read-only", () => {
  it("a disabled field is sunken, not editable and not touchable", () => {
    const root = render({ label: "Name", value: "A", disabled: true });
    expect(input(root).props.editable).toBe(false);
    expect(input(root).props.pointerEvents).toBe("none");
    expect(fieldStyle(root).backgroundColor).toBe(colors.surfaceSunken);
  });

  it("editable=false blocks editing and touch without greying the field", () => {
    const root = render({
      label: "Date",
      value: "2026-10-01",
      editable: false,
    });
    expect(input(root).props.editable).toBe(false);
    expect(input(root).props.pointerEvents).toBe("none");
    expect(fieldStyle(root).backgroundColor).toBe(colors.surfaceCard);
  });

  it("an editable field receives touch", () => {
    const root = render({ label: "Name", value: "" });
    expect(input(root).props.editable).toBe(true);
    expect(input(root).props.pointerEvents).toBe("auto");
  });
});

describe("Input geometry and slots", () => {
  it("multiline drops the fixed height, gets a 96 min height and top-aligned text", () => {
    const root = render({ label: "Note", value: "", multiline: true });
    const field = fieldStyle(root);
    expect(field.minHeight).toBe(96);
    expect(field.height).toBeUndefined();
    expect(field.alignItems).toBe("flex-start");
    const style = StyleSheet.flatten(input(root).props.style);
    expect(style.textAlignVertical).toBe("top");
  });

  it("renders leading and trailing adornments", () => {
    const root = render({
      value: "15",
      leadingIcon: <Text>L</Text>,
      trailingAdornment: <Text>mins</Text>,
    });
    const labels = root.findAllByType(Text).map((t) => t.props.children);
    expect(labels).toContain("L");
    expect(labels).toContain("mins");
  });

  it("a required label renders one asterisk in stacked and notched modes", () => {
    const stacked = render({
      label: "Phone",
      value: "",
      required: true,
      floatingLabel: false,
    });
    const stackedText = renderedLabelText(stacked);
    expect(stackedText).toContain("Phone");
    expect(stackedText.match(/\*/g)).toHaveLength(1);

    const notched = render({
      label: "Phone",
      value: "",
      required: true,
    });
    const notchedText = renderedLabelText(notched);
    expect(notchedText).toContain("Phone");
    // Only the FloatingLabel handles the asterisk in notched mode — it must
    // not be duplicated above the field.
    expect(notchedText.match(/\*/g)).toHaveLength(1);
  });

  it("clear button gets the generic label when the field has no label", () => {
    const root = render({ value: "abc", clearable: true });
    const clear = root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        n.props.accessibilityLabel === "Clear"
    );
    expect(clear.length).toBeGreaterThan(0);
  });
});

/**
 * MultiSelect behaviour — multi-pick semantics (toggle without closing),
 * summary copy (placeholder → single label → "N selected"), searchable
 * filtering (case-insensitive, pinned options stay, no-match copy, reset on
 * close), the keyboard lift for the Android Modal window, and the
 * malformed-value guard.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Keyboard, Modal, StyleSheet, Text, TextInput } from "react-native";
import { MultiSelect, type MultiSelectProps } from "./MultiSelect";

const OPTIONS = [
  { value: "a", label: "Asha" },
  { value: "b", label: "Bala" },
  { value: "others", label: "Others", pinned: true },
];

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function render(props: Partial<MultiSelectProps> = {}) {
  const onChange = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <MultiSelect
        label="Employees"
        value={[]}
        onChange={onChange}
        options={OPTIONS}
        {...props}
      />
    );
  });
  mounted.push(renderer);
  return { renderer, root: renderer.root, onChange };
}

function fieldButton(root: ReactTestRenderer.ReactTestInstance) {
  const button = root.findAll(
    (n) =>
      n.props.accessibilityRole === "button" &&
      typeof n.props.onPress === "function" &&
      n.props.accessibilityLabel === "Employees"
  )[0];
  if (!button) throw new Error("no Employees field button");
  return button;
}

function open(root: ReactTestRenderer.ReactTestInstance) {
  act(() => {
    fieldButton(root).props.onPress();
  });
}

function optionChecks(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAll(
    (n) =>
      n.props.accessibilityRole === "checkbox" &&
      typeof n.props.onPress === "function"
  );
}

function optionByLabel(
  root: ReactTestRenderer.ReactTestInstance,
  label: string
) {
  const option = optionChecks(root).find(
    (n) => n.props.accessibilityLabel === label
  );
  if (!option) throw new Error(`no option for ${label}`);
  return option;
}

function pressableAround(
  root: ReactTestRenderer.ReactTestInstance,
  label: string
) {
  const leaf = root.find(
    (n) => n.props.children === label && typeof n.props.onPress !== "function"
  );
  let node: ReactTestRenderer.ReactTestInstance | null = leaf;
  while (node && typeof node.props.onPress !== "function") {
    node = node.parent;
  }
  if (!node) throw new Error(`no pressable around ${label}`);
  return node;
}

function sheetPressableStyle(
  root: ReactTestRenderer.ReactTestInstance
): Record<string, unknown> {
  let node: ReactTestRenderer.ReactTestInstance | null = pressableAround(
    root,
    "Done"
  ).parent;
  while (node && typeof node.props.onPress !== "function") {
    node = node.parent;
  }
  if (!node) throw new Error("no pressable sheet");
  return (StyleSheet.flatten(node.props.style) ?? {}) as Record<
    string,
    unknown
  >;
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""))
    .filter(Boolean);
}

function summaryText(root: ReactTestRenderer.ReactTestInstance): string {
  // The field's summary is the first Text before the Modal content.
  return texts(root)[0];
}

describe("MultiSelect — selection summary", () => {
  it("shows the placeholder when nothing is selected", () => {
    const { root } = render({ placeholder: "All employees" });
    expect(texts(root)).toContain("All employees");
  });

  it("shows the single selected option's label", () => {
    const { root } = render({ value: ["b"] });
    expect(summaryText(root)).toBe("Bala");
  });

  it("collapses two or more picks to 'N selected'", () => {
    const { root } = render({ value: ["a", "b"] });
    expect(summaryText(root)).toBe("2 selected");
  });

  it("ignores stale values that are not in options", () => {
    const { root } = render({ value: ["ghost"] });
    expect(summaryText(root)).toBe("Select…");
  });

  it("treats an undefined value defensively (no crash, zero selected)", () => {
    const { root } = render({ value: undefined as unknown as string[] });
    expect(texts(root)).toContain("Select…");
    open(root);
    expect(optionChecks(root)).toHaveLength(3);
  });
});

describe("MultiSelect — toggling", () => {
  it("adds an unselected option and keeps the sheet open", () => {
    const { root, onChange } = render();
    open(root);
    act(() => {
      optionByLabel(root, "Asha").props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith(["a"]);
    expect(root.findByType(Modal).props.visible).toBe(true);
  });

  it("removes an already-selected option", () => {
    const { root, onChange } = render({ value: ["a", "b"] });
    open(root);
    act(() => {
      optionByLabel(root, "Asha").props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith(["b"]);
  });

  it("marks selected rows checked for screen readers", () => {
    const { root } = render({ value: ["b"] });
    open(root);
    expect(optionByLabel(root, "Asha").props.accessibilityState).toEqual({
      checked: false,
    });
    expect(optionByLabel(root, "Bala").props.accessibilityState).toEqual({
      checked: true,
    });
  });

  it("normalizes plain-string options", () => {
    const { root, onChange } = render({ options: ["x", "y"] });
    open(root);
    act(() => {
      optionByLabel(root, "y").props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith(["y"]);
  });

  it("a disabled field never opens the sheet", () => {
    const { root } = render({ disabled: true });
    expect(fieldButton(root).props.disabled).toBe(true);
    expect(root.findAllByType(Modal)).toHaveLength(1);
    expect(root.findByType(Modal).props.visible).toBe(false);
  });
});

describe("MultiSelect — closing", () => {
  it("closes via Android back (onRequestClose)", () => {
    const { root } = render();
    open(root);
    expect(root.findByType(Modal).props.visible).toBe(true);
    act(() => {
      root.findByType(Modal).props.onRequestClose();
    });
    expect(root.findByType(Modal).props.visible).toBe(false);
  });

  it("closes via the Done button without changing the selection", () => {
    const { root, onChange } = render({ value: ["a"] });
    open(root);
    const done = pressableAround(root, "Done");
    act(() => {
      done.props.onPress();
    });
    expect(root.findByType(Modal).props.visible).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("MultiSelect — searchable", () => {
  it("filters options case-insensitively and keeps pinned rows visible", () => {
    const { root } = render({ searchable: true });
    open(root);
    act(() => {
      root.findByType(TextInput).props.onChangeText("  ASH ");
    });
    const labels = optionChecks(root).map((n) => n.props.accessibilityLabel);
    expect(labels).toEqual(["Asha", "Others"]);
  });

  it("shows a no-match line naming the trimmed query when nothing matches", () => {
    const { root } = render({ searchable: true });
    open(root);
    act(() => {
      root.findByType(TextInput).props.onChangeText(" zzz ");
    });
    expect(texts(root)).toContain('No match for "zzz".');
    expect(optionChecks(root).map((n) => n.props.accessibilityLabel)).toEqual([
      "Others",
    ]);
  });

  it("clears the search query when the sheet closes and reopens", () => {
    const { root } = render({ searchable: true });
    open(root);
    act(() => {
      root.findByType(TextInput).props.onChangeText("ash");
    });
    expect(optionChecks(root)).toHaveLength(2);
    act(() => {
      root.findByType(Modal).props.onRequestClose();
    });
    open(root);
    expect(root.findByType(TextInput).props.value).toBe("");
    expect(optionChecks(root)).toHaveLength(3);
  });

  it("shows no search box when not searchable", () => {
    const { root } = render();
    open(root);
    expect(root.findAllByType(TextInput)).toHaveLength(0);
  });
});

describe("MultiSelect — keyboard lift", () => {
  let addListener: jest.SpyInstance;
  let removes: jest.Mock[];

  beforeEach(() => {
    removes = [];
    addListener = jest.spyOn(Keyboard, "addListener").mockImplementation(() => {
      const remove = jest.fn();
      removes.push(remove);
      return { remove } as never;
    });
  });

  afterEach(() => {
    addListener.mockRestore();
  });

  it("registers keyboard listeners only while searchable and lifts the sheet on show", () => {
    const { root, renderer } = render({ searchable: true });
    // show + hide listeners
    expect(addListener).toHaveBeenCalledWith(
      "keyboardDidShow",
      expect.any(Function)
    );
    expect(addListener).toHaveBeenCalledWith(
      "keyboardDidHide",
      expect.any(Function)
    );
    open(root);

    const showCall = addListener.mock.calls.find(
      (c) => c[0] === "keyboardDidShow"
    )!;
    const hideCall = addListener.mock.calls.find(
      (c) => c[0] === "keyboardDidHide"
    )!;

    const KEYBOARD_HEIGHT = 300;
    act(() => {
      (showCall[1] as (e: unknown) => void)({
        endCoordinates: { height: KEYBOARD_HEIGHT },
      });
    });
    // The sheet is lifted by the keyboard height and capped to fit above it.
    expect(sheetPressableStyle(root).marginBottom).toBe(KEYBOARD_HEIGHT);

    act(() => {
      (hideCall[1] as (e: unknown) => void)({});
    });
    expect(sheetPressableStyle(root).marginBottom).toBe(0);

    act(() => renderer.unmount());
    const idx = mounted.indexOf(renderer);
    if (idx >= 0) mounted.splice(idx, 1);
    expect(removes).toHaveLength(2);
    expect(removes[0]).toHaveBeenCalled();
    expect(removes[1]).toHaveBeenCalled();
  });

  it("does not register keyboard listeners when not searchable", () => {
    render({ searchable: false });
    expect(addListener).not.toHaveBeenCalled();
  });
});

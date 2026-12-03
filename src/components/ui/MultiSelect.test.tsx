/**
 * MultiSelect — the notched-label default (2026-11). The multi-select shares
 * `Input`/`Select`'s field pattern, so its label must sit in the border gap
 * like theirs; the picker itself (the modal list) is out of scope here.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { FloatingLabel } from "./FloatingLabel";
import { MultiSelect } from "./MultiSelect";

function renderSelect(
  props: Partial<React.ComponentProps<typeof MultiSelect>> = {}
): ReactTestRenderer.ReactTestRenderer {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <MultiSelect
        label="Employees"
        value={[]}
        onChange={jest.fn()}
        options={[{ value: "a", label: "Asha" }]}
        placeholder="All employees"
        {...props}
      />
    );
  });
  return renderer;
}

/** Every explicit height in the tree, flattened. */
function heights(renderer: ReactTestRenderer.ReactTestRenderer): number[] {
  return renderer.root
    .findAll((n) => n.props.style)
    .map((n) => StyleSheet.flatten(n.props.style))
    .map((style) => style?.height)
    .filter((h): h is number => typeof h === "number");
}

describe("MultiSelect default", () => {
  it("notches the label into the border", () => {
    expect(renderSelect().root.findAllByType(FloatingLabel)).toHaveLength(1);
  });

  it("stacks the label only when the caller opts out", () => {
    const renderer = renderSelect({ floatingLabel: false });
    expect(renderer.root.findAllByType(FloatingLabel)).toHaveLength(0);
    expect(
      renderer.root.findAll(
        (n) => n.type === Text && n.props.children === "Employees"
      )
    ).toHaveLength(1);
  });

  it("keeps a label-less picker at the compact height", () => {
    expect(heights(renderSelect())).toContain(56);
    expect(heights(renderSelect({ label: undefined }))).not.toContain(56);
  });
});

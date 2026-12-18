/**
 * FormSectionCard — renders the optional Required * badge only when asked and
 * always renders its title, subtitle, divider and children.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { FormSectionCard } from "./FormSectionCard";

function render(required?: boolean) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <FormSectionCard
        icon={null}
        title="Service location"
        subtitle="Where is the job?"
        required={required}
      >
        <Text>child field</Text>
      </FormSectionCard>
    );
  });
  return renderer;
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

describe("FormSectionCard", () => {
  it("renders title, subtitle, children and no Required badge by default", () => {
    const renderer = render();
    const copy = texts(renderer);
    expect(copy).toEqual(
      expect.arrayContaining([
        "Service location",
        "Where is the job?",
        "child field",
      ])
    );
    expect(copy).not.toContain("Required *");
  });

  it("renders the Required * badge when required", () => {
    const renderer = render(true);
    expect(texts(renderer)).toContain("Required *");
  });
});

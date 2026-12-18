/**
 * ProfileScreen (auth step 3) — capturing the business profile.
 *
 * Purely presentational: the parent owns the draft and submits it. These
 * tests pin the validation contract (all four fields required, whitespace is
 * empty, editing a field clears only its own error) and the submit button's
 * loading posture (disabled + "Setting up…" while the API call is airborne).
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button, Input, Select } from "../../../components/ui";
import { ProfileScreen } from "./ProfileScreen";
import type { BusinessProfile } from "../types";

const EMPTY: BusinessProfile = {
  businessName: "",
  ownerName: "",
  city: "",
  stateCode: "",
};

const VALID: BusinessProfile = {
  businessName: "Cool Air AC Services",
  ownerName: "Ravi Kumar",
  city: "Mumbai",
  stateCode: "MH",
};

type Props = Parameters<typeof ProfileScreen>[0];

function render(props: Partial<Props> = {}) {
  const merged: Props = {
    profile: EMPTY,
    onChange: jest.fn(),
    onFinish: jest.fn(),
    ...props,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<ProfileScreen {...merged} />);
  });
  return { renderer, root: renderer.root, props: merged };
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .flatMap((node) => [node.props.children])
    .flat()
    .filter((child): child is string => typeof child === "string");
}

function field(root: ReactTestRenderer.ReactTestInstance, label: string) {
  const input = root
    .findAllByType(Input)
    .find((node) => node.props.label === label);
  if (!input) throw new Error(`Input "${label}" not rendered`);
  return input;
}

function cta(root: ReactTestRenderer.ReactTestInstance) {
  const button = root
    .findAllByType(Button)
    .find(
      (node) =>
        node.props.children === "Start using Fenzit" ||
        node.props.children === "Setting up…"
    );
  if (!button) throw new Error("CTA not rendered");
  return button;
}

describe("validation before finishing setup", () => {
  it("blocks an empty profile and flags all four fields", () => {
    const { root, props } = render();

    act(() => {
      cta(root).props.onPress();
    });

    expect(props.onFinish).not.toHaveBeenCalled();
    const shown = texts(root);
    expect(shown).toContain("Enter your business name.");
    expect(shown).toContain("Enter your name.");
    expect(shown).toContain("Enter your city.");
    expect(shown).toContain("Select your state.");
    expect(field(root, "Business name").props.error).toBe(
      "Enter your business name."
    );
    expect(field(root, "Your name").props.error).toBe("Enter your name.");
    expect(field(root, "City").props.error).toBe("Enter your city.");
  });

  it("treats whitespace-only values as empty", () => {
    const { root, props } = render({
      profile: {
        businessName: "   ",
        ownerName: "\t",
        city: " \n ",
        stateCode: "  ",
      },
    });

    act(() => {
      cta(root).props.onPress();
    });

    expect(props.onFinish).not.toHaveBeenCalled();
    const shown = texts(root);
    expect(shown).toContain("Enter your business name.");
    expect(shown).toContain("Enter your name.");
    expect(shown).toContain("Enter your city.");
    expect(shown).toContain("Select your state.");
  });

  it("reports only the missing field when the rest is valid", () => {
    const { root, props } = render({
      profile: { ...VALID, city: "" },
    });

    act(() => {
      cta(root).props.onPress();
    });

    expect(props.onFinish).not.toHaveBeenCalled();
    const shown = texts(root);
    expect(shown).toContain("Enter your city.");
    expect(shown).not.toContain("Enter your name.");
    expect(shown).not.toContain("Enter your business name.");
    expect(shown).not.toContain("Select your state.");
  });

  it("calls onFinish once for a complete valid profile", () => {
    const { root, props } = render({ profile: VALID });

    act(() => {
      cta(root).props.onPress();
    });

    expect(props.onFinish).toHaveBeenCalledTimes(1);
  });
});

describe("field editing", () => {
  it("passes each field patch to onChange", () => {
    const onChange = jest.fn();
    const { root } = render({ profile: VALID, onChange });

    act(() => {
      field(root, "Business name").props.onChangeText("New Co");
    });
    act(() => {
      field(root, "Your name").props.onChangeText("Asha");
    });
    act(() => {
      field(root, "City").props.onChangeText("Pune");
    });
    act(() => {
      root.findByType(Select).props.onChange("KA");
    });

    expect(onChange.mock.calls).toEqual([
      [{ businessName: "New Co" }],
      [{ ownerName: "Asha" }],
      [{ city: "Pune" }],
      [{ stateCode: "KA" }],
    ]);
  });

  it("editing a field clears its own validation error without touching the others", () => {
    const { root } = render();
    act(() => {
      cta(root).props.onPress();
    });

    act(() => {
      field(root, "City").props.onChangeText("Mumbai");
    });

    expect(field(root, "City").props.error).toBeUndefined();
    expect(field(root, "Your name").props.error).toBe("Enter your name.");
    expect(field(root, "Business name").props.error).toBe(
      "Enter your business name."
    );
    expect(texts(root)).toContain("Select your state.");
  });

  it("choosing a state clears the state error", () => {
    const { root } = render();
    act(() => {
      cta(root).props.onPress();
    });
    expect(texts(root)).toContain("Select your state.");

    act(() => {
      root.findByType(Select).props.onChange("MH");
    });

    expect(texts(root)).not.toContain("Select your state.");
  });
});

describe("server error and loading posture", () => {
  it("shows the server error from a failed setup call", () => {
    const { root } = render({
      profile: VALID,
      serverError: "Could not create your company. Try again.",
    });

    expect(texts(root)).toContain("Could not create your company. Try again.");
  });

  it("shows no server error block by default", () => {
    const { root } = render({ profile: VALID });
    expect(texts(root)).not.toContain(
      "Could not create your company. Try again."
    );
  });

  it("disables the CTA, relabels it and drops the arrow while submitting", () => {
    const { root } = render({ profile: VALID, submitting: true });
    const button = cta(root);

    expect(button.props.children).toBe("Setting up…");
    expect(button.props.disabled).toBe(true);
    expect(button.props.trailingIcon).toBeUndefined();
  });

  it("enables the CTA with its arrow when idle", () => {
    const { root } = render({ profile: VALID });
    const button = cta(root);

    expect(button.props.children).toBe("Start using Fenzit");
    expect(button.props.disabled).toBe(false);
    expect(button.props.trailingIcon).not.toBeUndefined();
  });
});

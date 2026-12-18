/**
 * OtpInput behaviour beyond the Android keyboard subscription:
 *   - one hidden input drives N boxes; non-digits are stripped and input is
 *     capped at `length`;
 *   - `onFilled` fires exactly once per completed code (even if the parent
 *     passes a fresh callback identity mid-verification), and can fire again
 *     after the code is cleared and re-entered;
 *   - the active box shows a caret while focused, filled boxes show their
 *     digits, and the error flag switches digit/caret/underline to danger;
 *   - Android keyboard hide blurs only a focused input; unmount blurs and
 *     dismisses the keyboard only when this input still holds focus.
 */
import React from "react";
import { Keyboard, Platform, StyleSheet, Text, TextInput } from "react-native";
import type { ReactTestInstance } from "react-test-renderer";
import ReactTestRenderer, { act, create } from "react-test-renderer";
import { colors, palette } from "../../../theme";
import { OtpInput } from "./OtpInput";

const realOs = Platform.OS;
function useOs(os: "android" | "ios") {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
}

let focusSpy: jest.SpyInstance;
let blurSpy: jest.SpyInstance;
let isFocusedSpy: jest.SpyInstance;

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(props: Partial<Parameters<typeof OtpInput>[0]> = {}) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <OtpInput
        value=""
        onChange={() => {}}
        length={4}
        autoFocus={false}
        {...props}
      />
    );
  });
  mounted.push(renderer);
  return renderer;
}

function flatText(node: ReactTestInstance): string {
  const children = node.props.children;
  return Array.isArray(children)
    ? children.map((c: unknown) => (c == null ? "" : String(c))).join("")
    : String(children ?? "");
}

function texts(root: ReactTestInstance): string[] {
  return root.findAllByType(Text).map(flatText);
}

function flattenedStyle(style: unknown): Record<string, unknown> {
  return (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
}

function styleOf(node: ReactTestInstance): Record<string, unknown> {
  return flattenedStyle(node.props.style);
}

const BOX_BACKGROUNDS: unknown[] = [
  palette.blue50,
  colors.surfaceCard,
  palette.red50,
];
const CARET_BACKGROUNDS: unknown[] = [colors.textStrong, colors.danger];

/** Each cell is a box View holding its content (digit/caret/dot) + underline. */
function cellBoxes(root: ReactTestInstance): ReactTestInstance[] {
  return root.findAll((node) => {
    if (node.type === Text || node.props.style == null) return false;
    if (!BOX_BACKGROUNDS.includes(styleOf(node).backgroundColor)) return false;
    const children = node.children ?? [];
    return (
      children.length === 2 &&
      children.every((child) => typeof child !== "string")
    );
  });
}

function cellContent(box: ReactTestInstance): ReactTestInstance | null {
  const first = box.children[0];
  return first && typeof first !== "string" ? first : null;
}

/** Visible carets are the token-colored content views of the cells. */
function carets(root: ReactTestInstance): ReactTestInstance[] {
  return cellBoxes(root)
    .map(cellContent)
    .filter((node): node is ReactTestInstance => {
      if (!node || node.type === Text) return false;
      return CARET_BACKGROUNDS.includes(styleOf(node).backgroundColor);
    });
}

let addListenerSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  useOs("ios");
  addListenerSpy = jest.spyOn(Keyboard, "addListener");
  jest.spyOn(Keyboard, "dismiss").mockImplementation(() => {});
  focusSpy = jest
    .spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus")
    .mockImplementation(() => {});
  blurSpy = jest
    .spyOn(TextInput.prototype as unknown as { blur: () => void }, "blur")
    .mockImplementation(() => {});
  isFocusedSpy = jest
    .spyOn(
      TextInput.prototype as unknown as { isFocused: () => boolean },
      "isFocused"
    )
    .mockReturnValue(false);
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
  Object.defineProperty(Platform, "OS", { value: realOs, configurable: true });
  addListenerSpy.mockRestore();
  jest.restoreAllMocks();
});

describe("typing and display", () => {
  it("strips non-digits and caps the value at the requested length", () => {
    const onChange = jest.fn();
    const renderer = render({ onChange, length: 4 });
    const input = renderer.root.findByType(TextInput);

    act(() => {
      input.props.onChangeText("12a-34 567");
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("1234");
  });

  it("accepts a pasted whole code and normalizes it the same way", () => {
    const onChange = jest.fn();
    const renderer = render({ onChange, length: 6 });
    const input = renderer.root.findByType(TextInput);

    act(() => {
      input.props.onChangeText(" 0 1 2 3 4 5 ");
    });

    expect(onChange).toHaveBeenCalledWith("012345");
  });

  it("renders a digit per entered character and placeholder dots for the rest", () => {
    const renderer = render({ value: "12", length: 4 });
    const shown = texts(renderer.root);

    expect(shown).toContain("1");
    expect(shown).toContain("2");
    // Two filled digits only — no placeholder text such as "0" leaks in.
    expect(shown.filter((t) => /^[0-9]$/.test(t))).toEqual(["1", "2"]);
  });

  it("exposes the OTP-friendly hidden input contract", () => {
    const renderer = render({ value: "", length: 4, autoFocus: true });
    const input = renderer.root.findByType(TextInput);

    expect(input.props.keyboardType).toBe("number-pad");
    expect(input.props.maxLength).toBe(4);
    expect(input.props.textContentType).toBe("oneTimeCode");
    expect(input.props.autoComplete).toBe("one-time-code"); // iOS
    expect(input.props.autoFocus).toBe(true);
    expect(input.props.accessibilityLabel).toBe("One-time password");
  });

  it("uses Android's sms-otp autocomplete on Android", () => {
    useOs("android");
    const renderer = render({ value: "", length: 4 });
    expect(renderer.root.findByType(TextInput).props.autoComplete).toBe(
      "sms-otp"
    );
  });

  it("shows exactly one caret while focused and none after blur", () => {
    const renderer = render({ value: "", length: 4 });
    const input = renderer.root.findByType(TextInput);

    // Unfocused empty: four quiet dots, no caret.
    expect(texts(renderer.root)).toEqual([]);
    expect(carets(renderer.root)).toHaveLength(0);

    act(() => {
      input.props.onFocus();
    });
    expect(carets(renderer.root)).toHaveLength(1);

    act(() => {
      input.props.onBlur();
    });
    expect(carets(renderer.root)).toHaveLength(0);
  });

  it("switches digit and caret error colors on when `error` is true and off when false", () => {
    const okDigits = render({ value: "12", length: 4, error: false });
    expect(
      okDigits.root.findAllByType(Text).map((node) => styleOf(node).color)
    ).toEqual([colors.textStrong, colors.textStrong]);

    const badDigits = render({ value: "12", length: 4, error: true });
    expect(
      badDigits.root.findAllByType(Text).map((node) => styleOf(node).color)
    ).toEqual([colors.danger, colors.danger]);

    const okCaret = render({ value: "", length: 4, error: false });
    act(() => {
      okCaret.root.findByType(TextInput).props.onFocus();
    });
    expect(
      carets(okCaret.root).map((node) => styleOf(node).backgroundColor)
    ).toEqual([colors.textStrong]);

    const badCaret = render({ value: "", length: 4, error: true });
    act(() => {
      badCaret.root.findByType(TextInput).props.onFocus();
    });
    expect(
      carets(badCaret.root).map((node) => styleOf(node).backgroundColor)
    ).toEqual([colors.danger]);
  });
});

describe("onFilled", () => {
  it("does not fire for an incomplete code", () => {
    const onFilled = jest.fn();
    render({ value: "123", length: 4, onFilled });
    expect(onFilled).not.toHaveBeenCalled();
  });

  it("fires once with the full code", () => {
    const onFilled = jest.fn();
    render({ value: "1234", length: 4, onFilled });
    expect(onFilled).toHaveBeenCalledTimes(1);
    expect(onFilled).toHaveBeenCalledWith("1234");
  });

  it("does not re-fire when the parent passes a new callback identity for the same code", () => {
    const first = jest.fn();
    const second = jest.fn();
    const renderer = render({ value: "1234", length: 4, onFilled: first });
    expect(first).toHaveBeenCalledTimes(1);

    act(() => {
      renderer.update(
        <OtpInput
          value="1234"
          onChange={() => {}}
          length={4}
          autoFocus={false}
          onFilled={second}
        />
      );
    });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it("fires again after the code is cleared and re-entered, including a reset to the same code", () => {
    const onFilled = jest.fn();
    const renderer = render({ value: "1234", length: 4, onFilled });
    expect(onFilled).toHaveBeenCalledTimes(1);

    act(() => {
      renderer.update(
        <OtpInput
          value=""
          onChange={() => {}}
          length={4}
          autoFocus={false}
          onFilled={onFilled}
        />
      );
    });
    act(() => {
      renderer.update(
        <OtpInput
          value="1234"
          onChange={() => {}}
          length={4}
          autoFocus={false}
          onFilled={onFilled}
        />
      );
    });

    expect(onFilled).toHaveBeenCalledTimes(2);
  });

  it("fires again when a different complete code replaces the old one", () => {
    const onFilled = jest.fn();
    const renderer = render({ value: "1234", length: 4, onFilled });

    act(() => {
      renderer.update(
        <OtpInput
          value="5678"
          onChange={() => {}}
          length={4}
          autoFocus={false}
          onFilled={onFilled}
        />
      );
    });

    expect(onFilled).toHaveBeenCalledTimes(2);
    expect(onFilled).toHaveBeenLastCalledWith("5678");
  });

  it("works without an onFilled callback", () => {
    expect(() => render({ value: "1234", length: 4 })).not.toThrow();
  });
});

describe("focus and keyboard lifecycle on Android", () => {
  it("tapping the wrapper focuses the hidden input", () => {
    useOs("android");
    const renderer = render({});
    const pressable = renderer.root.findAll(
      (node) => typeof node.props.onPress === "function"
    )[0];

    act(() => {
      pressable.props.onPress();
    });

    expect(focusSpy).toHaveBeenCalledTimes(1);
  });

  it("keyboardDidHide blurs a focused input and drops the active state", () => {
    useOs("android");
    isFocusedSpy.mockReturnValue(true);
    const renderer = render({});
    act(() => {
      renderer.root.findByType(TextInput).props.onFocus();
    });
    const handler = addListenerSpy.mock.calls[0][1] as () => void;

    act(() => {
      handler();
    });

    expect(blurSpy).toHaveBeenCalledTimes(1);
    expect(carets(renderer.root)).toHaveLength(0);
  });

  it("keyboardDidHide does not blur an input that is not focused", () => {
    useOs("android");
    isFocusedSpy.mockReturnValue(false);
    render({});
    const handler = addListenerSpy.mock.calls[0][1] as () => void;

    act(() => {
      handler();
    });

    expect(blurSpy).not.toHaveBeenCalled();
  });

  it("unmounting while focused blurs and dismisses the keyboard", () => {
    useOs("android");
    isFocusedSpy.mockReturnValue(true);
    const renderer = render({});

    act(() => {
      renderer.unmount();
    });
    mounted.splice(mounted.indexOf(renderer), 1);

    expect(blurSpy).toHaveBeenCalledTimes(1);
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
  });

  it("unmounting while unfocused leaves the next screen's keyboard alone", () => {
    useOs("android");
    isFocusedSpy.mockReturnValue(false);
    const renderer = render({});

    act(() => {
      renderer.unmount();
    });
    mounted.splice(mounted.indexOf(renderer), 1);

    expect(blurSpy).not.toHaveBeenCalled();
    expect(Keyboard.dismiss).not.toHaveBeenCalled();
  });
});

/**
 * ForcedUpdateScreen — the store-open action, failure/retry alert, missing
 * link guard, Android back exit, and per-platform failure copy.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { BackHandler, Linking, Platform, Text } from "react-native";
import { ForcedUpdateScreen } from "./ForcedUpdateScreen";

const realOS = Platform.OS;

function render(
  props: Partial<React.ComponentProps<typeof ForcedUpdateScreen>> = {}
) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <ForcedUpdateScreen
        message="Please update the Fenzit app to continue."
        requiredVersion="1.5.0"
        {...props}
      />
    );
  });
  return renderer.root;
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""));
}

function updateButton(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAll(
    (n) =>
      n.props.testID === "forced-update-button" &&
      typeof n.props.onPress === "function"
  )[0];
}

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: realOS, configurable: true });
  jest.restoreAllMocks();
});

describe("ForcedUpdateScreen store link", () => {
  it("enables the button, opens the exact store URL, and shows no missing-link hint", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    const root = render({
      storeUrl: "https://play.google.com/store/apps/details?id=x",
    });
    const btn = updateButton(root);
    expect(btn.props.disabled).toBe(false);
    expect(btn.props.accessibilityHint).toBeUndefined();
    expect(texts(root)).not.toContain(
      "Update link is not set yet. Please try again later."
    );

    await act(async () => {
      await btn.props.onPress();
    });
    expect(openURL).toHaveBeenCalledWith(
      "https://play.google.com/store/apps/details?id=x"
    );
    expect(texts(root).some((t) => t.includes("Could not open the"))).toBe(
      false
    );
  });

  it("shows the platform error alert on failure and clears it on a later success", async () => {
    const expected =
      Platform.OS === "android"
        ? "Could not open the Play Store. Open it yourself and search for Fenzit."
        : "Could not open the App Store. Open it yourself and search for Fenzit.";
    const openURL = jest
      .spyOn(Linking, "openURL")
      .mockRejectedValueOnce(new Error("no store"))
      .mockResolvedValueOnce(undefined);
    openURL.mockClear();
    const root = render({ storeUrl: "https://apps.apple.com/app/id1" });
    await act(async () => {
      await updateButton(root).props.onPress();
    });
    expect(texts(root)).toContain(expected);
    const alert = root.findAll(
      (n) => n.props.accessibilityRole === "alert" && n.type === Text
    );
    expect(alert.length).toBeGreaterThan(0);

    await act(async () => {
      await updateButton(root).props.onPress();
    });
    expect(texts(root)).not.toContain(expected);
    expect(openURL).toHaveBeenCalledTimes(2);
  });

  it("disables the button and explains the missing link when storeUrl is empty", () => {
    const root = render();
    const btn = updateButton(root);
    expect(btn.props.disabled).toBe(true);
    expect(btn.props.accessibilityHint).toBe(
      "Update link is not set yet. Please try again later."
    );
    expect(texts(root)).toContain(
      "Update link is not set yet. Please try again later."
    );
  });

  it("Android back exits the app", () => {
    const exitApp = jest
      .spyOn(BackHandler, "exitApp")
      .mockImplementation(() => {});
    const root = render();
    const modal = root.findAll(
      (n) =>
        typeof n.props.onRequestClose === "function" && n.props.visible === true
    )[0];
    expect(modal).toBeDefined();
    act(() => modal.props.onRequestClose());
    expect(exitApp).toHaveBeenCalled();
  });
});

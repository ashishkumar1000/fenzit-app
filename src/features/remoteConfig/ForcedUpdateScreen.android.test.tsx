/**
 * ForcedUpdateScreen failure copy on Android (Platform.OS is read at module
 * load, so this file sets it before requiring the screen).
 */
import { Platform, Text } from "react-native";
Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
const React = require("react") as typeof import("react");
const { act, create } =
  require("react-test-renderer") as typeof import("react-test-renderer");
const { Linking } = require("react-native") as typeof import("react-native");
const { ForcedUpdateScreen } =
  require("./ForcedUpdateScreen") as typeof import("./ForcedUpdateScreen");

it("names the Play Store when Android cannot open the store link", async () => {
  jest.spyOn(Linking, "openURL").mockRejectedValueOnce(new Error("no store"));
  let root!: import("react-test-renderer").ReactTestRenderer;
  await act(async () => {
    root = create(
      <ForcedUpdateScreen
        message="Update"
        requiredVersion="1.0.0"
        storeUrl="https://play.example/x"
      />
    );
  });
  const btn = root.root.findAll(
    (n) =>
      n.props.testID === "forced-update-button" &&
      typeof n.props.onPress === "function"
  )[0];
  await act(async () => {
    await btn.props.onPress();
  });
  const shown = root.root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""));
  expect(shown).toContain(
    "Could not open the Play Store. Open it yourself and search for Fenzit."
  );
  jest.restoreAllMocks();
});

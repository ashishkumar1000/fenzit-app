/**
 * SettingsRow — the compact row shared by the Account tab and its child
 * screens. The one thing worth pinning here is its text role: the row label
 * is the app's compact-row title (`bodyStrong`), not body regular. The
 * 2026-11 build shipped it regular, which read a weight lighter than every
 * other list row in the app (owner report, 2026-11-29).
 */
import { StyleSheet } from "react-native";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { SettingsRow } from "./SettingsRow";
import { colors, typography } from "../theme";

function mount(
  title: string,
  props: Partial<React.ComponentProps<typeof SettingsRow>> = {}
) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <SettingsRow
        icon={<></>}
        iconBg={colors.surfaceSunken}
        title={title}
        onPress={() => {}}
        {...props}
      />
    );
  });
  const titleNode = renderer.root.findAll((n) => n.props.children === title)[0];
  return { renderer, titleNode };
}

describe("SettingsRow label", () => {
  it("uses the app's compact-row title role (semibold 16)", () => {
    const { titleNode } = mount("Employees");
    const style = StyleSheet.flatten(titleNode.props.style);
    expect(style.fontSize).toBe(typography.bodyStrong.fontSize);
    expect(style.fontWeight).toBe(typography.bodyStrong.fontWeight);
    expect(style.fontSize).toBe(typography.body.fontSize);
  });

  it("keeps the destructive row red without changing the role", () => {
    const { titleNode } = mount("Delete account", { danger: true });
    const style = StyleSheet.flatten(titleNode.props.style);
    expect(style.color).toBe(colors.danger);
    expect(style.fontWeight).toBe(typography.bodyStrong.fontWeight);
  });
});

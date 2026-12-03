/**
 * SettingsGroup — one card per settings group, with its rows separated by
 * hairline inset dividers. Pairs with SettingsRow: a group of three rows
 * reads as one list (the compact pattern) instead of three stacked cards.
 *
 * Null/false children are dropped before separators are drawn, so a
 * conditional row (e.g. "Your team") never leaves a stray divider.
 */
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Card } from "./ui";
import { colors, layout } from "../theme";

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** The divider starts where the text starts — the layout token owns the inset. */
const DIVIDER_INSET = layout.settingsDividerInset;

export function SettingsGroup({ children, style }: Props) {
  const rows = Children.toArray(children).filter(
    (child) => child !== null && child !== undefined && isValidElement(child)
  );

  return (
    <Card padding="none" style={[styles.group, style]}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {row}
          {index < rows.length - 1 ? <View style={styles.divider} /> : null}
        </Fragment>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  group: {
    overflow: "hidden",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: DIVIDER_INSET,
    backgroundColor: colors.borderSubtle,
  },
});

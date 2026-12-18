/**
 * SettingsRow — the compact settings-list row shared by the Account tab and
 * its child screens. 56px tall, 32px tinted icon square, one-line label with
 * an optional muted trailing value or state pill, and a chevron when the row
 * navigates. The row is not a Card: SettingsGroup owns the surface and draws
 * the hairline dividers, so a group reads as one list instead of N cards.
 *
 * Pass `danger` for a destructive row (red label; the icon keeps its tint).
 * The accessibility label carries the trailing value too — a screen reader
 * hears "Leave, 2 to review", never a separate number node.
 */
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { Badge } from "./ui";
import { colors, radius, spacing, typography, layout } from "../theme";

export type SettingsTrailingTone = "danger" | "warning" | "success" | "neutral";

type Props = {
  icon: ReactNode;
  iconBg: string;
  title: string;
  /** Optional second line (kept short; the Account home does not use it). */
  subtitle?: string;
  /** Muted value shown before the chevron, e.g. "200" or "4 offices". */
  trailingText?: string;
  /** State pill shown before the chevron, e.g. "2 to review" or "42". */
  trailingBadge?: { text: string; tone: SettingsTrailingTone };
  /** Destructive row: red label (icon tint is unchanged). */
  danger?: boolean;
  onPress?: () => void;
  /** Override the composed screen-reader label (defaults to title + value). */
  accessibilityLabel?: string;
  testID?: string;
};

const BADGE_STATUS = {
  danger: { status: "cancelled", tone: "solid" },
  warning: { status: "scheduled", tone: "soft" },
  success: { status: "done", tone: "soft" },
  neutral: { status: "neutral", tone: "soft" },
} as const;

export function SettingsRow({
  icon,
  iconBg,
  title,
  subtitle,
  trailingText,
  trailingBadge,
  danger = false,
  onPress,
  accessibilityLabel,
  testID,
}: Props) {
  const trailingLabel = trailingBadge?.text ?? trailingText;
  const label =
    accessibilityLabel ??
    (trailingLabel ? `${title}, ${trailingLabel}` : title);
  const badge = trailingBadge ? BADGE_STATUS[trailingBadge.tone] : null;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed && onPress ? styles.pressed : null,
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: iconBg }]}>{icon}</View>

      <View style={styles.texts}>
        <Text
          style={[styles.title, danger ? styles.dangerText : null]}
          numberOfLines={2}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {trailingText && !trailingBadge ? (
        <Text style={styles.trailingText} numberOfLines={1}>
          {trailingText}
        </Text>
      ) : null}

      {trailingBadge && badge ? (
        <Badge status={badge.status} tone={badge.tone} size="sm">
          {trailingBadge.text}
        </Badge>
      ) : null}

      {onPress ? (
        <ChevronRight
          size={18}
          color={danger ? colors.danger : colors.textMuted}
          strokeWidth={2}
        />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: layout.settingsRowH,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s3,
    paddingHorizontal: spacing.s4,
    paddingVertical: spacing.s2,
  },
  pressed: {
    opacity: 0.72,
  },
  iconBox: {
    width: spacing.s8,
    height: spacing.s8,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: {
    flex: 1,
    gap: spacing.s1 / 2,
  },
  title: {
    // The app's compact-row title (TechnicianRow, PayslipRow, ReportRow) —
    // body regular here read a weight lighter than every other list row.
    ...typography.bodyStrong,
    color: colors.textStrong,
  },
  subtitle: {
    // Every other list's secondary line is bodySm (employee phone, job meta).
    ...typography.bodySm,
    color: colors.textMuted,
  },
  dangerText: {
    color: colors.danger,
  },
  trailingText: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
});

import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { ArrowRight, CalendarDays, Phone } from "lucide-react-native";
import Svg, { Circle } from "react-native-svg";
import { Button } from "../../components/ui/Button";
import { colors, radius, spacing, typography } from "../../theme";
import { formatExpiryDateIst } from "../remoteConfig/subscriptionDate";
import { formatSupportPhone } from "../remoteConfig/supportPhone";
import { TrialModalShell } from "./TrialModalShell";

const REMINDER_DAYS = 7;
const RING_SIZE = 140;
const RING_STROKE = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * The final-week renewal reminder (approved Stitch design, 2026-12-01).
 * Calm amber urgency, deliberately distinct from the celebratory welcome.
 * The server decides `renewalDue`; this card only shows and dismisses.
 */
export function TrialRenewalReminder({
  daysLeft,
  endsAt,
  supportPhone,
  onDismiss,
}: {
  daysLeft: number;
  endsAt: string;
  supportPhone: string;
  onDismiss: () => void;
}) {
  const [linkError, setLinkError] = useState<string | null>(null);

  const days = Math.max(daysLeft, 0);
  const fraction = Math.min(days, REMINDER_DAYS) / REMINDER_DAYS;
  const dashOffset = RING_CIRCUMFERENCE * (1 - fraction);
  // `daysLeft` is whole days rounded up, so 0 means hours are left today — the
  // headline must not say "tomorrow" over a card that prints today's date.
  const headline =
    days === 0
      ? "Your plan ends today."
      : days === 1
        ? "Your plan ends tomorrow."
        : `Your plan ends in ${days} days.`;
  const ringNumber = String(Math.max(days, 1));
  const ringLabel = days <= 1 ? "Day left" : "Days left";
  const endDate = formatExpiryDateIst(endsAt) ?? endsAt;
  const supportPhoneLabel = formatSupportPhone(supportPhone);

  const callSupport = () => {
    setLinkError(null);
    Linking.openURL(`tel:${supportPhone.replace(/ /g, "")}`).catch(() =>
      setLinkError(
        `Could not open the phone app. Call ${supportPhoneLabel} yourself.`
      )
    );
  };

  return (
    <TrialModalShell testID="trial-renewal-reminder" onRequestClose={onDismiss}>
      <View style={styles.hero}>
        <View style={styles.pill}>
          <View style={styles.pillDot} />
          <Text style={styles.pillText}>Plan ending soon</Text>
        </View>

        <View style={styles.ringWrap}>
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={colors.status.scheduled.border}
              strokeWidth={RING_STROKE}
              fill="none"
            />
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              stroke={colors.warning}
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              strokeDasharray={`${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`}
              strokeDashoffset={dashOffset}
              fill="none"
              transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
            />
          </Svg>
          <View style={styles.ringBadge}>
            <CalendarDays size={16} color={colors.onPrimary} />
          </View>
          <View style={styles.ringText}>
            <Text style={styles.ringNumber}>{ringNumber}</Text>
            <Text style={styles.ringLabel}>{ringLabel}</Text>
          </View>
        </View>

        <Text style={styles.headline} accessibilityRole="header">
          {headline}
        </Text>
        <Text style={styles.subline}>Full access stays on until then.</Text>
      </View>

      <View style={styles.body}>
        <Text style={styles.copy}>
          Renew now to keep every feature and your whole team working without a
          pause. Your data stays safe either way.
        </Text>

        <View style={styles.infoCard}>
          <View style={styles.infoColumn}>
            <Text style={styles.infoLabel}>Plan ends</Text>
            <Text style={styles.infoValue}>{endDate}</Text>
          </View>
          <View style={styles.infoDivider} />
          <View style={styles.infoColumn}>
            <Text style={styles.infoLabel}>Access</Text>
            <Text style={styles.infoValue}>Full until then</Text>
          </View>
        </View>

        <Button
          size="lg"
          fullWidth
          onPress={callSupport}
          testID="trial-reminder-renew"
          accessibilityRole="button"
          accessibilityLabel={`Renew now, call ${supportPhoneLabel}`}
          trailingIcon={<ArrowRight size={18} color={colors.onPrimary} />}
        >
          Renew now
        </Button>
        <Button
          variant="ghost"
          fullWidth
          onPress={onDismiss}
          labelColor={colors.textMuted}
          testID="trial-reminder-later"
          accessibilityRole="button"
        >
          Remind me later
        </Button>

        <View style={styles.support}>
          <Phone size={14} color={colors.textDisabled} />
          <Text
            style={styles.supportText}
            onPress={callSupport}
            accessibilityRole="link"
          >
            Need help? Call {supportPhoneLabel}
          </Text>
        </View>
        {linkError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {linkError}
          </Text>
        ) : null}
      </View>
    </TrialModalShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    gap: spacing.s3,
    borderWidth: 1,
    borderColor: colors.status.scheduled.border,
    borderRadius: radius.xl,
    backgroundColor: colors.status.scheduled.bg,
    paddingHorizontal: spacing.s4,
    paddingVertical: spacing.s5,
  },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    borderWidth: 1,
    borderColor: colors.status.scheduled.border,
    borderRadius: radius.stadium,
    backgroundColor: colors.surfaceCardGlass,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s1,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: radius.stadium,
    backgroundColor: colors.warning,
  },
  pillText: {
    ...typography.eyebrow,
    color: colors.status.scheduled.fg,
    textTransform: "uppercase",
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  ringBadge: {
    position: "absolute",
    top: -6,
    width: 32,
    height: 32,
    borderRadius: radius.stadium,
    backgroundColor: colors.warning,
    alignItems: "center",
    justifyContent: "center",
  },
  ringText: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  ringNumber: {
    ...typography.display,
    color: colors.textStrong,
    lineHeight: 48,
  },
  ringLabel: {
    ...typography.eyebrow,
    color: colors.status.scheduled.fg,
    textTransform: "uppercase",
  },
  headline: {
    ...typography.heading,
    color: colors.textStrong,
    textAlign: "center",
  },
  subline: {
    ...typography.bodySm,
    color: colors.textMuted,
    textAlign: "center",
  },
  body: {
    gap: spacing.s3,
    marginTop: spacing.s4,
  },
  copy: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  infoCard: {
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSunken,
    padding: spacing.s3,
  },
  infoColumn: {
    flex: 1,
    gap: 2,
  },
  infoDivider: {
    width: 1,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: spacing.s3,
  },
  infoLabel: {
    ...typography.eyebrow,
    color: colors.textMuted,
    textTransform: "uppercase",
  },
  infoValue: {
    ...typography.labelStrong,
    color: colors.textStrong,
  },
  support: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.s2,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: spacing.s3,
  },
  supportText: {
    ...typography.bodySm,
    color: colors.textMuted,
    textDecorationLine: "underline",
  },
  error: {
    ...typography.bodySm,
    color: colors.danger,
    textAlign: "center",
  },
});

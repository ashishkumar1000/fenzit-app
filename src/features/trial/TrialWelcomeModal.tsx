import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  ArrowRight,
  CreditCard,
  Crown,
  Sparkles,
  Users,
} from "lucide-react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { Button } from "../../components/ui/Button";
import { colors, palette, radius, spacing, typography } from "../../theme";
import { formatExpiryDateIst } from "../remoteConfig/subscriptionDate";
import { TrialModalShell } from "./TrialModalShell";

/**
 * The one-time celebratory trial welcome, exactly as approved (Stitch,
 * 2026-12-01). Presentational only: the gate owns the record-as-shown call.
 */
export function TrialWelcomeModal({
  endsAt,
  saveFailed,
  onDismiss,
}: {
  endsAt: string;
  saveFailed: boolean;
  onDismiss: () => void;
}) {
  const endDate = formatExpiryDateIst(endsAt) ?? endsAt;
  // The SVG paints in pixels: react-native-svg ignores percentage sizes inside
  // an auto-height box, which left the gradient cornered instead of filling the
  // hero. Measure the surface and draw to fit, the same way GradientSurface does.
  const [hero, setHero] = useState({ width: 0, height: 0 });
  return (
    <TrialModalShell testID="trial-welcome-modal" onRequestClose={onDismiss}>
      <View
        style={styles.hero}
        onLayout={(event) => setHero(event.nativeEvent.layout)}
      >
        <Svg
          style={StyleSheet.absoluteFill}
          width={hero.width}
          height={hero.height}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id="trialHero" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.primaryGradientStart} />
              <Stop offset="1" stopColor={colors.primaryGradientEnd} />
            </LinearGradient>
          </Defs>
          <Rect
            x="0"
            y="0"
            width={hero.width}
            height={hero.height}
            fill="url(#trialHero)"
          />
        </Svg>

        <View
          style={styles.confetti}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <View style={[styles.dot, styles.dotBlue]} />
          <View style={[styles.dot, styles.dotMint]} />
          <View style={[styles.dot, styles.dotAmber]} />
          <View style={[styles.dot, styles.dotWhite]} />
          <Sparkles
            size={14}
            color={palette.amber200}
            style={styles.sparkleTop}
          />
          <Sparkles
            size={12}
            color={palette.green300}
            style={styles.sparkleBottom}
          />
        </View>

        <View style={styles.pill}>
          <Text style={styles.pillText}>Trial active</Text>
        </View>

        <View style={styles.badgeOuter}>
          <View style={styles.badgeInner}>
            <Crown size={30} color={colors.primary} fill={colors.primary} />
          </View>
        </View>

        <Text style={styles.heroTitle}>You&apos;re on Trial Plan</Text>
        <Text style={styles.heroSub}>Full access unlocked</Text>
      </View>

      <View style={styles.body}>
        <View style={styles.freePill}>
          <View style={styles.freeDot} />
          <Text style={styles.freeText}>180 days free</Text>
        </View>

        <Text style={styles.title} accessibilityRole="header">
          Welcome to full access, on us.
        </Text>
        <Text style={styles.copy}>
          Every feature. Your whole team. No card needed. Your 180-day trial is
          already running.
        </Text>

        <View style={styles.infoRow}>
          <View>
            <Text style={styles.infoLabel}>Trial ends</Text>
            <Text style={styles.infoValue}>{endDate}</Text>
          </View>
          <Text style={styles.infoNote}>No charges today</Text>
        </View>

        <View style={styles.perks}>
          <View style={[styles.perk, styles.perkBlue]}>
            <Sparkles size={14} color={colors.status.progress.fg} />
            <Text style={[styles.perkText, styles.perkTextBlue]}>
              All features
            </Text>
          </View>
          <View style={[styles.perk, styles.perkGreen]}>
            <Users size={14} color={colors.status.done.fg} />
            <Text style={[styles.perkText, styles.perkTextGreen]}>
              Whole team
            </Text>
          </View>
          <View style={[styles.perk, styles.perkAmber]}>
            <CreditCard size={14} color={colors.status.scheduled.fg} />
            <Text style={[styles.perkText, styles.perkTextAmber]}>No card</Text>
          </View>
        </View>

        <Button
          size="lg"
          fullWidth
          onPress={onDismiss}
          testID="trial-welcome-start"
          accessibilityRole="button"
          style={styles.cta}
          trailingIcon={<ArrowRight size={18} color={colors.onPrimary} />}
        >
          Start exploring
        </Button>
        <Text style={styles.note}>
          We&apos;ll remind you before your trial ends.
        </Text>
        {saveFailed ? (
          <Text style={styles.saveNote} accessibilityRole="alert">
            We could not save this just now. It will be tried again.
          </Text>
        ) : null}
      </View>
    </TrialModalShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    position: "relative",
    overflow: "hidden",
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: radius.xl,
    paddingHorizontal: spacing.s4,
    paddingTop: spacing.s4,
    paddingBottom: spacing.s5,
  },
  confetti: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dot: {
    position: "absolute",
    borderRadius: radius.stadium,
  },
  dotBlue: {
    top: "8%",
    left: "12%",
    width: 8,
    height: 8,
    backgroundColor: palette.blue200,
  },
  dotMint: {
    top: "30%",
    right: "10%",
    width: 8,
    height: 8,
    backgroundColor: palette.green300,
  },
  dotAmber: {
    bottom: "16%",
    left: "14%",
    width: 6,
    height: 6,
    backgroundColor: palette.amber300,
  },
  dotWhite: {
    top: "12%",
    right: "28%",
    width: 6,
    height: 6,
    backgroundColor: colors.onPrimaryFaint,
  },
  sparkleTop: {
    position: "absolute",
    top: "18%",
    right: "18%",
  },
  sparkleBottom: {
    position: "absolute",
    bottom: "24%",
    left: "18%",
  },
  pill: {
    borderRadius: radius.stadium,
    backgroundColor: colors.onPrimarySoft,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s1,
    marginBottom: spacing.s3,
  },
  pillText: {
    ...typography.eyebrow,
    color: colors.onPrimary,
    textTransform: "uppercase",
  },
  badgeOuter: {
    width: 64,
    height: 64,
    borderRadius: radius.stadium,
    backgroundColor: colors.onPrimarySoft,
    padding: spacing.s1,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeInner: {
    flex: 1,
    alignSelf: "stretch",
    borderRadius: radius.stadium,
    backgroundColor: colors.surfaceCard,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: {
    ...typography.heading,
    color: colors.onPrimary,
    textAlign: "center",
    marginTop: spacing.s2,
  },
  heroSub: {
    ...typography.bodySm,
    color: colors.primarySoft,
    textAlign: "center",
    marginTop: spacing.s1,
  },
  body: {
    alignItems: "center",
    marginTop: spacing.s5,
  },
  freePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    borderRadius: radius.stadium,
    backgroundColor: colors.status.done.bg,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s1,
    marginBottom: spacing.s3,
  },
  freeDot: {
    width: 8,
    height: 8,
    borderRadius: radius.stadium,
    backgroundColor: colors.status.done.solid,
  },
  freeText: {
    ...typography.labelStrong,
    color: colors.status.done.fg,
  },
  title: {
    ...typography.heading,
    color: colors.textStrong,
    textAlign: "center",
  },
  copy: {
    ...typography.bodySm,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.s2,
  },
  infoRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSunken,
    paddingHorizontal: spacing.s4,
    paddingVertical: spacing.s3,
    marginTop: spacing.s4,
  },
  infoLabel: {
    ...typography.eyebrow,
    color: colors.textMuted,
  },
  infoValue: {
    ...typography.labelStrong,
    color: colors.textStrong,
    marginTop: spacing.s1,
  },
  infoNote: {
    ...typography.label,
    color: colors.textMuted,
  },
  perks: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.s2,
    marginTop: spacing.s3,
  },
  perk: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    borderRadius: radius.stadium,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s2,
  },
  perkBlue: {
    backgroundColor: colors.primarySoft,
  },
  perkGreen: {
    backgroundColor: colors.status.done.bg,
  },
  perkAmber: {
    backgroundColor: colors.status.scheduled.bg,
  },
  perkText: {
    ...typography.eyebrow,
  },
  perkTextBlue: {
    color: colors.status.progress.fg,
  },
  perkTextGreen: {
    color: colors.status.done.fg,
  },
  perkTextAmber: {
    color: colors.status.scheduled.fg,
  },
  cta: {
    marginTop: spacing.s4,
  },
  note: {
    ...typography.bodySm,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.s2,
  },
  saveNote: {
    ...typography.bodySm,
    color: colors.danger,
    textAlign: "center",
    marginTop: spacing.s2,
  },
});

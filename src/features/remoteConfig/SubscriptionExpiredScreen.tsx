import {
  useEffect,
  useRef,
  useState,
  type ElementRef,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
} from "react-native";
import {
  ArrowRight,
  Ban,
  FileSpreadsheet,
  Lock,
  Mail,
  ShieldCheck,
  UserRoundX,
} from "lucide-react-native";
import { Button } from "../../components/ui/Button";
import { colors, radius, shadow, spacing, typography } from "../../theme";
import {
  getMyProfileError,
  getMyProfileSnapshot,
  loadMyProfile,
} from "../profile/useMyProfile";
import { formatSupportPhone } from "./supportPhone";
import { formatExpiryDateIst, isSubscriptionExpired } from "./subscriptionDate";

interface SubscriptionExpiredScreenProps {
  /** Company validity (UTC ISO string), or null when no date is set. */
  validUntil: string | null;
  /** Support contact from config (`support_email`, `support_phone`). */
  supportEmail: string;
  supportPhone: string;
}

/**
 * The owner's blocking card once the company plan has ended (approved Stitch
 * design, 2026-12-01). It replaces the console for the owner only: the team
 * keeps marking attendance and updating jobs, so the copy never claims
 * otherwise. The dimmed, blurred app stays visible behind the card.
 *
 * No dismiss, no navigation. "Renew now" opens the dialler, because renewals
 * are handled over the phone. "Check again" re-reads the profile; a renewed
 * date lifts the card by itself, since the App gate reads the same profile.
 */
export function SubscriptionExpiredScreen({
  validUntil,
  supportEmail,
  supportPhone,
}: SubscriptionExpiredScreenProps) {
  const titleRef = useRef<ElementRef<typeof View>>(null);
  const expiryLine = formatExpiryDateIst(validUntil);
  const supportPhoneLabel = formatSupportPhone(supportPhone);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<
    "idle" | "stillExpired" | "failed"
  >("idle");
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    const tag = findNodeHandle(titleRef.current);
    if (tag) AccessibilityInfo.setAccessibilityFocus(tag);
  }, []);

  const checkRenewal = async () => {
    setChecking(true);
    setCheckResult("idle");
    try {
      await loadMyProfile({ force: true });
      // The loader stores a failed load in its error state instead of throwing.
      if (getMyProfileError()) {
        setCheckResult("failed");
        return;
      }
      const snapshot = getMyProfileSnapshot()?.subscription;
      const renewed = snapshot?.validUntil ?? validUntil;
      // The server's access answer wins; the date is only the fallback for an
      // older backend that does not send it.
      const expired =
        snapshot?.access === undefined
          ? isSubscriptionExpired(renewed, Date.now())
          : snapshot.access === "expired";
      if (expired) setCheckResult("stillExpired");
    } catch {
      setCheckResult("failed");
    } finally {
      setChecking(false);
    }
  };

  const callSupport = () => {
    setLinkError(null);
    Linking.openURL(`tel:${supportPhoneLabel.replace(/ /g, "")}`).catch(() =>
      setLinkError(`Could not open the phone app. Call ${supportPhoneLabel}.`)
    );
  };

  const emailSupport = () => {
    setLinkError(null);
    Linking.openURL(`mailto:${supportEmail}`).catch(() =>
      setLinkError(`Could not open email. Email ${supportEmail}.`)
    );
  };

  return (
    // Android back does nothing here: there is no way out but renewal.
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      accessibilityViewIsModal
      onRequestClose={() => undefined}
    >
      <View style={styles.root} testID="subscription-expired-screen">
        <View
          style={[StyleSheet.absoluteFill, styles.scrim]}
          importantForAccessibility="no"
          accessible={false}
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.card}>
            <View style={styles.pill}>
              <View
                style={styles.pillDot}
                importantForAccessibility="no"
                accessible={false}
              />
              <Text style={[typography.captionStrong, styles.pillLabel]}>
                Plan ended
              </Text>
            </View>

            <View ref={titleRef} accessible accessibilityRole="header">
              <Text style={[typography.title, styles.title]}>
                Your plan has ended. Renew to continue.
              </Text>
            </View>
            <Text style={[typography.body, styles.copy]}>
              {expiryLine
                ? `Your plan ended on ${expiryLine}. Renew to manage your company on Fenzit.`
                : "Your plan has ended. Renew to manage your company on Fenzit."}
            </Text>

            <View style={styles.blockedCard}>
              <View style={styles.blockedHeader}>
                <Lock size={18} color={colors.danger} />
                <Text style={[typography.labelStrong, styles.blockedTitle]}>
                  What you cannot do right now
                </Text>
              </View>
              <BlockedRow
                icon={<Ban size={18} color={colors.danger} />}
                label="New jobs"
                detail="You cannot assign, send or close jobs."
              />
              <BlockedRow
                icon={<UserRoundX size={18} color={colors.danger} />}
                label="Team and customer changes"
                detail="You cannot add or update customers, employees or rates."
              />
              <BlockedRow
                icon={<FileSpreadsheet size={18} color={colors.danger} />}
                label="Reports and payroll"
                detail="Salary slips, reports and downloads are paused."
              />
            </View>

            <View style={styles.teamCard}>
              <View
                style={styles.teamTile}
                importantForAccessibility="no"
                accessible={false}
              >
                <ShieldCheck size={22} color={colors.success} />
              </View>
              <View style={styles.teamText}>
                <Text style={[typography.labelStrong, styles.teamTitle]}>
                  Your team can keep working
                </Text>
                <Text style={[typography.bodySm, styles.teamBody]}>
                  Attendance and job updates still work. Nothing is deleted.
                  Everything returns when you renew.
                </Text>
              </View>
            </View>

            <Button
              size="lg"
              fullWidth
              onPress={callSupport}
              trailingIcon={<ArrowRight size={18} color={colors.onPrimary} />}
              testID="subscription-renew-now"
              accessibilityLabel={`Renew now, call ${supportPhoneLabel}`}
              accessibilityRole="button"
            >
              Renew now
            </Button>
            {supportEmail ? (
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                onPress={emailSupport}
                leadingIcon={<Mail size={18} color={colors.textBody} />}
                testID="subscription-email-support"
                accessibilityLabel={`Email us, ${supportEmail}`}
                accessibilityRole="button"
              >
                Email us
              </Button>
            ) : null}
            {linkError ? (
              <Text
                style={[typography.bodySm, styles.error]}
                accessibilityRole="alert"
              >
                {linkError}
              </Text>
            ) : null}

            <Text
              style={[typography.bodySm, styles.help]}
              onPress={callSupport}
              accessibilityRole="link"
              accessibilityLabel={`Need help? Call ${supportPhoneLabel}`}
            >
              Need help? Call {supportPhoneLabel}
            </Text>
            <Text style={[typography.caption, styles.hint]}>
              Renewal takes a few minutes.
            </Text>

            <Button
              variant="ghost"
              onPress={checkRenewal}
              disabled={checking}
              testID="subscription-check-renewal"
              accessibilityLabel="Already renewed? Check now"
              accessibilityRole="button"
            >
              {checking ? "Checking…" : "Already renewed? Check now"}
            </Button>
            {checkResult === "stillExpired" ? (
              <Text
                style={[typography.bodySm, styles.muted]}
                accessibilityRole="alert"
              >
                Still expired. Please renew and try again.
              </Text>
            ) : null}
            {checkResult === "failed" ? (
              <Text
                style={[typography.bodySm, styles.error]}
                accessibilityRole="alert"
              >
                Could not check. Check your internet and try again.
              </Text>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function BlockedRow({
  icon,
  label,
  detail,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <View style={styles.blockedRow}>
      <View
        style={styles.rowTile}
        importantForAccessibility="no"
        accessible={false}
      >
        {icon}
      </View>
      <View style={styles.rowText}>
        <Text style={[typography.labelStrong, styles.rowLabel]}>{label}</Text>
        <Text style={[typography.bodySm, styles.muted]}>{detail}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  // The app behind is blurred by the App gate; this only adds a light wash so
  // the white card keeps its contrast.
  scrim: {
    backgroundColor: colors.scrim,
    opacity: 0.5,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.s4,
    paddingVertical: spacing.s4,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    alignSelf: "center",
    gap: spacing.s3,
    padding: spacing.s4,
    borderRadius: radius["2xl"],
    backgroundColor: colors.surfaceCard,
    ...shadow.lg,
  },
  pill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    paddingHorizontal: spacing.s3,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.status.cancelled.bg,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.danger,
  },
  pillLabel: {
    color: colors.status.cancelled.fg,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  title: {
    color: colors.textStrong,
  },
  copy: {
    color: colors.textMuted,
  },
  blockedCard: {
    gap: spacing.s3,
    padding: spacing.s3,
    borderRadius: radius.lg,
    backgroundColor: colors.status.cancelled.bg,
  },
  blockedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
  },
  blockedTitle: {
    color: colors.textStrong,
  },
  blockedRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.s3,
  },
  rowTile: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.surfaceCard,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowLabel: {
    color: colors.textStrong,
  },
  teamCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.s3,
    padding: spacing.s3,
    borderRadius: radius.lg,
    backgroundColor: colors.status.done.bg,
  },
  teamTile: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.surfaceCard,
  },
  teamText: {
    flex: 1,
    gap: 2,
  },
  teamTitle: {
    color: colors.textStrong,
  },
  teamBody: {
    color: colors.textMuted,
  },
  help: {
    textAlign: "center",
    color: colors.textMuted,
  },
  hint: {
    textAlign: "center",
    color: colors.textMuted,
  },
  muted: {
    color: colors.textMuted,
  },
  error: {
    textAlign: "center",
    color: colors.danger,
  },
});

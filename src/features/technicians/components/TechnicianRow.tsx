/**
 * TechnicianRow — a single employee in the compact directory. A flat 64px
 * row (no card): avatar, name and full phone, a trailing status pill and a
 * call button. The row body is its own pressable so the call button and the
 * invite-SMS notice stay separate focus targets for screen readers.
 *
 * The employee code stays searchable but is no longer a chip in the row —
 * the owner-approved Account design (2026-11-29) reads name + phone first.
 *
 * The phone is shown in full, with the dial code. The call button dials the
 * same number.
 */
import type { StyleProp, ViewStyle } from "react-native";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Phone } from "lucide-react-native";
import { Avatar, Badge, IconButton } from "../../../components/ui";
import { colors, layout, spacing, typography } from "../../../theme";
import { DIAL_CODE } from "../constants";
import type { Technician } from "../types";
import { membershipUserIdOf } from "../inviteSms";
import { setTechnicianSmsStatus } from "../useTechnicians";
import { InviteSmsNotice } from "./InviteSmsNotice";

type Props = {
  technician: Technician;
  onPress?: (technician: Technician) => void;
  /** Company admin only: shows the invite SMS status and the Resend action. */
  canResend?: boolean;
  /** Rounded corners for the first/last row of an alphabet section. */
  style?: StyleProp<ViewStyle>;
};

/** Indian mobile numbers are 10 digits; anything else is dialled as typed. */
function dialNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 ? `+91${digits}` : digits;
}

/** `+91 9876543210` — the dial code, then the digits of the number. */
export function formatPhoneForDisplay(
  phone: string,
  countryCode: string = DIAL_CODE
): string {
  const digits = phone.replace(/\D/g, "");
  return `${countryCode} ${digits}`;
}

export function TechnicianRow({
  technician,
  onPress,
  canResend = false,
  style,
}: Props) {
  const isActive = technician.status === "active";
  // Digits-only display: a number stored with spaces or a stray prefix
  // ("098765 43210") must still read as one clean "+91 9876543210", never
  // "+91 098765 43210".
  const phone = formatPhoneForDisplay(
    technician.phone,
    technician.countryCode || DIAL_CODE
  );
  const onStatus = (status: NonNullable<Technician["smsStatus"]>) =>
    setTechnicianSmsStatus(technician.id, status);

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole={onPress ? "button" : undefined}
          accessibilityLabel={`${technician.name}, ${phone}, ${isActive ? "active" : "offline"}`}
          accessibilityHint={onPress ? "Opens job settings" : undefined}
          disabled={!onPress}
          onPress={onPress ? () => onPress(technician) : undefined}
          style={({ pressed }) => [
            styles.body,
            pressed && onPress ? styles.pressed : null,
          ]}
        >
          <Avatar
            name={technician.name}
            uri={technician.avatarUrl ?? null}
            size="md"
          />
          <View style={styles.info}>
            <Text
              style={[styles.name, !isActive && styles.inactiveName]}
              numberOfLines={1}
            >
              {technician.name}
            </Text>
            <Text style={styles.phone} numberOfLines={1}>
              {phone}
            </Text>
          </View>
          {/* Inside the pressable: the pill is part of the row's tap target,
              so tapping "Active" opens the same settings sheet as the name. */}
          <Badge
            status={isActive ? "done" : "neutral"}
            dot
            size="sm"
            style={styles.badge}
          >
            {isActive ? "Active" : "Offline"}
          </Badge>
        </Pressable>

        <IconButton
          label={`Call ${technician.name}`}
          variant="ghost"
          size="md"
          onPress={() =>
            void Linking.openURL(`tel:${dialNumber(technician.phone)}`)
          }
        >
          <Phone size={18} color={colors.primary} strokeWidth={2} />
        </IconButton>
      </View>

      {canResend ? (
        <View style={styles.notice}>
          <InviteSmsNotice
            membershipUserId={membershipUserIdOf(technician.id)}
            smsStatus={technician.smsStatus ?? null}
            isInvited={technician.isInvited === true}
            canResend={canResend}
            onStatus={onStatus}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: colors.surfaceCard,
  },
  row: {
    minHeight: layout.employeeRowH,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    paddingLeft: spacing.s4,
    paddingRight: spacing.s2,
  },
  body: {
    flex: 1,
    minHeight: layout.employeeRowH,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s3,
  },
  pressed: {
    opacity: 0.72,
  },
  info: {
    flex: 1,
    gap: spacing.s1,
  },
  notice: {
    paddingHorizontal: spacing.s4,
    paddingBottom: spacing.s3,
  },
  // Badge is `alignSelf: 'flex-start'` by default (right for stacked card
  // text); in this row it sits beside the call button and must centre.
  badge: {
    alignSelf: "center",
  },
  inactiveName: {
    color: colors.textMuted,
  },
  name: {
    ...typography.bodyStrong,
    color: colors.textStrong,
  },
  phone: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
});

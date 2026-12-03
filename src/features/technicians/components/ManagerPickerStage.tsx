/**
 * ManagerPickerStage — the "Reports to" picker, rendered as a STAGE inside
 * the hosting sheet (the shipped LeaveDetailSheet → RevokeSheet morph
 * precedent). Deliberately not a second native sheet: the DS `Sheet` is a
 * TrueSheet and nesting one inside another is unverified across platforms.
 *
 * Candidates are the company's ACTIVE members minus the member themselves
 * and everyone below them (the server would refuse the cycle). A viewer
 * candidate carries the neutral D13 note before saving; a refusal from the
 * server keeps the stage open with the message verbatim.
 *
 * The stage is BODY ONLY. Its Save/Cancel actions live in the pinned footer
 * (`ManagerPickerFooter`) passed to the hosting `Sheet`'s `footer` slot, so
 * they stay above the keyboard and clear of the scrolling list — the
 * design-system rule for a pinned action bar. With the footer out of the
 * body, the sheet's own content padding and this stage's horizontal insets
 * no longer double up: every row lines up with the sheet title.
 */
import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Building2, Check, Search } from "lucide-react-native";
import {
  Avatar,
  Button,
  InlineError,
  InlineNotice,
  Input,
} from "../../../components/ui";
import { colors, radius, spacing, typography } from "../../../theme";
import type { CompanyMember } from "../../../services";
import {
  managerCandidates,
  roleWord,
  viewerManagerNote,
} from "../../team/teamModel";

/** The selection indicator: filled brand circle + check when chosen. */
function Radio({ active }: { active: boolean }) {
  return (
    <View style={[styles.radio, active ? styles.radioOn : null]}>
      {active ? (
        <Check size={14} color={colors.onPrimary} strokeWidth={3} />
      ) : null}
    </View>
  );
}

export function ManagerPickerStage(input: {
  members: CompanyMember[];
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  /** The member being edited; null for the invite flow (no exclusions). */
  memberId: string | null;
  selected: CompanyMember | null;
  onSelect: (member: CompanyMember | null) => void;
}) {
  const { members, loading, loadError, onRetry, memberId, selected, onSelect } =
    input;
  const [query, setQuery] = useState("");
  // Device finding (24-5c): with a 200-person directory a flat list ran past
  // the sheet's bottom edge — nothing scrolled, and Save sat ~200 rows below
  // the fold, so a pick could never be saved. The candidates scroll inside a
  // bounded box instead, leaving the pinned footer reachable at any team
  // size. The bound follows the window height, which `adjustResize` shrinks
  // while the search keyboard is up.
  const { height: windowHeight } = useWindowDimensions();
  const listMaxHeight = Math.max(180, Math.round(windowHeight * 0.45));

  const candidates = useMemo(() => {
    const pool =
      memberId == null
        ? members.filter((member) => member.status === "active")
        : managerCandidates(members, memberId);
    const needle = query.trim().toLowerCase();
    return pool
      .filter(
        (member) =>
          needle === "" ||
          (member.name ?? "").toLowerCase().includes(needle) ||
          member.employeeCode.toLowerCase().includes(needle) ||
          member.phoneNumber.includes(needle)
      )
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
  }, [members, memberId, query]);

  return (
    <View style={styles.root}>
      <Input
        label="Search your team"
        floatingLabel
        value={query}
        onChangeText={setQuery}
        placeholder="Name, code or phone"
        leadingIcon={
          <Search size={18} color={colors.textMuted} strokeWidth={2} />
        }
        clearable
      />

      {loadError != null ? (
        <>
          <InlineError message={loadError} />
          <Button variant="secondary" size="md" fullWidth onPress={onRetry}>
            Retry
          </Button>
        </>
      ) : loading ? (
        <Text style={styles.muted}>Loading your team…</Text>
      ) : (
        <ScrollView
          style={[styles.list, { maxHeight: listMaxHeight }]}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: selected == null }}
            accessibilityLabel="The company owner, default when nobody else is picked"
            onPress={() => onSelect(null)}
            style={({ pressed }) => [
              styles.row,
              selected == null ? styles.rowSelected : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <View style={styles.defaultIcon}>
              <Building2
                size={20}
                color={colors.status.progress.fg}
                strokeWidth={2}
              />
            </View>
            <View style={styles.rowTexts}>
              <Text
                style={styles.rowName}
                numberOfLines={1}
                maxFontSizeMultiplier={1.4}
              >
                The company owner
              </Text>
              <Text
                style={styles.rowSub}
                numberOfLines={1}
                maxFontSizeMultiplier={1.6}
              >
                Default when nobody else is picked
              </Text>
            </View>
            <Radio active={selected == null} />
          </Pressable>
          {candidates.map((member) => {
            const active = selected?.userId === member.userId;
            const name = member.name?.trim() || "Team member";
            const meta = `${member.employeeCode ? `${member.employeeCode} · ` : ""}${roleWord(
              member.role
            )}`;
            return (
              <Pressable
                key={member.userId}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={`${name}, ${meta}`}
                onPress={() => onSelect(member)}
                style={({ pressed }) => [
                  styles.row,
                  active ? styles.rowSelected : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <Avatar name={name} uri={member.avatarUrl} size="md" />
                <View style={styles.rowTexts}>
                  <Text
                    style={styles.rowName}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.4}
                  >
                    {name}
                  </Text>
                  <Text
                    style={styles.rowSub}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.6}
                  >
                    {meta}
                  </Text>
                </View>
                <Radio active={active} />
              </Pressable>
            );
          })}
          {candidates.length === 0 ? (
            <Text style={styles.muted}>
              {query.trim() === ""
                ? "No one can be picked right now."
                : "No one matches that search."}
            </Text>
          ) : null}
        </ScrollView>
      )}

      {selected != null && viewerManagerNote(selected.role) != null ? (
        <InlineNotice
          message={viewerManagerNote(selected.role) ?? ""}
          tone="neutral"
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.s3,
    // The hosting `Sheet` already pads its content horizontally (spacing.s5)
    // and reserves the measured footer height at the bottom — no side or
    // bottom padding here, or the stage indents away from the sheet title.
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    gap: spacing.s1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s3,
    minHeight: 60,
    paddingVertical: spacing.s2,
    paddingHorizontal: spacing.s2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  rowSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.borderPrimarySoft,
  },
  pressed: {
    backgroundColor: colors.surfaceSunken,
  },
  defaultIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSunken,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTexts: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  rowName: {
    ...typography.bodyStrong,
    color: colors.textStrong,
  },
  rowSub: {
    ...typography.caption,
    color: colors.textMuted,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: radius.stadium,
    borderWidth: 1.5,
    borderColor: colors.borderDefault,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: {
    borderWidth: 0,
    backgroundColor: colors.primary,
  },
  muted: {
    ...typography.bodySm,
    color: colors.textMuted,
    textAlign: "center",
    paddingVertical: spacing.s4,
  },
});

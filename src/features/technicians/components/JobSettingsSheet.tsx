/**
 * JobSettingsSheet — the owner's per-employee job switches (Epic 22 step 5),
 * opened by tapping a team row on the Technicians screen. Two switches, each
 * saved the moment it flips (PATCH /members/:userId/job-settings — the
 * endpoint takes both flags every call, so each save sends the current
 * pair): a failed save reverts the switch and says so inline, the next
 * tap retries. An invited (not-yet-joined) member shows a note instead of
 * switches — the switches apply once they've joined.
 *
 * Layout (device + Stitch finding 2026-12-01): the hosting `Sheet` owns the
 * horizontal padding (spacing.s5), so this body adds NONE — every divider,
 * row text and meta line shares the title's left edge. A row's pressed fill
 * reaches slightly past that edge with a negative margin, never the other way
 * round. The sheet has ONE full-width hairline (under the header); the job
 * switches live in a single card with a full 1dp neutral border, so that group
 * reads as the action, not as a continuation of the manager context above it,
 * while every rule INSIDE it stays a soft hairline. Each switch's consequence
 * hint lives INSIDE its row, and the row is the one accessible switch, so a
 * hint can never bind to the next switch or to nothing at all.
 *
 * Plain English per the product rule: no "override"/jargon on this surface.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronRight, Info, TriangleAlert } from "lucide-react-native";
import {
  InlineError,
  InlineNotice,
  Sheet,
  Switch,
  Eyebrow,
} from "../../../components/ui";
import { colors, radius, spacing, touch, typography } from "../../../theme";
import { membersService } from "../../../services";
import type { CompanyMember, ApiError } from "../../../services";
import { chainLine, reportHeadcountLine } from "../../team/teamModel";
import { ManagerPickerStage } from "./ManagerPickerStage";
import { ManagerPickerFooter } from "./ManagerPickerFooter";

type Props = {
  visible: boolean;
  /** The tapped roster row — `id` is the member's user id. */
  technician: { id: string; name: string } | null;
  onClose: () => void;
};

type ToggleKey = "canCreateJobs" | "jobApprovalRequired";

export function JobSettingsSheet({ visible, technician, onClose }: Props) {
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [member, setMember] = useState<CompanyMember | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // One in-flight save at a time; a failed toggle reverts to `member`.
  const [savingKey, setSavingKey] = useState<ToggleKey | null>(null);
  // The failed save names its switch, so the error renders under the row
  // that actually failed instead of below the whole group.
  const [saveError, setSaveError] = useState<{
    key: ToggleKey;
    message: string;
  } | null>(null);
  // Epic 24 — the Reporting manager stage (a morph inside THIS sheet, the
  // shipped LeaveDetailSheet precedent; never a nested native sheet).
  const [stage, setStage] = useState<"settings" | "manager">("settings");
  const [pickedManager, setPickedManager] = useState<CompanyMember | null>(
    null
  );
  const [savingManager, setSavingManager] = useState(false);
  const [managerError, setManagerError] = useState<string | null>(null);

  // Fresh member read every open — the flags may have changed since the
  // last visit (another device), and the sheet must show the stored truth.
  // The directory is also the picker's candidate pool (roles, chains).
  const [fetchTick, setFetchTick] = useState(0);
  useEffect(() => {
    if (!visible || !technician) return;
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);
    setSaveError(null);
    setStage("settings");
    setManagerError(null);
    membersService
      .listMembers()
      .then((rows) => {
        if (cancelled) return;
        setMembers(rows);
        setMember(rows.find((m) => m.userId === technician.id) ?? null);
        setIsLoading(false);
      })
      .catch((err: ApiError) => {
        if (cancelled) return;
        setLoadError(err?.message || "Couldn't load this employee's settings.");
        setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, technician, fetchTick]);

  const retryLoad = useCallback(() => {
    setIsLoading(true);
    setLoadError(null);
    setFetchTick((tick) => tick + 1);
  }, []);

  // Tracks which member the sheet currently shows so a late save failure can
  // be ignored once the sheet has moved on to someone else. Follow the prop,
  // not `member`: `member` stays on the previous employee until the new
  // person's listMembers fetch resolves, and a closed sheet shows nobody.
  const displayedMemberIdRef = useRef<string | null>(null);
  displayedMemberIdRef.current = visible ? (technician?.id ?? null) : null;

  const handleToggle = useCallback(
    (key: ToggleKey, next: boolean) => {
      if (!member || savingKey) return;
      // Optimistic: the switch flips now; a failure reverts it. The target
      // is captured so a LATE failure cannot touch a different member: the
      // sheet may have been closed and reopened for someone else while
      // this save was in flight, and that person's fresh switches must
      // never be reverted by someone else's stale error (review 2026-11-13).
      const targetId = member.userId;
      const fallback = { ...member };
      setMember({ ...member, [key]: next });
      setSavingKey(key);
      setSaveError(null);
      membersService
        .setJobSettings(targetId, {
          canCreateJobs: key === "canCreateJobs" ? next : member.canCreateJobs,
          jobApprovalRequired:
            key === "jobApprovalRequired" ? next : member.jobApprovalRequired,
        })
        .then((saved) => {
          setMember((prev) =>
            prev && prev.userId === saved.userId
              ? {
                  ...prev,
                  canCreateJobs: saved.canCreateJobs,
                  jobApprovalRequired: saved.jobApprovalRequired,
                }
              : prev
          );
        })
        .catch((err: ApiError) => {
          // Revert to the stored value and surface the reason — the switch
          // must not lie about what the server holds. Only the member this
          // save was for, though: a late failure lands while the sheet may
          // already show someone else.
          setMember((prev) =>
            prev && prev.userId === targetId
              ? { ...prev, [key]: fallback[key] }
              : prev
          );
          if (displayedMemberIdRef.current === targetId) {
            setSaveError({
              key,
              message: err?.message || "Couldn't save. Try again.",
            });
          }
        })
        .finally(() => setSavingKey(null));
    },
    [member, savingKey]
  );

  const isEmployee = member?.role === "employee";

  const openManagerPicker = useCallback(() => {
    if (!member) return;
    setPickedManager(
      members.find((candidate) => candidate.userId === member.managerId) ?? null
    );
    setManagerError(null);
    setStage("manager");
  }, [member, members]);

  const saveManager = useCallback(() => {
    if (!member || savingManager) return;
    setSavingManager(true);
    setManagerError(null);
    membersService
      .setManager(member.userId, pickedManager?.userId ?? null)
      .then((saved) => {
        setMember((prev) =>
          prev && prev.userId === saved.userId ? saved : prev
        );
        setMembers((prev) =>
          prev.map((row) => (row.userId === saved.userId ? saved : row))
        );
        setStage("settings");
        // Re-read the hierarchy: a re-parent changes the chains the picker's
        // candidate exclusion reads, and a stale pool offers cycles the
        // server then 409s.
        setFetchTick((tick) => tick + 1);
      })
      .catch((err: ApiError) => {
        // The refusal stays in the stage with the server's plain-English
        // message (MEMBER_IS_ADMIN / HIERARCHY_CYCLE / HIERARCHY_DEPTH /
        // MANAGER_NOT_ACTIVE) — the previous value is untouched.
        setManagerError(err?.message || "Couldn't save. Try again.");
      })
      .finally(() => setSavingManager(false));
  }, [member, pickedManager, savingManager]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      dismissible={!savingManager}
      // On the "Reports to" stage back returns to the settings, the same
      // move its Cancel makes; mid-save it is omitted so the press is
      // swallowed while the manager write settles.
      onBackStep={
        stage === "manager" && !savingManager
          ? () => setStage("settings")
          : undefined
      }
      // The stage blocks drag-down (see `onBackStep`), so its grabber would
      // be a control that does nothing — hide it while the stage is open.
      grabber={stage === "settings"}
      title={
        stage === "manager"
          ? "Reports to"
          : (technician?.name ?? "Job settings")
      }
      subtitle={
        stage === "manager"
          ? "Who this person reports to"
          : "What this employee can do with jobs"
      }
      footer={
        stage === "manager" ? (
          <ManagerPickerFooter
            saving={savingManager}
            saveError={managerError}
            onSave={saveManager}
            onCancel={() => setStage("settings")}
          />
        ) : undefined
      }
    >
      {stage === "manager" ? (
        <ManagerPickerStage
          members={members}
          loading={isLoading}
          loadError={loadError}
          onRetry={retryLoad}
          memberId={member?.userId ?? null}
          selected={pickedManager}
          onSelect={setPickedManager}
        />
      ) : (
        <View style={styles.body}>
          {isLoading ? (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.statusText} maxFontSizeMultiplier={FONT.meta}>
                Loading this person's settings…
              </Text>
            </View>
          ) : loadError ? (
            <InlineError message={loadError} />
          ) : !member ? (
            <InlineError message="This person isn't in your company list." />
          ) : (
            <>
              {/* One full-bleed hairline under the header — the sheet's ONLY
                  rule. The card in the job-settings group carries a full 1dp
                  border instead, so the outer edge is the loud line and every
                  inner separator stays a soft hairline. */}
              <View testID="sheet-rule" style={styles.sheetRule} />
              <View style={styles.groups}>
                {/* Epic 24 — "Reporting manager" sits above every role arm
                    (only admins sit at the top and cannot be assigned). A
                    viewer can hold a manager too, so this section must not
                    hide inside the employee-only job-switch arm. Context about
                    the person: open layout, no container. */}
                {member.status !== "removed" ? (
                  <View style={styles.section}>
                    <Eyebrow>Reporting manager</Eyebrow>
                    {member.role === "company_admin" ? (
                      <Text
                        style={styles.sectionNote}
                        maxFontSizeMultiplier={FONT.meta}
                      >
                        Admins sit at the top of the team.
                      </Text>
                    ) : (
                      <View style={styles.managerBlock}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Reports to ${member.managerName ?? "the company owner"}`}
                          onPress={openManagerPicker}
                          style={({ pressed }) => [
                            styles.row,
                            styles.managerRow,
                            pressed ? styles.rowPressed : null,
                          ]}
                        >
                          <View style={styles.managerTexts}>
                            <Text
                              style={styles.managerLabel}
                              maxFontSizeMultiplier={FONT.meta}
                            >
                              Reports to
                            </Text>
                            <Text
                              style={styles.managerValue}
                              numberOfLines={2}
                              maxFontSizeMultiplier={FONT.label}
                            >
                              {member.managerName ?? "The company owner"}
                            </Text>
                          </View>
                          <ChevronRight
                            size={18}
                            color={colors.textMuted}
                            strokeWidth={2}
                          />
                        </Pressable>
                        {/* The chain explains the row above (its first name IS
                            the row's value); the headcount is a separate fact
                            about how many people report to this employee. Two
                            calm caption lines, one fact each. */}
                        <View style={styles.meta}>
                          {/* A ONE-link chain is the row above: printing it
                              again ("Reports to Sanjay" then "Sanjay") read
                              as a duplicate (owner, 2026-12-02). Only a chain
                              with something ABOVE the manager, or an empty
                              one, earns its own line. */}
                          {member.chain.length === 1 ? null : (
                            <Text
                              style={styles.metaLine}
                              numberOfLines={3}
                              maxFontSizeMultiplier={FONT.meta}
                            >
                              {chainLine(member.chain, members) ??
                                "No one above them in the team yet."}
                            </Text>
                          )}
                          {reportHeadcountLine(member.headcount) != null ? (
                            <Text
                              style={styles.metaLine}
                              maxFontSizeMultiplier={FONT.meta}
                            >
                              {reportHeadcountLine(member.headcount)}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    )}
                  </View>
                ) : null}

                {/* The job switches — or, for a member whose settings can't
                    be written, the reason. This group is the ACTION, so its
                    controls sit inside one bordered card; the manager block
                    above stays open, and the 24dp step between the groups is
                    larger than anything inside them. */}
                <View style={styles.section}>
                  <Eyebrow>Job settings</Eyebrow>
                  {member.status === "invited" ? (
                    <InlineNotice
                      tone="neutral"
                      icon={
                        <Info
                          size={20}
                          color={colors.textMuted}
                          strokeWidth={2}
                        />
                      }
                      message={`${member.name?.trim() || "This person"} hasn't joined yet. The job settings open up once they've signed in with their invite.`}
                    />
                  ) : member.status === "removed" ? (
                    // The type anticipates this state; rendering switches for
                    // a removed member would PATCH into a guaranteed 404
                    // (review 2026-11-13).
                    <InlineNotice
                      tone="warning"
                      icon={
                        <TriangleAlert
                          size={20}
                          color={colors.status.scheduled.fg}
                          strokeWidth={2}
                        />
                      }
                      message={`${member.name?.trim() || "This person"} is no longer on your team, so their job settings can't be changed.`}
                    />
                  ) : member.status === "deactivated" ? (
                    <InlineNotice
                      tone="warning"
                      icon={
                        <TriangleAlert
                          size={20}
                          color={colors.status.scheduled.fg}
                          strokeWidth={2}
                        />
                      }
                      message={`${member.name?.trim() || "This person"}'s account is paused, so their job settings can't be changed right now.`}
                    />
                  ) : !isEmployee ? (
                    <InlineNotice
                      tone="neutral"
                      icon={
                        <Info
                          size={20}
                          color={colors.textMuted}
                          strokeWidth={2}
                        />
                      }
                      message={`Job settings apply to employees only. ${member.name?.trim() || "This person"} is ${formatRoleWithArticle(member.role)}.`}
                    />
                  ) : (
                    <>
                      <View testID="job-settings-card" style={styles.card}>
                        <JobSwitchRow
                          label="Can create jobs"
                          hint="They can add new jobs from their app."
                          value={member.canCreateJobs}
                          disabled={savingKey !== null}
                          saving={savingKey === "canCreateJobs"}
                          onValueChange={(v) =>
                            handleToggle("canCreateJobs", v)
                          }
                        />
                        <View
                          testID="job-settings-rule"
                          style={styles.cardRule}
                        />
                        <JobSwitchRow
                          label="Needs your approval"
                          hint="Their new jobs wait for your approval before being assigned."
                          value={member.jobApprovalRequired}
                          disabled={savingKey !== null}
                          saving={savingKey === "jobApprovalRequired"}
                          onValueChange={(v) =>
                            handleToggle("jobApprovalRequired", v)
                          }
                        />
                      </View>
                      {saveError != null ? (
                        <View style={styles.cardFeedback}>
                          <InlineError
                            message={saveError.message}
                            onDismiss={() => setSaveError(null)}
                          />
                        </View>
                      ) : null}
                    </>
                  )}
                </View>
              </View>
            </>
          )}
        </View>
      )}
    </Sheet>
  );
}

/** Font caps — the picker stage carries the same ones; a 1.6× meta line that
 *  wraps is fine, 2×+ is what clips inside an auto-height sheet. */
const FONT = { label: 1.4, meta: 1.6 } as const;

/**
 * One job-settings switch row — the EnrolmentRow idiom: the Pressable is the
 * ONE accessible switch (label + consequence announced together) and the DS
 * `Switch` beside it is visual only. The hint lives inside the row, directly
 * under its own label, so it can never read as a paragraph for the next row
 * or float at the sheet edge; the spinner and the failed-save banner render
 * under the row that actually changed.
 */
function JobSwitchRow(input: {
  label: string;
  hint: string;
  value: boolean;
  disabled: boolean;
  saving: boolean;
  onValueChange: (next: boolean) => void;
}) {
  const { label, hint, value, disabled, saving, onValueChange } = input;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={`${label}. ${hint}`}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [
        styles.switchRow,
        pressed && !disabled ? styles.rowPressed : null,
      ]}
    >
      <View style={styles.switchTexts}>
        <Text style={styles.switchLabel} maxFontSizeMultiplier={FONT.label}>
          {label}
        </Text>
        <Text style={styles.switchHint} maxFontSizeMultiplier={FONT.meta}>
          {hint}
        </Text>
        {saving ? (
          <View style={styles.savingRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.savingText} maxFontSizeMultiplier={FONT.meta}>
              Saving…
            </Text>
          </View>
        ) : null}
      </View>
      {/* The visual control only: the row above is the switch for a screen
          reader (two switch roles for one control made the visible one
          anonymous — EnrolmentRow review finding). */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onValueChange}
        />
      </View>
    </Pressable>
  );
}

/**
 * Membership role → plain words with the article folded in — the note's
 * sentence reads "{name} is {role}." and the old "an {role}" produced
 * "an viewer" (Sally review 2026-11-13). An unknown future role must never
 * print a DB slug ("This person is technician.") — the plain-English copy
 * rule — so it degrades to a neutral noun (review 2026-11-13).
 */
function formatRoleWithArticle(role: CompanyMember["role"]): string {
  if (role === "company_admin") return "the owner";
  if (role === "viewer") return "a viewer";
  if (role === "employee") return "an employee";
  return "a team member";
}

const styles = StyleSheet.create({
  // The hosting `Sheet` pads its content by spacing.s5 — no horizontal
  // padding here, or every divider, row and meta line indents away from the
  // sheet title (the row-layout class of bug found on the Reports-to sheet,
  // 2026-12-01). The s1 top pad completes the design's 20dp header gap (the
  // Sheet contributes spacing.s4); the s2 foot pad plus the sheet's own s4
  // gives the 24dp clearance after the last row.
  body: {
    paddingBottom: spacing.s2,
  },
  // The sheet's only full-width separator: one hairline, bled to the sheet
  // edges (Stitch v2). Section A's head sits spacing.s4 under it; the two
  // groups then sit spacing.s6 apart — a clearly larger step than the s2/s1
  // rhythm inside either group.
  sheetRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginHorizontal: -spacing.s5,
  },
  groups: {
    gap: spacing.s6,
    paddingTop: spacing.s4,
  },
  // The mock has no centred spinner: loading reads as an inline status line
  // in the same muted language as every other note.
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    minHeight: touch.min,
  },
  statusText: {
    ...typography.bodySm,
    color: colors.textMuted,
    flexShrink: 1,
  },
  section: {
    gap: spacing.s2,
  },
  sectionNote: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  // The Reports-to row and its two meta facts read as one block (4dp between
  // them), separate from the section head above (8dp).
  managerBlock: {
    gap: spacing.s1,
  },
  /**
   * The manager row: TEXT on the sheet's content edge (0), pressed fill
   * reaching spacing.s2 toward the sheet edge — never the other way round.
   * 56dp tall (touch.large) so the whole row is the target.
   */
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: touch.large,
    marginHorizontal: -spacing.s2,
    paddingHorizontal: spacing.s2,
    paddingVertical: spacing.s2,
    borderRadius: radius.md,
  },
  managerRow: {
    gap: spacing.s3,
  },
  /**
   * The job-settings group is ONE card (Stitch v2): a LOUD 1dp outer edge
   * (the theme's strongest neutral border token) and soft hairline separators
   * INSIDE it — the contrast between edge and row rules is the point. Rows
   * inside the card cannot bleed past the border, so they carry no negative
   * margin; the divider between them is a hairline indented to the row text.
   */
  card: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceCard,
    padding: spacing.s1,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    minHeight: touch.large,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s3,
    borderRadius: radius.md,
  },
  cardRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
    marginLeft: spacing.s4,
  },
  cardFeedback: {
    marginTop: spacing.s3,
  },
  rowPressed: {
    backgroundColor: colors.surfaceSunken,
  },
  managerTexts: {
    flex: 1,
    minWidth: 0,
    gap: spacing.s1 / 2,
  },
  managerLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  managerValue: {
    ...typography.bodyStrong,
    color: colors.textStrong,
  },
  // Chain + headcount: two calm caption facts under the row, one per line.
  meta: {
    gap: spacing.s1,
  },
  metaLine: {
    ...typography.caption,
    color: colors.textMuted,
  },
  switchTexts: {
    flex: 1,
    minWidth: 0,
    gap: spacing.s1 / 2,
  },
  switchLabel: {
    ...typography.bodyStrong,
    color: colors.textStrong,
  },
  // The consequence, INSIDE its row and under its own label.
  switchHint: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  savingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    marginTop: spacing.s1,
  },
  savingText: {
    ...typography.caption,
    color: colors.textMuted,
  },
});

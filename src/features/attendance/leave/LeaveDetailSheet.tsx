/**
 * LeaveDetailSheet — the leave request's detail + action sheet (Story
 * 17-6, spec D2; 17-7 extends it with the revoke/cancel STAGE MORPH).
 * Owner mode: identity block, Type/Dates/Working days/Status key–value
 * rows, the verbatim reason in quotes, the split-only per-day block, and
 * the per-status action slot (`LeaveDetailActions`). Employee mode
 * (readOnly): identity hidden; Pending/Approved rows gain the "Cancel
 * request" entry.
 *
 * 17-7 stages (spec D1 — a morph INSIDE this sheet, never a stacked
 * sheet): `detail → revoke | cancel → detail`. Entering a stage swaps the
 * sheet title/subtitle and mounts the stage component fresh — stage state
 * (reason, preview, errors) resets on every entry, and the split preview
 * is refetched on EVERY entry, never cached (it is cutoff/midnight
 * sensitive). A write success swaps the refreshed view in (`request`
 * changes), which returns the sheet to the detail stage: the chip flips
 * grey only on a FULL revoke/cancel, while a split one keeps the derived
 * chip + the "· N of M days" row suffix.
 *
 * Lifecycle: the host owns the write; while it is in flight the sheet is
 * `dismissible={false}` (drag-down AND back blocked natively) and the
 * pressed button spins. A 409 already-handled swaps the content to the
 * neutral "This request was already handled" notice + an OK that closes —
 * deliberately NO auto-close timer; a failure keeps the sheet open with
 * the server's message above the buttons.
 */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";
import {
  Avatar,
  Button,
  InlineError,
  InlineNotice,
  Sheet,
} from "../../../components/ui";
import { colors, radius, spacing, typography } from "../../../theme";
import type { LeaveRequestRow } from "../../../services/resources/attendanceLeave";
import { LeaveStatusBadge } from "./LeaveRequestRow";
import {
  LEAVE_TYPE_LABELS,
  formatLeaveDate,
  formatLeaveRange,
  splitDaySummary,
  workingDaysCopy,
} from "./leaveStatusModel";
import { LeaveDetailActions } from "./LeaveDetailActions";
import { RevokeSheet } from "./RevokeSheet";
import { CancelSheet } from "./CancelSheet";

/** The host-reported write state (the sheet never calls the API itself).
 *  17-7 adds the revoke/cancel writes — same postures. */
export type LeaveDetailActionState =
  | { kind: "idle" }
  | { kind: "submitting"; action: "approve" | "reject" | "revoke" | "cancel" }
  | { kind: "error"; message: string }
  /** 409 already-handled — content swaps to the notice + OK. */
  | { kind: "handled" };

/** The stage morph (D1): detail → revoke | cancel → detail. */
type DetailStage = "detail" | "revoke" | "cancel";

export function LeaveDetailSheet(input: {
  visible: boolean;
  request: LeaveRequestRow | null;
  /** true = the employee-history sheet (D3); gains the Cancel entry. */
  readOnly?: boolean;
  actionState: LeaveDetailActionState;
  onClose: () => void;
  onApprove: () => void;
  /** The trimmed reason — possibly '' (valid; the wire omits the field). */
  onReject: (reason: string) => void;
  /** The host-owned revoke write (owner, approved requests). */
  onRevoke?: (reason: string) => void;
  /** The host-owned cancel write (employee, own pending/approved). */
  onCancelRequest?: () => void;
  /** The already-handled notice's OK — closes the WHOLE sheet. */
  onDismissHandled: () => void;
  /** 23-14 — the requesting employee's balances slot (host-fetched,
   *  rendered in compact mode; absent in the employee's readOnly mode
   *  for now — the own-history surface doesn't show balances). */
  balancesSlot?: ReactNode;
  /**
   * Epic 24 — the manager queue's read-only reason ("Someone closer to Ravi
   * decides this."). When set, the action slot is replaced by the quiet
   * note: a row the server will refuse must not offer buttons.
   */
  readOnlyNote?: string | null;
  /**
   * Epic 24 — the team card's Decline opens straight at the reason stage
   * (EXPERIENCE Surface 1); a plain row tap opens the detail stage.
   */
  openStage?: "detail" | "reject";
  /**
   * Epic 24 — the "Also off on these days" glance (host-fetched; absent
   * until the answer lands, so no spinner sits in a secondary strip).
   */
  teammatesOffLine?: string | null;
}) {
  const {
    visible,
    request,
    readOnly = false,
    actionState,
    onClose,
    onApprove,
    onReject,
    onRevoke,
    onCancelRequest,
    onDismissHandled,
    balancesSlot,
    openStage = "detail",
    readOnlyNote,
    teammatesOffLine,
  } = input;

  const [stage, setStage] = useState<DetailStage>("detail");
  // The reject reason is the ACTIONS slot's second stage. The sheet holds it
  // so hardware back can close the reason input exactly like its visible
  // Back (only the sheet layer hears the key); the actions' own copy of the
  // state remains the fallback for a host that passes nothing.
  const [rejectStage, setRejectStage] = useState<1 | 2>(
    openStage === "reject" ? 2 : 1
  );

  useEffect(() => {
    if (visible) {
      setStage("detail");
      setRejectStage(openStage === "reject" ? 2 : 1);
    }
  }, [visible, openStage]);
  // The success morph (D3/D4): the host swaps the refreshed view in — a
  // changed request object always returns the sheet to the detail stage.
  useEffect(() => {
    setStage("detail");
  }, [request]);

  if (request == null) return null;

  const split = splitDaySummary(request.dates);
  const submitting = actionState.kind === "submitting";
  const settled = actionState.kind !== "handled";
  const canRevoke =
    !readOnly &&
    readOnlyNote == null &&
    request.status === "approved" &&
    settled &&
    onRevoke != null;
  const canCancel =
    readOnly &&
    (request.status === "pending" || request.status === "approved") &&
    settled &&
    onCancelRequest != null;
  // The stage swaps the sheet's title/subtitle (announced via the header
  // semantics — the a11y floor, D6).
  const title =
    stage === "revoke"
      ? "Revoke leave"
      : stage === "cancel"
        ? "Cancel this leave request?"
        : readOnly
          ? "Leave request"
          : (request.employeeName ?? "Leave request");
  const subtitle =
    stage === "revoke"
      ? `${request.employeeName ?? "Team member"} · ${formatLeaveRange(request.startDate, request.endDate)}`
      : stage === "cancel"
        ? `${formatLeaveRange(request.startDate, request.endDate)} · ${workingDaysCopy(request.workingDays)}`
        : readOnly
          ? undefined
          : "Leave request";

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      detents={["auto"]}
      dismissible={!submitting}
      // One stage per press, innermost first: back closes the reject reason
      // input, then a revoke/cancel stage, then the sheet itself. Mid-write
      // it is omitted so the press is swallowed (the write must settle), and
      // it is always consumed — never handed to the list behind.
      onBackStep={
        submitting || actionState.kind === "handled"
          ? undefined
          : stage !== "detail"
            ? () => setStage("detail")
            : rejectStage === 2
              ? () => setRejectStage(1)
              : undefined
      }
    >
      {actionState.kind === "handled" ? (
        <>
          <InlineNotice
            message="This request was already handled"
            tone="neutral"
          />
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            onPress={onDismissHandled}
          >
            OK
          </Button>
        </>
      ) : stage === "revoke" && canRevoke ? (
        <RevokeSheet
          request={request}
          submitting={submitting && actionState.action === "revoke"}
          errorMessage={
            actionState.kind === "error" ? actionState.message : null
          }
          onBack={() => setStage("detail")}
          onConfirm={(reason) => onRevoke?.(reason)}
          onDismissHandled={onDismissHandled}
        />
      ) : stage === "cancel" && canCancel ? (
        <CancelSheet
          request={request}
          submitting={submitting && actionState.action === "cancel"}
          errorMessage={
            actionState.kind === "error" ? actionState.message : null
          }
          onBack={() => setStage("detail")}
          onConfirm={() => onCancelRequest?.()}
          onDismissHandled={onDismissHandled}
        />
      ) : (
        <>
          {!readOnly ? (
            <View style={styles.identity}>
              <Avatar
                name={request.employeeName ?? ""}
                uri={request.employeeAvatarUrl ?? null}
                size="md"
              />
              <View style={styles.identityTexts}>
                <Text style={styles.identityName}>
                  {request.employeeName ?? "Team member"}
                </Text>
                {request.employeeCode ? (
                  <Text style={styles.identitySub}>{request.employeeCode}</Text>
                ) : null}
              </View>
            </View>
          ) : null}

          <View style={styles.kvRows}>
            {/* The request's catalog type leads the facts — it is WHAT is
                being consumed (the review P2: the balances card lists
                unrelated types and nothing named the request's own).
                Legacy rows predate the catalog — absent → no row. */}
            {request.leaveTypeName ? (
              <View style={styles.kvRow}>
                <Text style={styles.kvLabel}>Leave type</Text>
                <Text style={styles.kvValue} numberOfLines={1}>
                  {request.leaveTypeName}
                </Text>
              </View>
            ) : null}
            {/* 23-14 — "Day part" now: the apply form has a real "Leave
                type" section, so a bare "Type" here read as that picker
                (the copy fix rides the same review round). */}
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Day part</Text>
              <Text style={styles.kvValue}>
                {LEAVE_TYPE_LABELS[request.part]}
              </Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Dates</Text>
              <Text style={styles.kvValue}>
                {formatLeaveRange(request.startDate, request.endDate)}
              </Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Working days</Text>
              <Text style={styles.kvValue}>
                {workingDaysCopy(request.workingDays)}
              </Text>
            </View>
            <View style={styles.kvRow}>
              <Text style={styles.kvLabel}>Status</Text>
              <LeaveStatusBadge status={request.status} size="sm" />
            </View>
          </View>

          {/* Epic 24 — the "also off" glance sits under the facts, as a
              plain sentence (never a colour cue). */}
          {teammatesOffLine != null ? (
            <Text style={styles.teammatesOff}>{teammatesOffLine}</Text>
          ) : null}

          {/* 23-14 — the requesting employee's balances, in compact mode.
              The sheet never calls the API itself: the balances (loading
              included) arrive as a rendered slot from the host. */}
          {balancesSlot != null ? balancesSlot : null}

          {request.reason.trim() !== "" ? (
            <View style={styles.reasonBox}>
              <Text style={styles.reasonLabel}>Reason</Text>
              <Text style={styles.reasonText}>{`“${request.reason}”`}</Text>
            </View>
          ) : null}

          {split ? (
            <View style={styles.splitBlock}>
              {request.dates.map((day) => (
                <View key={day.date} style={styles.splitRow}>
                  <Text style={styles.splitDate}>
                    {formatLeaveDate(day.date)}
                  </Text>
                  <LeaveStatusBadge status={day.state} size="sm" />
                </View>
              ))}
            </View>
          ) : null}

          {actionState.kind === "error" ? (
            <InlineError message={actionState.message} />
          ) : null}

          {readOnlyNote != null ? (
            <Text style={styles.decisionNote} accessibilityLiveRegion="polite">
              {readOnlyNote}
            </Text>
          ) : (
            <LeaveDetailActions
              request={request}
              readOnly={readOnly}
              visible={visible}
              initialReject={openStage === "reject"}
              rejectStage={rejectStage}
              onRejectStageChange={setRejectStage}
              submitting={submitting}
              approveInFlight={submitting && actionState.action === "approve"}
              rejectInFlight={submitting && actionState.action === "reject"}
              onApprove={onApprove}
              onReject={onReject}
              onEnterRevoke={canRevoke ? () => setStage("revoke") : undefined}
              onEnterCancel={canCancel ? () => setStage("cancel") : undefined}
            />
          )}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s3,
  },
  identityTexts: {
    flex: 1,
    minWidth: 0,
  },
  identityName: {
    ...typography.bodyStrong,
    color: colors.textStrong,
  },
  identitySub: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  kvRows: {
    gap: spacing.s2,
  },
  kvRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.s3,
    minHeight: 28,
  },
  kvLabel: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  kvValue: {
    ...typography.body,
    color: colors.textStrong,
    textAlign: "right",
    flexShrink: 1,
  },
  reasonBox: {
    backgroundColor: colors.surfacePage,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    padding: spacing.s3,
    gap: spacing.s1,
  },
  reasonLabel: {
    ...typography.caption,
    fontWeight: "600",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: colors.textMuted,
  },
  reasonText: {
    ...typography.body,
    color: colors.textBody,
  },
  splitBlock: {
    gap: spacing.s2,
    backgroundColor: colors.surfacePage,
    borderRadius: radius.md,
    padding: spacing.s3,
  },
  splitRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.s3,
    minHeight: 28,
  },
  splitDate: {
    ...typography.bodySm,
    color: colors.textBody,
  },
  teammatesOff: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  decisionNote: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
});

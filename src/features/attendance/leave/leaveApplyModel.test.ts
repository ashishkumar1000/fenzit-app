/**
 * Pure-model tests for `leaveApplyModel` (Story 17-5, spec §4): the
 * half-day visibility truth table, the reset-note set/clear, the From-past-
 * To clear, the Clear-affordance part pin, the wire-body matrix (endDate
 * omitted on single; part omitted on full_day; both together), the count
 * copy's integer-verbatim plural rule (NO 0.5 anywhere — review F1), and
 * the today−7 picker-floor arithmetic across month/year rollovers.
 */
import {
  buildApplyBody,
  buildWireDates,
  changePart,
  clearTo,
  initialLeaveForm,
  isHalfDayVisible,
  isSingleDate,
  LEAVE_MIN_PAST_DAYS,
  leaveTypeOptionCaption,
  minSelectableDate,
  pickFrom,
  pickTo,
  sortLeaveTypes,
  typeOptions,
  typeSelectable,
  workingDaysCopy,
} from "./leaveApplyModel";

describe("half-day visibility (spec D3 — zero-date hole)", () => {
  it("no From ⇒ Full-day only (the empty state never offers halves)", () => {
    const step = initialLeaveForm();
    expect(isHalfDayVisible(step.state)).toBe(false);
    expect(typeOptions(step.state)).toEqual([
      { value: "full_day", label: "Full day" },
    ]);
  });

  it("From, no To ⇒ all three type options", () => {
    const step = pickFrom(initialLeaveForm().state, "2026-10-05");
    expect(isHalfDayVisible(step.state)).toBe(true);
    expect(typeOptions(step.state).map((o) => o.value)).toEqual([
      "full_day",
      "first_half",
      "second_half",
    ]);
  });

  it("To == From ⇒ still single-date, half-day stays allowed", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    expect(isSingleDate(base.state.from, base.state.to)).toBe(true);
    const step = pickTo(base.state, "2026-10-05");
    expect(isHalfDayVisible(step.state)).toBe(true);
    expect(typeOptions(step.state)).toHaveLength(3);
  });

  it("a true range ⇒ the control collapses to a single Full day segment", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    const step = pickTo(base.state, "2026-10-09");
    expect(isHalfDayVisible(step.state)).toBe(false);
    expect(typeOptions(step.state)).toEqual([
      { value: "full_day", label: "Full day" },
    ]);
  });
});

describe("the reset rule (half-day on a range resets + notes)", () => {
  it("picking a DIFFERENT To while first_half resets to full_day + the note", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    const half = changePart(base.state, "first_half");
    expect(half.state.part).toBe("first_half");
    const step = pickTo(half.state, "2026-10-09");
    expect(step.state.part).toBe("full_day");
    expect(step.resetNote).toBe(true);
  });

  it("picking To == From keeps the half-day and never notes", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    const half = changePart(base.state, "second_half");
    const step = pickTo(half.state, "2026-10-05");
    expect(step.state.part).toBe("second_half");
    expect(step.resetNote).toBe(false);
  });

  it("the note clears on the next type change", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    const reset = pickTo(
      changePart(base.state, "first_half").state,
      "2026-10-09"
    );
    expect(reset.resetNote).toBe(true);
    const after = changePart(reset.state, "full_day");
    expect(after.resetNote).toBe(false);
  });

  it("the note clears on the next date change", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    const reset = pickTo(
      changePart(base.state, "first_half").state,
      "2026-10-09"
    );
    const after = pickFrom(reset.state, "2026-10-06");
    expect(after.resetNote).toBe(false);
  });
});

describe("range invariants", () => {
  it("From moved past a picked To clears the To (never an inverted range)", () => {
    const base = pickTo(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "2026-10-09"
    );
    expect(base.state.to).toBe("2026-10-09");
    const moved = pickFrom(base.state, "2026-10-12");
    expect(moved.state.to).toBeNull();
    expect(moved.state.from).toBe("2026-10-12");
    expect(moved.resetNote).toBe(false);
  });

  it("Clear on To returns half-day options and part stays full_day (no silent restore)", () => {
    const base = pickTo(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "2026-10-09"
    );
    const cleared = clearTo(base.state);
    expect(cleared.state.to).toBeNull();
    expect(cleared.state.part).toBe("full_day"); // was reset by the range; stays
    expect(cleared.resetNote).toBe(false);
    expect(isHalfDayVisible(cleared.state)).toBe(true);
  });

  it("Clear on To==From keeps the half-day that still applies to the single date", () => {
    const base = pickFrom(initialLeaveForm().state, "2026-10-05");
    const half = changePart(base.state, "first_half");
    const withSameTo = pickTo(half.state, "2026-10-05");
    const cleared = clearTo(withSameTo.state);
    expect(cleared.state.to).toBeNull();
    expect(cleared.state.part).toBe("first_half");
  });

  it("pickTo without From is a defensive no-op (the row is gated on From)", () => {
    const step = pickTo(initialLeaveForm().state, "2026-10-05");
    expect(step.state.from).toBeNull();
    expect(step.state.to).toBeNull();
  });
});

describe("the wire-body matrix (endDate omitted on single; part omitted on full_day)", () => {
  it("single date + full_day ⇒ both omitted", () => {
    const state = pickFrom(initialLeaveForm().state, "2026-10-05").state;
    expect(buildWireDates(state)).toEqual({ startDate: "2026-10-05" });
  });

  it("single date + first_half ⇒ part present, endDate still omitted", () => {
    const state = changePart(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "first_half"
    ).state;
    expect(buildWireDates(state)).toEqual({
      startDate: "2026-10-05",
      part: "first_half",
    });
  });

  it("a range ⇒ endDate present, part absent (a range is always full_day)", () => {
    const state = pickTo(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "2026-10-09"
    ).state;
    expect(buildWireDates(state)).toEqual({
      startDate: "2026-10-05",
      endDate: "2026-10-09",
    });
  });

  it("To == From normalizes to single-date on the wire (no same-day duplicate)", () => {
    const state = pickTo(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "2026-10-05"
    ).state;
    expect(buildWireDates(state)).toEqual({ startDate: "2026-10-05" });
  });

  it("no From ⇒ no wire body at all (the submit gate never calls it)", () => {
    expect(buildWireDates(initialLeaveForm().state)).toBeNull();
  });

  it("buildApplyBody adds the trimmed reason to the normalized dates", () => {
    const state = changePart(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "second_half"
    ).state;
    expect(buildApplyBody(state, "Family event")).toEqual({
      startDate: "2026-10-05",
      part: "second_half",
      reason: "Family event",
    });
  });
});

describe("count copy — the server integer, verbatim (review F1: no 0.5)", () => {
  it("1 ⇒ singular", () => {
    expect(workingDaysCopy(1)).toBe("1 working day");
  });

  it("any other integer ⇒ plural, interpolated verbatim", () => {
    expect(workingDaysCopy(0)).toBe("0 working days");
    expect(workingDaysCopy(2)).toBe("2 working days");
    expect(workingDaysCopy(62)).toBe("62 working days");
  });
});

describe("the picker floor — today − 7 (LEAVE_MAX_PAST_DAYS mirror)", () => {
  it("subtracts exactly 7 days within a month", () => {
    expect(minSelectableDate("2026-10-20")).toBe("2026-10-13");
    expect(LEAVE_MIN_PAST_DAYS).toBe(7);
  });

  it("rolls back across a month boundary", () => {
    expect(minSelectableDate("2026-03-05")).toBe("2026-02-26");
  });

  it("rolls back across a year boundary", () => {
    expect(minSelectableDate("2026-01-03")).toBe("2025-12-27");
  });

  it("handles a short month (March − 7 from the 3rd)", () => {
    expect(minSelectableDate("2026-03-03")).toBe("2026-02-24");
  });
});

describe("the leave type picker model (23-14)", () => {
  const type = (
    id: string,
    name: string,
    accrualMode: "monthly" | "annual" | "none" | null,
    accrualDays: number | null
  ) => ({ id, name, accrualMode, accrualDays });

  it("sortLeaveTypes orders monthly first (higher rate first), then none, then the rest; ties by name; input untouched", () => {
    const rows = [
      type("t-annual", "Bereavement", "annual", 3),
      type("t-sick", "Sick", "monthly", 1),
      type("t-comp", "Comp-Off", "none", null),
      type("t-earned", "Earned", "monthly", 1),
      type("t-other", "Legacy", null, 9),
      type("t-casual", "Casual", "monthly", 2),
    ];
    const snapshot = rows.map((r) => r.id);
    const sorted = sortLeaveTypes(rows);
    expect(sorted.map((r) => r.id)).toEqual([
      "t-casual", // monthly 2
      "t-earned", // monthly 1, name tiebreak over Sick
      "t-sick",
      "t-comp", // none
      "t-other", // null mode, 9 days
      "t-annual", // annual, 3 days
    ]);
    // Never mutates the caller's catalog.
    expect(rows.map((r) => r.id)).toEqual(snapshot);
  });

  it("sortLeaveTypes treats missing accrualDays as zero and keeps deterministic name order", () => {
    const rows = [
      type("t-b", "Bravo", "annual", null),
      type("t-a", "Alpha", "annual", 0),
      type("t-c", "Charlie", "annual", undefined as unknown as null),
    ];
    expect(sortLeaveTypes(rows).map((r) => r.id)).toEqual([
      "t-a",
      "t-b",
      "t-c",
    ]);
  });

  it("leaveTypeOptionCaption addresses the mode-none line to the viewer", () => {
    expect(leaveTypeOptionCaption("none", null)).toBe(
      "Owner approves each request"
    );
    expect(leaveTypeOptionCaption("none", 4, "owner")).toBe(
      "You approve each request"
    );
    expect(leaveTypeOptionCaption("none", null, "owner")).toBe(
      "You approve each request"
    );
  });

  it("leaveTypeOptionCaption renders empty when the balance or mode is unknown", () => {
    expect(leaveTypeOptionCaption("monthly", null)).toBe("");
    expect(leaveTypeOptionCaption(null, 4)).toBe("");
    expect(leaveTypeOptionCaption("annual", null, "owner")).toBe("");
  });

  it("leaveTypeOptionCaption formats overdrawn, singular, plural and rounded decimals", () => {
    expect(leaveTypeOptionCaption("monthly", -2.46)).toBe("Overdrawn by 2.5");
    expect(leaveTypeOptionCaption("annual", -1)).toBe("Overdrawn by 1");
    expect(leaveTypeOptionCaption("monthly", 0)).toBe("0 days left");
    expect(leaveTypeOptionCaption("monthly", 1)).toBe("1 day left");
    expect(leaveTypeOptionCaption("monthly", 1.04)).toBe("1 day left");
    expect(leaveTypeOptionCaption("annual", 2.5)).toBe("2.5 days left");
  });

  it("typeSelectable mirrors the BE gate: none/missing-balance/allow-over always selectable; accrual needs > 0", () => {
    // Mode none (Comp-Off) carries no balance — always offerable.
    expect(typeSelectable("none", false, 0)).toBe(true);
    expect(typeSelectable("none", false, -3)).toBe(true);
    // A missing balance row must not block a choice; the BE stays the gate.
    expect(typeSelectable("monthly", false, null)).toBe(true);
    expect(typeSelectable(null, false, null)).toBe(true);
    // Allow-over types may go negative.
    expect(typeSelectable("monthly", true, 0)).toBe(true);
    expect(typeSelectable("annual", true, -5)).toBe(true);
    // Accrual types need remaining > 0; 0.5 still covers a half-day.
    expect(typeSelectable("monthly", false, 0)).toBe(false);
    expect(typeSelectable("annual", false, -0.1)).toBe(false);
    expect(typeSelectable("monthly", false, 0.5)).toBe(true);
    expect(typeSelectable(null, false, 0)).toBe(false);
    expect(typeSelectable(null, false, 1)).toBe(true);
  });

  it("buildApplyBody omits an untyped leaveTypeId and sends a picked one", () => {
    const state = pickFrom(initialLeaveForm().state, "2026-10-05").state;
    expect(buildApplyBody(state, "Family event", null)).toEqual({
      startDate: "2026-10-05",
      reason: "Family event",
    });
    expect(
      Object.prototype.hasOwnProperty.call(
        buildApplyBody(state, "Family event", null),
        "leaveTypeId"
      )
    ).toBe(false);
    expect(buildApplyBody(state, "Family event", "lt-sick")).toEqual({
      startDate: "2026-10-05",
      leaveTypeId: "lt-sick",
      reason: "Family event",
    });
  });

  it("buildWireDates omits a stale half-day part on a multi-day range", () => {
    // Defensive wire contract: only single-date requests carry `part`.
    const range = pickTo(
      pickFrom(initialLeaveForm().state, "2026-10-05").state,
      "2026-10-09"
    ).state;
    const dirty = { ...range, part: "first_half" as const };
    expect(buildWireDates(dirty)).toEqual({
      startDate: "2026-10-05",
      endDate: "2026-10-09",
    });
  });
});

/**
 * pendingReadOnlyNote (plan 28-20): a pending row the API says the caller
 * cannot decide carries a read-only note; every other row is actionable or
 * not a decision surface and carries none.
 */
import type { LeaveRequestRow } from "../../../services/resources/attendanceLeave";
import { pendingReadOnlyNote } from "./requestsModel";

function row(overrides: Partial<LeaveRequestRow> = {}): LeaveRequestRow {
  return {
    id: "r1",
    employeeId: "e1",
    employeeName: "Arya Nair",
    startDate: "2026-10-05",
    endDate: "2026-10-05",
    part: "full_day",
    reason: "Family",
    status: "pending",
    workingDays: 1,
    totalDays: 1,
    createdBy: "self",
    createdAt: "2026-09-29T10:00:00Z",
    dates: [{ date: "2026-10-05", state: "pending" }],
    ...overrides,
  };
}

describe("pendingReadOnlyNote", () => {
  it("higher_manager names the person's first name", () => {
    expect(
      pendingReadOnlyNote(
        row({ decision: { canDecide: false, reason: "higher_manager" } })
      )
    ).toBe("Someone closer to Arya decides this.");
  });

  it("unresolved says no approver is set up", () => {
    expect(
      pendingReadOnlyNote(
        row({ decision: { canDecide: false, reason: "unresolved" } })
      )
    ).toBe("No approver is set up for this request. Ask your admin.");
  });

  it.each([
    ["not_pending", { canDecide: false, reason: "not_pending" as const }],
    ["a null reason", { canDecide: false, reason: null }],
    ["an unknown future reason", { canDecide: false, reason: "xyz" as never }],
  ])("%s falls back to the generic note, never blank", (_n, decision) => {
    expect(pendingReadOnlyNote(row({ decision }))).toBe(
      "You can't decide this request."
    );
  });

  it("a missing name does not break the higher_manager note", () => {
    const note = pendingReadOnlyNote(
      row({
        employeeName: undefined,
        decision: { canDecide: false, reason: "higher_manager" },
      })
    );
    expect(typeof note).toBe("string");
    expect(note).toMatch(/decides this\.$/);
  });

  it("canDecide true has no note", () => {
    expect(
      pendingReadOnlyNote(row({ decision: { canDecide: true, reason: null } }))
    ).toBeNull();
  });

  it("a missing decision (older backend) has no note", () => {
    expect(pendingReadOnlyNote(row())).toBeNull();
    expect(pendingReadOnlyNote(row({ decision: undefined }))).toBeNull();
  });

  it.each(["rejected", "revoked", "cancelled"])(
    "a %s row never carries the note, even when canDecide is false",
    (status) => {
      expect(
        pendingReadOnlyNote(
          row({
            status,
            decision: { canDecide: false, reason: "higher_manager" },
          })
        )
      ).toBeNull();
    }
  );

  // Revoke is gated by the same approver walk; the wire's not_pending on an
  // approved row says nothing about it, so only routing reasons gate Revoke.
  it("an approved row the caller is not an approver for carries the note", () => {
    expect(
      pendingReadOnlyNote(
        row({
          status: "approved",
          decision: { canDecide: false, reason: "higher_manager" },
        })
      )
    ).toBe("Someone closer to Arya decides this.");
  });

  it.each([
    ["not_pending (what the API sends for every decided row)", "not_pending"],
    ["a null reason", null],
  ])("an approved row with %s keeps Revoke (no note)", (_n, reason) => {
    expect(
      pendingReadOnlyNote(
        row({
          status: "approved",
          decision: { canDecide: false, reason: reason as never },
        })
      )
    ).toBeNull();
  });

  it("an approved row with canDecide true has no note", () => {
    expect(
      pendingReadOnlyNote(
        row({
          status: "approved",
          decision: { canDecide: true, reason: null },
        })
      )
    ).toBeNull();
  });
});

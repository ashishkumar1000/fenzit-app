/**
 * leaveNotificationModel edge cases: a drifted payload on a KNOWN event
 * degrades to the honest "Leave updated" card with a role-appropriate tap
 * (owner queue / viewer team queue / employee guarded tab), and blank
 * reason/dates drift rules.
 */
import type { ApiNotification } from "../../services";
import { buildLeaveCards } from "./leaveNotificationModel";

function notification(
  eventType: string,
  payload: Record<string, unknown> | null = {},
  overrides: Partial<ApiNotification> = {}
): ApiNotification {
  return {
    id: `n-${eventType}`,
    jobId: null,
    eventType,
    entityType: "leave",
    entityId: "req-1",
    payload: payload as never,
    readAt: null,
    createdAt: "2026-11-20T08:00:00.000Z",
    ...overrides,
  } as ApiNotification;
}

describe("leave card drift fallback", () => {
  it("a known event with missing required fields degrades to 'Leave updated' with null message", () => {
    const [card] = buildLeaveCards(
      [notification("leave.applied", {})],
      "company_admin"
    );
    expect(card).toMatchObject({
      kind: "leave",
      key: "n-leave.applied",
      title: "Leave updated",
      message: null,
      icon: "CalendarX",
      isUnread: true,
      unreadIds: ["n-leave.applied"],
    });
  });

  it("picks the fallback tap by role: owner queue, viewer team queue, employee guarded tab", () => {
    const make = () => [notification("leave.rejected", {})]; // missing span
    expect(buildLeaveCards(make(), "company_admin")[0].tap).toBe("owner-all");
    expect(buildLeaveCards(make(), "viewer")[0].tap).toBe("team-pending");
    expect(buildLeaveCards(make(), "employee")[0].tap).toBe(
      "attendance-guarded"
    );
  });

  it("a null payload on a known event also degrades without crashing", () => {
    const [card] = buildLeaveCards(
      [notification("leave.approved", null)],
      "employee"
    );
    expect(card).toMatchObject({
      title: "Leave approved",
      message: null,
      icon: "CheckCircle2",
      tap: "attendance-guarded",
    });
  });

  it("leave.pending_reminder with a count below 1 or invalid degrades to the fallback card", () => {
    for (const pendingCount of [undefined, -1, 0, 0.5, "2", null]) {
      const [card] = buildLeaveCards(
        [notification("leave.pending_reminder", { pendingCount })],
        "company_admin"
      );
      expect(card.title).toBe("Leave updated");
      expect(card.message).toBeNull();
      expect(card.tap).toBe("owner-all");
    }
  });

  it("a whitespace-only rejection reason is treated as absent", () => {
    const [card] = buildLeaveCards(
      [
        notification("leave.rejected", {
          startDate: "2026-10-05",
          endDate: "2026-10-09",
          reason: "   ",
        }),
      ],
      "employee"
    );
    expect(card.message).toBe("5–9 Oct 2026");
  });

  it("a non-approver-manager role still receives approver notices with role-neutral copy", () => {
    for (const who of ["", null, 42]) {
      const [card] = buildLeaveCards(
        [
          notification("leave.approver_added", {
            employeeName: who,
            startDate: "2026-10-05",
            endDate: "2026-10-09",
          }),
        ],
        "viewer"
      );
      expect(card.title).toBe("Now waiting for your approval");
      expect(card.message).toBe("5–9 Oct 2026");
      expect(card.tap).toBe("team-pending");
    }
  });
});

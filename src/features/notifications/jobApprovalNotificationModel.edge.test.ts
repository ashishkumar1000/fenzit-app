/**
 * jobApprovalNotificationModel edge cases: name caps, surrogate-pair safe
 * truncation, rejection reason copy/cap (rejected-only), drifted payload
 * degradation, and mixed-row filtering/order/unread bookkeeping.
 */
import type { ApiNotification } from "../../services";
import {
  buildJobApprovalCards,
  type JobApprovalNotificationCardData,
} from "./jobApprovalNotificationModel";

function row(
  eventType: string,
  payload: Record<string, unknown> = {},
  overrides: Partial<ApiNotification> = {}
): ApiNotification {
  return {
    id: `n-${eventType}`,
    jobId: "job-1",
    eventType,
    entityType: "job",
    entityId: "job-1",
    payload,
    readAt: null,
    createdAt: "2026-11-27T08:00:00.000Z",
    ...overrides,
  };
}

const one = (n: ApiNotification): JobApprovalNotificationCardData =>
  buildJobApprovalCards([n])[0];

describe("job approval payload caps", () => {
  it("truncates customer and employee names at 30 chars, leaving job number whole", () => {
    const longName = "Sri Lakshmi Narasimha Traders Ltd";
    const card = one(
      row("job.submitted", {
        job_number: "JB-2026-0042-LONG-NUMBER",
        customer_name: longName,
        employee_name: longName,
      })
    );
    const truncated = `${longName.slice(0, 30)}…`;
    expect(card.message).toBe(
      `JB-2026-0042-LONG-NUMBER · ${truncated} · ${truncated}`
    );
  });

  it("leaves names of exactly 30 characters unchanged", () => {
    const exact = "A".repeat(30);
    const card = one(
      row("job.submitted", {
        customer_name: exact,
        employee_name: exact,
      })
    );
    expect(card.message).toBe(`${exact} · ${exact}`);
  });

  it("never splits a surrogate pair when the cap lands on a high surrogate", () => {
    const emoji = "🚀"; // one code point, two UTF-16 units
    const name = `${"a".repeat(29)}${emoji}tail`;
    const card = one(row("job.submitted", { customer_name: name }));
    expect(card.message).toBe(`${"a".repeat(29)}…`);
    // No lone high surrogate leaked into the display string.
    expect(card.message?.includes("\ud83d")).toBe(false);
  });
});

describe("rejection reason copy", () => {
  it("appends the reason only for job.rejected when the base fields exist", () => {
    const card = one(
      row("job.rejected", {
        job_number: "JB-1",
        customer_name: "Asha Rao",
        reason: "Missing photo proof",
      })
    );
    expect(card.title).toBe("Your job was rejected");
    expect(card.message).toBe("JB-1 · Asha Rao — Missing photo proof");
  });

  it("renders the reason alone when the base fields are absent", () => {
    const card = one(row("job.rejected", { reason: "Outside service area" }));
    expect(card.message).toBe("Outside service area");
  });

  it("caps the rejection reason at 80 chars, leaving an exact-80 reason unchanged", () => {
    const exact = "R".repeat(80);
    expect(one(row("job.rejected", { reason: exact })).message).toBe(exact);

    const over = "R".repeat(81);
    expect(one(row("job.rejected", { reason: over })).message).toBe(
      `${"R".repeat(80)}…`
    );
  });

  it("ignores a reason field on non-rejected events", () => {
    const card = one(
      row("job.approved", { job_number: "JB-1", reason: "Should not show" })
    );
    expect(card.message).toBe("JB-1");

    const empty = one(row("job.approved", { reason: "Should not show" }));
    expect(empty.message).toBeNull();
  });

  it("treats a blank/whitespace reason as absent", () => {
    const card = one(
      row("job.rejected", {
        job_number: "JB-1",
        reason: "   ",
      })
    );
    expect(card.message).toBe("JB-1");
  });
});

describe("drift, filtering and bookkeeping", () => {
  it("drops blank/non-string fields independently and tolerates a null payload", () => {
    expect(
      one(
        row("job.submitted", {
          job_number: "JB-1",
          customer_name: "   ",
          employee_name: 42,
        })
      ).message
    ).toBe("JB-1");
    expect(
      one(row("job.submitted", null as unknown as Record<string, unknown>))
        .message
    ).toBeNull();
  });

  it("excludes non-approval rows and preserves the list's newest-first order with unread ids", () => {
    const cards = buildJobApprovalCards([
      row(
        "job.submitted",
        { job_number: "JB-2" },
        { id: "n2", createdAt: "2026-11-28T08:00:00.000Z" }
      ),
      row("on_my_way", { job_number: "JB-9" }, { id: "n-step" }),
      row(
        "job.cancelled",
        { job_number: "JB-1" },
        {
          id: "n1",
          createdAt: "2026-11-26T08:00:00.000Z",
          readAt: "2026-11-26T09:00:00.000Z",
        }
      ),
    ]);

    expect(cards.map((c) => c.key)).toEqual(["n2", "n1"]);
    expect(cards[0]).toMatchObject({ isUnread: true, unreadIds: ["n2"] });
    expect(cards[1]).toMatchObject({ isUnread: false, unreadIds: [] });
    expect(cards[1].title).toBe("Your pending job was cancelled");
  });

  it("returns an empty list for empty input and all jobless rows", () => {
    expect(buildJobApprovalCards([])).toEqual([]);
    expect(
      buildJobApprovalCards([
        row("job.edited", { job_number: "JB-1" }, { jobId: null }),
      ])
    ).toEqual([]);
  });
});

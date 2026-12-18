/**
 * jobAssignedNotificationModel — the `job.assigned` technician card
 * (Firebase plan, user decision 2026-11-07). Requirements pinned here:
 * one readable "New job assigned" card per assignment row (never a workflow
 * stage), payload fields read in BOTH naming conventions and degrading
 * independently, customer name truncated at the 30-char cap, invalid
 * scheduled starts dropped, unread state derived from readAt, and jobless
 * rows dropped as wire drift (no dead deep-link card).
 */
import type { ApiNotification } from "../../services";
import {
  JOB_ASSIGNED_TITLE,
  buildJobAssignedCards,
  readJobAssignedParts,
} from "./jobAssignedNotificationModel";

function row(
  overrides: Partial<ApiNotification> & { payload?: unknown } = {}
): ApiNotification {
  return {
    id: "n1",
    jobId: "job-1",
    eventType: "job.assigned",
    entityType: "job",
    entityId: "job-1",
    payload: {
      job_number: "JOB-1042",
      customer_name: "Sharma Electronics",
      scheduled_start: "2026-11-12T05:00:00.000Z",
    },
    readAt: null,
    createdAt: "2026-11-11T08:00:00.000Z",
    ...overrides,
  } as ApiNotification;
}

describe("readJobAssignedParts", () => {
  it("reads snake_case payload fields (the Story 3.1 RPC convention)", () => {
    expect(
      readJobAssignedParts({
        job_number: "JOB-1042",
        customer_name: "Sharma Electronics",
        scheduled_start: "2026-11-12T05:00:00Z",
      })
    ).toEqual({
      jobNumber: "JOB-1042",
      customerName: "Sharma Electronics",
      scheduledStart: "2026-11-12T05:00:00Z",
    });
  });

  it("reads camelCase payload fields (new wire surface)", () => {
    expect(
      readJobAssignedParts({
        jobNumber: "JOB-9",
        customerName: "Asha Rao",
        scheduledStart: "2026-11-12T05:00:00Z",
      })
    ).toEqual({
      jobNumber: "JOB-9",
      customerName: "Asha Rao",
      scheduledStart: "2026-11-12T05:00:00Z",
    });
  });

  it("prefers camelCase when both conventions are present", () => {
    expect(
      readJobAssignedParts({
        jobNumber: "Camel-1",
        job_number: "Snake-1",
        customerName: "Camel Customer",
        customer_name: "Snake Customer",
        scheduledStart: "2026-01-02T03:04:05Z",
        scheduled_start: "2026-06-07T08:09:10Z",
      })
    ).toEqual({
      jobNumber: "Camel-1",
      customerName: "Camel Customer",
      scheduledStart: "2026-01-02T03:04:05Z",
    });
  });

  it("degrades each field independently when blank, whitespace, or non-string", () => {
    expect(
      readJobAssignedParts({
        job_number: "   ",
        customer_name: 42,
        scheduled_start: null,
      })
    ).toEqual({
      jobNumber: null,
      customerName: null,
      scheduledStart: null,
    });
  });

  it("falls back to snake_case when camelCase is blank or malformed", () => {
    expect(
      readJobAssignedParts({
        jobNumber: "   ",
        job_number: "JOB-77",
        customerName: null,
        customer_name: "Ravi",
        scheduledStart: 123,
        scheduled_start: "2026-11-12T05:00:00Z",
      })
    ).toEqual({
      jobNumber: "JOB-77",
      customerName: "Ravi",
      scheduledStart: "2026-11-12T05:00:00Z",
    });
  });

  it("truncates the customer name at the 30-char cap with an ellipsis, job number untouched", () => {
    const longCustomer = "Sri Lakshmi Narasimha Traders Ltd"; // 33 chars
    const result = readJobAssignedParts({
      job_number: "JOB-2026-0042-LONG-NUMBER",
      customer_name: longCustomer,
    });
    expect(longCustomer.length).toBeGreaterThan(30);
    expect(result.customerName).toBe(`${longCustomer.slice(0, 30)}…`);
    expect(result.jobNumber).toBe("JOB-2026-0042-LONG-NUMBER");
  });

  it("leaves a customer name of exactly the 30-char cap unchanged", () => {
    const exact = "A".repeat(30);
    expect(readJobAssignedParts({ customer_name: exact }).customerName).toBe(
      exact
    );
  });

  it("never splits a surrogate pair when the cap lands on a high surrogate", () => {
    const emoji = "🚀"; // one code point, two UTF-16 units
    const name = `${"a".repeat(29)}${emoji}tail`;
    const result = readJobAssignedParts({ customer_name: name });
    expect(result.customerName).toBe(`${"a".repeat(29)}…`);
    // No lone high surrogate leaked into the display string.
    expect(result.customerName?.includes("\ud83d")).toBe(false);
  });
});

describe("buildJobAssignedCards", () => {
  it("builds one card per assignment row, preserving list order", () => {
    const cards = buildJobAssignedCards([
      row({ id: "n2", createdAt: "2026-11-12T08:00:00.000Z" }),
      row({
        id: "n1",
        createdAt: "2026-11-11T08:00:00.000Z",
        readAt: "2026-11-11T09:00:00.000Z",
        jobId: "job-2",
      }),
    ]);

    expect(cards).toHaveLength(2);
    expect(cards.map((c) => c.key)).toEqual(["n2", "n1"]);
    expect(cards[0]).toMatchObject({
      kind: "job-assigned",
      key: "n2",
      jobId: "job-1",
      title: JOB_ASSIGNED_TITLE,
      latestCreatedAt: "2026-11-12T08:00:00.000Z",
      isUnread: true,
      unreadIds: ["n2"],
    });
    expect(cards[1]).toMatchObject({
      key: "n1",
      jobId: "job-2",
      isUnread: false,
      unreadIds: [],
    });
  });

  it("composes the message from present parts only in job-number, customer, time order", () => {
    const [card] = buildJobAssignedCards([row()]);
    expect(card.title).toBe("New job assigned");
    expect(card.message).toBe(
      "JOB-1042 · Sharma Electronics · 12 Nov, 10:30 AM"
    );
  });

  it("drops an unparseable scheduled start without losing the other parts", () => {
    const [card] = buildJobAssignedCards([
      row({
        payload: {
          job_number: "JOB-1042",
          customer_name: "Sharma Electronics",
          scheduled_start: "not-a-date",
        },
      }),
    ]);
    expect(card.message).toBe("JOB-1042 · Sharma Electronics");
  });

  it("renders the honest minimal card when the payload has no usable fields", () => {
    const [card] = buildJobAssignedCards([row({ payload: {} })]);
    expect(card.title).toBe("New job assigned");
    expect(card.message).toBeNull();

    const [nullPayload] = buildJobAssignedCards([
      row({ payload: null as unknown as Record<string, unknown> }),
    ]);
    expect(nullPayload.message).toBeNull();
  });

  it("drops jobless rows (wire drift) and never builds a dead deep-link card", () => {
    expect(
      buildJobAssignedCards([
        row({ jobId: null }),
        row({ id: "n-other", eventType: "on_my_way" }),
        row({ id: "n-ok" }),
      ]).map((c) => c.key)
    ).toEqual(["n-ok"]);
  });

  it("returns an empty list for empty input", () => {
    expect(buildJobAssignedCards([])).toEqual([]);
  });
});

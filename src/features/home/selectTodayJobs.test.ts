/**
 * selectTodayJobs — Home's dispatch filter and ordering.
 *
 * The backend returns all statuses for today's IST window; Home shows only
 * active work (scheduled / in_progress), sorted by start time ascending, with
 * malformed timestamps treated as ties and an open-ended job (null
 * scheduledEnd) ahead of a bounded one on the same start.
 */
import type { ProfileJob } from "../../services";
import { selectTodayJobs } from "./selectTodayJobs";

type JobLike = Pick<
  ProfileJob,
  "id" | "status" | "scheduledStart" | "scheduledEnd"
>;

function job(id: string, overrides: Partial<JobLike> = {}): ProfileJob {
  return {
    id,
    jobNumber: `JB-${id}`,
    tenantId: "t1",
    customerId: "c1",
    technicianId: "tech1",
    serviceLocation: "Home",
    skill: { id: "s1", name: "Plumbing" },
    scheduledStart: "2026-09-04T04:00:00.000Z",
    scheduledEnd: null,
    status: "scheduled",
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-09-03T09:00:00.000Z",
    completedAt: null,
    updatedAt: "2026-09-03T09:00:00.000Z",
    technician: {
      id: "tech1",
      name: "Ravi",
      countryCode: "+91",
      phoneNumber: "9000000000",
      skills: [],
    },
    customer: {
      id: "c1",
      name: "Sharma",
      countryCode: "+91",
      phoneNumber: "9000000001",
      address: null,
      city: null,
    },
    ...overrides,
  } as ProfileJob;
}

const ids = (jobs: ProfileJob[]) => jobs.map((j) => j.id);

describe("selectTodayJobs filtering", () => {
  it("returns an empty list for an empty day", () => {
    expect(selectTodayJobs([])).toEqual([]);
  });

  it("keeps scheduled and in_progress jobs and drops every other status", () => {
    const result = selectTodayJobs([
      job("completed", { status: "completed" }),
      job("scheduled", { status: "scheduled" }),
      job("cancelled", { status: "cancelled" }),
      job("in-progress", { status: "in_progress" }),
      job("unknown", { status: "archived" as ProfileJob["status"] }),
      job("pending", { status: "pending_approval" as ProfileJob["status"] }),
    ]);

    expect(ids(result)).toEqual(["scheduled", "in-progress"]);
  });

  it("does not mutate the input array", () => {
    const input = [
      job("late", { scheduledStart: "2026-09-04T09:00:00.000Z" }),
      job("early", { scheduledStart: "2026-09-04T03:00:00.000Z" }),
    ];
    const snapshot = ids(input);

    const result = selectTodayJobs(input);

    expect(result).not.toBe(input);
    expect(ids(input)).toEqual(snapshot);
    expect(ids(result)).toEqual(["early", "late"]);
  });
});

describe("selectTodayJobs ordering", () => {
  it("sorts by scheduledStart ascending regardless of status", () => {
    const result = selectTodayJobs([
      job("late", {
        status: "in_progress",
        scheduledStart: "2026-09-04T10:00:00.000Z",
      }),
      job("early", {
        status: "scheduled",
        scheduledStart: "2026-09-04T03:00:00.000Z",
      }),
      job("mid", {
        status: "scheduled",
        scheduledStart: "2026-09-04T07:00:00.000Z",
      }),
    ]);

    expect(ids(result)).toEqual(["early", "mid", "late"]);
  });

  it("on the same start, a job with no end time sorts before one with an end", () => {
    const start = "2026-09-04T04:00:00.000Z";
    const withEnd = job("with-end", {
      scheduledStart: start,
      scheduledEnd: "2026-09-04T06:00:00.000Z",
    });
    const noEnd = job("no-end", { scheduledStart: start, scheduledEnd: null });

    expect(ids(selectTodayJobs([withEnd, noEnd]))).toEqual([
      "no-end",
      "with-end",
    ]);
    expect(ids(selectTodayJobs([noEnd, withEnd]))).toEqual([
      "no-end",
      "with-end",
    ]);
  });

  it("on the same start, two jobs with the same end preserve input order", () => {
    const start = "2026-09-04T04:00:00.000Z";
    const end = "2026-09-04T06:00:00.000Z";
    const a = job("a", { scheduledStart: start, scheduledEnd: end });
    const b = job("b", { scheduledStart: start, scheduledEnd: end });

    expect(ids(selectTodayJobs([a, b]))).toEqual(["a", "b"]);
    expect(ids(selectTodayJobs([b, a]))).toEqual(["b", "a"]);
  });

  it("on the same start, two jobs with different non-null ends are a tie (input order kept)", () => {
    const start = "2026-09-04T04:00:00.000Z";
    const a = job("a", {
      scheduledStart: start,
      scheduledEnd: "2026-09-04T05:00:00.000Z",
    });
    const b = job("b", {
      scheduledStart: start,
      scheduledEnd: "2026-09-04T07:00:00.000Z",
    });

    expect(ids(selectTodayJobs([b, a]))).toEqual(["b", "a"]);
  });

  it("treats a malformed scheduledStart as a tie instead of returning NaN to sort", () => {
    const malformedNoEnd = job("bad-no-end", {
      scheduledStart: "not-a-date",
      scheduledEnd: null,
    });
    const malformedWithEnd = job("bad-with-end", {
      scheduledStart: "not-a-date",
      scheduledEnd: "2026-09-04T06:00:00.000Z",
    });

    // No throw, and the same start-time tie-break (null end first) applies.
    expect(ids(selectTodayJobs([malformedWithEnd, malformedNoEnd]))).toEqual([
      "bad-no-end",
      "bad-with-end",
    ]);
    expect(() =>
      selectTodayJobs([
        job("valid", { scheduledStart: "2026-09-04T04:00:00.000Z" }),
        malformedWithEnd,
        malformedNoEnd,
      ])
    ).not.toThrow();
  });

  it("keeps a single active job as-is", () => {
    const only = job("only", { status: "in_progress" });
    expect(ids(selectTodayJobs([only]))).toEqual(["only"]);
  });
});

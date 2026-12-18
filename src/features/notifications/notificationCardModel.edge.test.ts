/**
 * notificationCardModel cross-feature grouping rules: job.assigned and
 * approval-lifecycle rows carry a jobId but are one-row composed cards, so
 * the job grouper must skip them (they render via their own builders) while
 * real workflow-step rows still group per job.
 */
import type { ApiNotification } from "../../services";
import { groupNotificationsByJob } from "./notificationCardModel";

function row(
  id: string,
  eventType: string,
  jobId: string | null = "job-1",
  overrides: Partial<ApiNotification> = {}
): ApiNotification {
  return {
    id,
    jobId,
    eventType,
    entityType: jobId ? "job" : null,
    entityId: jobId,
    payload: {
      job_number: "JB-1",
      step: eventType,
      technician_name: "Priya",
    },
    readAt: null,
    createdAt: "2026-11-20T08:00:00.000Z",
    ...overrides,
  };
}

const getTemplate = () => null;

describe("groupNotificationsByJob skips one-row notice families", () => {
  it("excludes job.assigned and all approval-lifecycle rows from the job timeline", () => {
    const cards = groupNotificationsByJob(
      [
        row("n-step", "on_my_way"),
        row("n-assign", "job.assigned"),
        row("n-submitted", "job.submitted"),
        row("n-approved", "job.approved"),
        row("n-rejected", "job.rejected"),
        row("n-cancelled", "job.cancelled"),
        row("n-edited", "job.edited"),
        row("n-added", "job.approver_added"),
        row("n-removed", "job.approver_removed"),
      ],
      getTemplate
    );

    expect(cards).toHaveLength(1);
    expect(cards[0].events.map((e) => e.id)).toEqual(["n-step"]);
  });

  it("a job with only notice rows yields no job card at all", () => {
    expect(
      groupNotificationsByJob(
        [row("n-assign", "job.assigned"), row("n-approved", "job.approved")],
        getTemplate
      )
    ).toEqual([]);
  });
});

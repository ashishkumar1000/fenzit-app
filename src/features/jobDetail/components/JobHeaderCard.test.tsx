/**
 * JobHeaderCard — the job detail's summary card. Its optional pieces must
 * disappear cleanly: urgent badge, status badge, latest-activity badge,
 * service name, city chip, step line, description and notes are each
 * conditional, and the card must not crash or print placeholders for a
 * sparse detail.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { Badge } from "../../../components/ui";
import type { JobDetail } from "../../../services";
import { JobHeaderCard } from "./JobHeaderCard";

function detail(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    id: "j-1",
    jobNumber: "JB-2026-0042",
    tenantId: "t1",
    customerId: "c1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar, Chennai",
    skill: { id: "skill-plumb", name: "Plumbing" },
    scheduledStart: "2026-09-03T10:00:00Z",
    scheduledEnd: null,
    status: "in_progress",
    currentStepIndex: 1,
    currentStep: "in_progress",
    priority: "urgent",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    workflowTemplate: {
      version: 1,
      steps: [
        {
          key: "on_my_way",
          label: "On my way",
          advancesOn: null,
          requiresPhoto: false,
          requiresSignature: false,
          requiresLocation: false,
          setsStatus: null,
        },
        {
          key: "arrived",
          label: "Arrived at site",
          advancesOn: null,
          requiresPhoto: false,
          requiresSignature: false,
          requiresLocation: false,
          setsStatus: null,
        },
      ],
    },
    description: "Leaking tap",
    notesForTechnician: "Ring twice",
    createdAt: "2026-09-03T09:00:00Z",
    completedAt: null,
    updatedAt: "2026-09-03T09:30:00Z",
    technician: {
      id: "tech-1",
      name: "Anil Kumar",
      countryCode: "+91",
      phoneNumber: "9000000001",
      skills: ["Plumbing"],
    },
    customer: {
      id: "c1",
      name: "Ravi Kumar",
      countryCode: "+91",
      phoneNumber: "9000000002",
      address: "12 Anna Nagar",
      city: "Chennai",
      latitude: null,
      longitude: null,
      addressDetails: null,
      formattedAddress: null,
    },
    activityLog: [
      {
        id: "l1",
        eventType: "job_created",
        actorId: "u1",
        metadata: null,
        createdAt: "2026-09-03T09:00:00Z",
      },
      {
        id: "l2",
        eventType: "step_arrived",
        actorId: "tech-1",
        metadata: null,
        createdAt: "2026-09-03T09:30:00Z",
      },
    ],
    attachments: [],
    ...overrides,
  };
}

function render(props: Partial<React.ComponentProps<typeof JobHeaderCard>>) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <JobHeaderCard
        detail={detail()}
        urgent
        statusBadge="progress"
        {...props}
      />
    );
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children)
    );
}

function badges(renderer: ReactTestRenderer) {
  return renderer.root.findAllByType(Badge);
}

describe("JobHeaderCard", () => {
  it("renders all badges, service, city, step line, description and notes", () => {
    const renderer = render({});
    const copy = texts(renderer);
    expect(copy).toEqual(
      expect.arrayContaining([
        "Plumbing",
        "Chennai",
        "Step 2 of 2 — Arrived at site",
        "Leaking tap",
        "Notes for employee",
        "Ring twice",
      ])
    );
    expect(badges(renderer).map((b) => b.props.children)).toEqual(
      expect.arrayContaining([
        "Urgent",
        "In Progress",
        expect.stringContaining("Arrived"),
      ])
    );
  });

  it("hides optional badges and sections when the detail is sparse", () => {
    const renderer = render({
      detail: detail({
        priority: "normal",
        activityLog: [],
        skill: null as never,
        customer: { ...detail().customer, city: null },
        description: null,
        notesForTechnician: null,
        workflowTemplate: null,
      }),
      urgent: false,
      statusBadge: null,
    });
    const copy = texts(renderer);
    expect(copy).toContain("Service");
    expect(copy).not.toContain("Urgent");
    expect(copy).not.toContain("Notes for employee");
    expect(copy).not.toContain("Chennai");
    expect(copy.some((t) => t.startsWith("Step "))).toBe(false);
    expect(badges(renderer)).toHaveLength(0);
  });

  it("falls back to the raw date when scheduledStart is unparseable", () => {
    const renderer = render({
      detail: detail({ scheduledStart: "not-a-date" }),
    });
    expect(texts(renderer)).toContain("not-a-date");
  });

  it("falls back to Unknown step when the template index is out of range", () => {
    const renderer = render({
      detail: detail({ currentStepIndex: 9 }),
    });
    expect(texts(renderer)).toContain("Step 10 of 2 — Unknown step");
  });

  it("hides the step line for a job that is not in progress", () => {
    const renderer = render({
      detail: detail({ status: "scheduled", currentStepIndex: 0 }),
    });
    expect(texts(renderer).some((t) => t.startsWith("Step "))).toBe(false);
  });

  it("handles a missing activityLog without crashing", () => {
    const renderer = render({
      detail: detail({ activityLog: undefined as never }),
    });
    expect(texts(renderer)).toContain("Plumbing");
  });
});

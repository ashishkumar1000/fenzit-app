/**
 * ActivityTimeline — markers, timestamps, location captions and owner-edit
 * history rows. Every event type must render safely: known events get their
 * label, unknown events stay raw, invalid timestamps stay raw, missed
 * locations without a reason use the generic line, and a `job_edited` row's
 * per-field changes render ID fields as "changed" and value fields as
 * before → after (with "—" for missing values).
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import type { ActivityLogEntry } from "../../../services";
import { ActivityTimeline } from "./ActivityTimeline";

function entry(overrides: Partial<ActivityLogEntry>): ActivityLogEntry {
  return {
    id: "log-1",
    eventType: "step_photos_uploaded",
    actorId: "u-1",
    metadata: null,
    createdAt: "2026-09-14T10:00:00Z",
    ...overrides,
  };
}

function render(
  entries: ActivityLogEntry[],
  jobSite: { latitude: number; longitude: number } | null = {
    latitude: 12.9726,
    longitude: 77.5946,
  }
) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <ActivityTimeline
        entries={entries}
        workflowTemplate={null}
        jobSite={jobSite}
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
        : String(node.props.children ?? "")
    );
}

describe("ActivityTimeline markers and labels", () => {
  it("renders created, completed-step, in-progress-step and unknown markers", () => {
    const renderer = render([
      entry({
        id: "l1",
        eventType: "job_created",
        createdAt: "2026-09-14T10:00:00Z",
      }),
      entry({
        id: "l2",
        eventType: "step_completed",
        createdAt: "2026-09-14T10:05:00Z",
      }),
      entry({
        id: "l3",
        eventType: "step_arrived",
        createdAt: "2026-09-14T10:10:00Z",
      }),
      entry({
        id: "l4",
        eventType: "future_event",
        createdAt: "2026-09-14T10:15:00Z",
      }),
    ]);
    const copy = texts(renderer);
    expect(copy).toEqual(
      expect.arrayContaining([
        "Job created",
        "step_completed",
        "step_arrived",
        "future_event",
      ])
    );
  });

  it("keeps an invalid timestamp raw", () => {
    const renderer = render([
      entry({ eventType: "job_created", createdAt: "not-a-timestamp" }),
    ]);
    expect(texts(renderer)).toContain("not-a-timestamp");
  });

  it("shows a location-not-captured line without a reason", () => {
    const renderer = render([
      entry({
        eventType: "step_arrived",
        metadata: { locationCaptured: false },
      }),
    ]);
    expect(texts(renderer)).toContain("Location not captured");
  });
});

describe("ActivityTimeline edit-history rows", () => {
  it("renders ID fields as changed and text/date fields as before → after", () => {
    const renderer = render([
      entry({
        eventType: "job_edited",
        metadata: {
          changes: {
            technicianId: { before: "uuid-old", after: "uuid-new" },
            description: { before: "old text", after: "new text" },
            scheduledStart: {
              before: "2026-09-14T10:00:00Z",
              after: null,
            },
            priority: { before: "normal", after: "urgent" },
            unknownField: { before: "a", after: "b" },
          },
        },
      }),
    ]);
    const copy = texts(renderer);
    expect(copy).toContain("Changed by owner");
    expect(copy).toContain("Employee changed");
    expect(copy).toContain("Description: old text → new text");
    expect(copy).toContain("Priority: Normal → Urgent");
    expect(copy).toContain("unknownField: a → b");
    expect(
      copy.some(
        (line) => line.startsWith("Start time: ") && line.includes("→ —")
      )
    ).toBe(true);
  });

  it("ignores malformed changes metadata on a job_edited row", () => {
    const renderer = render([
      entry({ eventType: "job_edited", metadata: { changes: "bad" as never } }),
      entry({
        id: "l2",
        eventType: "job_edited",
        metadata: { changes: { description: "bad" as never } },
      }),
    ]);
    const copy = texts(renderer);
    expect(copy.filter((line) => line === "Changed by owner")).toHaveLength(2);
  });
});

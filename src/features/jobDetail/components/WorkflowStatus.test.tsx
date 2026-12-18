/**
 * WorkflowStatusCard — job status + workflow template rendered as a progress
 * rail. Completed jobs mark every step done; cancelled jobs keep every step
 * pending; a job that has not started (null current step) says so; and an
 * active step marks earlier steps completed and shows its own label.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { StyleSheet, Text, View } from "react-native";
import { Check } from "lucide-react-native";
import type { WorkflowTemplateStep } from "../../../services";
import { Badge } from "../../../components/ui";
import { colors } from "../../../theme";
import { WorkflowStatusCard } from "./WorkflowStatus";

function step(key: string, label: string): WorkflowTemplateStep {
  return {
    key,
    label,
    advancesOn: null,
    requiresPhoto: false,
    requiresSignature: false,
    requiresLocation: false,
    setsStatus: null,
  };
}

const STEPS = [
  step("on_my_way", "On my way"),
  step("arrived", "Arrived at site"),
  step("photos_uploaded", "Photos uploaded"),
];

function render(
  overrides: Partial<React.ComponentProps<typeof WorkflowStatusCard>> = {}
) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <WorkflowStatusCard
        steps={STEPS}
        currentStepIndex={0}
        jobStatus="in_progress"
        {...overrides}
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

function badge(renderer: ReactTestRenderer) {
  return renderer.root.findByType(Badge);
}

describe("WorkflowStatusCard", () => {
  it("shows the active step position and the pending step label", () => {
    const renderer = render({ currentStepIndex: 1 });
    expect(texts(renderer)).toContain("Step 2 of 3");
    expect(texts(renderer)).toContain("Arrived at site");
    expect(badge(renderer).props.status).toBe("progress");
  });

  it("says Not started when no current step is recorded", () => {
    const renderer = render({ currentStepIndex: null });
    expect(texts(renderer)).toContain("Not started");
    expect(badge(renderer).props.status).toBe("progress");
  });

  it("marks every step finished with a done badge for a completed job", () => {
    const renderer = render({
      currentStepIndex: 1,
      jobStatus: "completed",
    });
    expect(texts(renderer)).toContain("All 3 steps finished");
    expect(badge(renderer).props.status).toBe("done");
    // Still renders every step label on the completed rail.
    expect(texts(renderer)).toEqual(
      expect.arrayContaining([
        "On my way",
        "Arrived at site",
        "Photos uploaded",
      ])
    );
  });

  it("marks the job cancelled and treats every step as pending", () => {
    const renderer = render({
      currentStepIndex: 2,
      jobStatus: "cancelled",
    });
    expect(texts(renderer)).toContain("Job cancelled");
    expect(badge(renderer).props.status).toBe("cancelled");
    expect(renderer.root.findAllByType(Check)).toHaveLength(0);
    const backgrounds = renderer.root
      .findAllByType(View)
      .map((node) => StyleSheet.flatten(node.props.style)?.backgroundColor)
      .filter((background) => background != null);
    // Every step keeps the neutral pending circle/dot rather than any done
    // or in-progress styling.
    expect(
      backgrounds.filter((bg) => bg === colors.status.neutral.bg)
    ).toHaveLength(STEPS.length);
    expect(backgrounds.filter((bg) => bg === colors.textDisabled)).toHaveLength(
      STEPS.length
    );
    expect(
      backgrounds.filter((bg) => bg === colors.status.done.solid)
    ).toHaveLength(0);
  });

  it("handles a single-step template (no connector line, no division by zero)", () => {
    const renderer = render({
      steps: [step("only", "Only step")],
      currentStepIndex: 0,
      jobStatus: "in_progress",
    });
    expect(texts(renderer)).toContain("Step 1 of 1");
    expect(texts(renderer)).toContain("Only step");
  });
});

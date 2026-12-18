/**
 * TeamJobApprovalCard — one pending employee-created job (Epic 24, 24-5):
 * the summary (job number, creator, customer, slot, optional skill/location)
 * and the server-driven decision matrix (Approve/Decline only when the
 * caller may decide; otherwise the quiet read-only note and no buttons).
 */
import React from "react";
import { Text } from "react-native";
import { act, create } from "react-test-renderer";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";
import { Button, Card } from "../../../components/ui";
import type { ApiJob } from "../../../services";
import { TeamJobApprovalCard } from "./TeamJobApprovalCard";

function makeJob(overrides: Partial<ApiJob> = {}): ApiJob {
  return {
    id: "j1",
    jobNumber: "JB-2026-0007",
    tenantId: "t1",
    customerId: "c1",
    customer: { id: "c1", name: "Asha Rao" },
    technicianId: null,
    serviceLocation: "12 Anna Nagar",
    scheduledStart: "2026-12-07T04:30:00.000Z",
    scheduledEnd: "2026-12-07T05:30:00.000Z",
    status: "pending_approval",
    completedAt: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
    createdBy: "u-riya",
    skill: { id: "s1", name: "Plumbing" },
    decision: { canDecide: true, reason: null },
    ...overrides,
  } as ApiJob;
}

const mounted: ReactTestRenderer[] = [];

function renderCard(
  props: Partial<React.ComponentProps<typeof TeamJobApprovalCard>> = {}
): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TeamJobApprovalCard
        job={makeJob()}
        fromName="Riya Nair"
        customerName="Asha Rao"
        {...props}
      />
    );
  });
  mounted.push(renderer);
  return renderer;
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
});

function flatten(children: unknown): string {
  if (
    children === null ||
    children === undefined ||
    typeof children === "boolean"
  ) {
    return "";
  }
  if (typeof children === "string" || typeof children === "number") {
    return String(children);
  }
  if (Array.isArray(children)) return children.map(flatten).join("");
  const el = children as ReactTestInstance;
  return el.props ? flatten(el.props.children) : "";
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) => flatten(node.props.children));
}

function actionButton(renderer: ReactTestRenderer, label: string) {
  return renderer.root
    .findAllByType(Button)
    .find((button) => flatten(button.props.children) === label);
}

describe("minimal card", () => {
  it("renders the row without actions, skill, location or read-only note", () => {
    const renderer = renderCard({
      job: makeJob({ skill: null, serviceLocation: "" }),
    });
    const card = renderer.root.findByType(Card);
    const copy = texts(renderer);

    expect(card.props.interactive).toBe(false);
    expect(card.props.disabled).toBe(false);
    expect(card.props.accessibilityRole).toBeUndefined();
    expect(card.props.accessibilityLabel).toMatch(
      /^Job JB-2026-0007 from Riya Nair for Asha Rao, /
    );
    expect(card.props.accessibilityLabel).not.toContain("Plumbing");
    expect(card.props.accessibilityLabel).not.toContain("decides this");
    expect(renderer.root.findAllByType(Button)).toHaveLength(0);
    expect(copy).toContain("Riya Nair");
    expect(copy).toContain("Asha Rao");
    expect(copy).not.toContain("12 Anna Nagar");
  });
});

describe("actionable card", () => {
  it("shows the skill/location, is tappable, and wires both decisions", () => {
    const onPress = jest.fn();
    const onApprove = jest.fn();
    const onDecline = jest.fn();
    const renderer = renderCard({
      onPress,
      onApprove,
      onDecline,
      approving: false,
    });
    const card = renderer.root.findByType(Card);
    const copy = texts(renderer);

    expect(card.props.interactive).toBe(true);
    expect(card.props.disabled).toBe(false);
    expect(card.props.accessibilityRole).toBe("button");
    expect(card.props.accessibilityLabel).toContain(", Plumbing");
    expect(copy.some((line) => line.includes("Plumbing"))).toBe(true);
    expect(copy).toContain("12 Anna Nagar");

    act(() => {
      card.props.onPress();
    });
    expect(onPress).toHaveBeenCalledTimes(1);

    const decline = actionButton(renderer, "Decline");
    const approve = actionButton(renderer, "Approve");
    expect(decline?.props.disabled).toBe(false);
    expect(approve?.props.disabled).toBe(false);
    expect(approve?.props.loading).toBe(false);
    act(() => {
      decline!.props.onPress();
    });
    act(() => {
      approve!.props.onPress();
    });
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("spins the action buttons while approving and disables a tappable row", () => {
    const onApprove = jest.fn();
    const onDecline = jest.fn();
    const renderer = renderCard({
      approving: true,
      onPress: jest.fn(),
      onApprove,
      onDecline,
    });
    const card = renderer.root.findByType(Card);
    const decline = actionButton(renderer, "Decline");
    const approve = actionButton(renderer, "Approve");

    expect(card.props.disabled).toBe(true);
    expect(decline?.props.disabled).toBe(true);
    expect(approve?.props.disabled).toBe(true);
    expect(approve?.props.loading).toBe(true);
  });

  it("a non-tappable row still offers actions without being disabled", () => {
    const renderer = renderCard({
      approving: true,
      onApprove: jest.fn(),
      onDecline: jest.fn(),
    });
    const card = renderer.root.findByType(Card);
    expect(card.props.disabled).toBe(false);
    expect(actionButton(renderer, "Decline")).toBeDefined();
    expect(actionButton(renderer, "Approve")).toBeDefined();
  });

  it("renders only the action whose handler is provided", () => {
    const approveOnly = renderCard({ onApprove: jest.fn() });
    expect(actionButton(approveOnly, "Approve")).toBeDefined();
    expect(actionButton(approveOnly, "Decline")).toBeUndefined();

    const declineOnly = renderCard({ onDecline: jest.fn() });
    expect(actionButton(declineOnly, "Decline")).toBeDefined();
    expect(actionButton(declineOnly, "Approve")).toBeUndefined();
  });
});

describe("read-only card", () => {
  it("shows the note in place of actions even when handlers are passed", () => {
    const renderer = renderCard({
      readOnlyNote: "Someone closer to Riya decides this.",
      onApprove: jest.fn(),
      onDecline: jest.fn(),
    });
    const card = renderer.root.findByType(Card);
    const copy = texts(renderer);

    expect(renderer.root.findAllByType(Button)).toHaveLength(0);
    expect(copy).toContain("Someone closer to Riya decides this.");
    expect(card.props.accessibilityLabel).toContain(
      ", Someone closer to Riya decides this."
    );
    const note = renderer.root
      .findAllByType(Text)
      .find(
        (node) =>
          flatten(node.props.children) ===
          "Someone closer to Riya decides this."
      );
    expect(note?.props.accessibilityLiveRegion).toBe("polite");
  });
});

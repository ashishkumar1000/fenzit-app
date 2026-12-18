/**
 * GettingStartedCard — the first-run checklist on Home.
 *
 * Steps are driven entirely by the live `hasTechnicians` / `hasJobs` flags:
 *   1. Business account created — always done.
 *   2. Add your first employee — active until a technician exists.
 *   3. Create your first job — locked until a technician exists, then active;
 *      done once a job exists.
 * A step is tappable ONLY while active, and tapping reaches the matching
 * action; done/locked steps carry no press target.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Card } from "../../../components/ui";
import { GettingStartedCard } from "./GettingStartedCard";

type Props = Parameters<typeof GettingStartedCard>[0];

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(props: Partial<Props> = {}) {
  const merged: Props = {
    hasTechnicians: false,
    hasJobs: false,
    onAddTechnician: jest.fn(),
    onCreateJob: jest.fn(),
    ...props,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<GettingStartedCard {...merged} />);
  });
  mounted.push(renderer);
  return { root: renderer.root, props: merged };
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root.findAllByType(Text).map((node) => {
    const children = node.props.children;
    return Array.isArray(children)
      ? children.map((c: unknown) => (c == null ? "" : String(c))).join("")
      : String(children ?? "");
  });
}

function stepCard(root: ReactTestRenderer.ReactTestInstance, label: string) {
  const labelNode = root
    .findAllByType(Text)
    .find((node) => node.props.children === label);
  if (!labelNode) throw new Error(`step "${label}" not rendered`);
  let node: ReactTestRenderer.ReactTestInstance | null = labelNode;
  while (node != null && node.type !== Card) {
    node = node.parent;
  }
  if (node == null) throw new Error(`no Card for step "${label}"`);
  return node;
}

const TECH_LABEL = "Add your first employee";
const JOB_LABEL = "Create your first job";
const BUSINESS_LABEL = "Business account created";

describe("progress and step states", () => {
  it("fresh account: 1 of 3; employee step is active, job step is locked", () => {
    const { root, props } = render({ hasTechnicians: false, hasJobs: false });
    expect(texts(root)).toContain("1 of 3");
    expect(texts(root)).toContain("Get set up");

    expect(stepCard(root, BUSINESS_LABEL).props.interactive).toBe(false);
    expect(stepCard(root, BUSINESS_LABEL).props.onPress).toBeUndefined();

    const tech = stepCard(root, TECH_LABEL);
    expect(tech.props.interactive).toBe(true);
    act(() => tech.props.onPress());
    expect(props.onAddTechnician).toHaveBeenCalledTimes(1);
    expect(stepCard(root, JOB_LABEL).props.interactive).toBe(false);
    expect(stepCard(root, JOB_LABEL).props.onPress).toBeUndefined();
  });

  it("technician added: 2 of 3; employee step is done, job step becomes active", () => {
    const { root, props } = render({ hasTechnicians: true, hasJobs: false });
    expect(texts(root)).toContain("2 of 3");

    const tech = stepCard(root, TECH_LABEL);
    expect(tech.props.interactive).toBe(false);
    expect(tech.props.onPress).toBeUndefined();

    const job = stepCard(root, JOB_LABEL);
    expect(job.props.interactive).toBe(true);
    act(() => job.props.onPress());
    expect(props.onCreateJob).toHaveBeenCalledTimes(1);
    expect(props.onAddTechnician).not.toHaveBeenCalled();
  });

  it("job created too: 3 of 3; every step is done and no step is tappable", () => {
    const { root, props } = render({ hasTechnicians: true, hasJobs: true });
    expect(texts(root)).toContain("3 of 3");

    for (const label of [BUSINESS_LABEL, TECH_LABEL, JOB_LABEL]) {
      const card = stepCard(root, label);
      expect(card.props.interactive).toBe(false);
      expect(card.props.onPress).toBeUndefined();
    }
    expect(props.onAddTechnician).not.toHaveBeenCalled();
    expect(props.onCreateJob).not.toHaveBeenCalled();
  });

  it("jobs without technicians still counts the completed steps honestly", () => {
    // Defensive: inconsistent server flags cannot unlock the employee step or
    // make the job step tappable once it is already done.
    const { root } = render({ hasTechnicians: false, hasJobs: true });
    expect(texts(root)).toContain("2 of 3");
    expect(stepCard(root, TECH_LABEL).props.interactive).toBe(true);
    expect(stepCard(root, JOB_LABEL).props.interactive).toBe(false);
    expect(stepCard(root, JOB_LABEL).props.onPress).toBeUndefined();
  });

  it("always renders the three fixed step labels and the checklist title", () => {
    const { root } = render();
    const shown = texts(root);
    expect(shown).toContain("Get set up");
    expect(shown).toEqual(
      expect.arrayContaining([BUSINESS_LABEL, TECH_LABEL, JOB_LABEL])
    );
  });
});

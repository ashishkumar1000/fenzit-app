/**
 * NoJobsCard — the "Today's jobs" empty state.
 * The hint depends on whether the viewer can write and whether a technician
 * exists to assign to; the decorative backdrop is drawn only after the card
 * has been measured (so it never draws a zero-sized SVG).
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import Svg from "react-native-svg";
import { NoJobsCard } from "./NoJobsCard";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(props: Partial<Parameters<typeof NoJobsCard>[0]>) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<NoJobsCard hasTechnicians={false} {...props} />);
  });
  mounted.push(renderer);
  return renderer;
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function texts(renderer: ReactTestRenderer.ReactTestRenderer): string[] {
  return renderer.root.findAllByType(Text).map((t) => String(t.props.children));
}

describe("NoJobsCard hints", () => {
  it("with technicians, invites the owner to create a job", () => {
    const t = texts(render({ hasTechnicians: true }));
    expect(t).toContain("No jobs yet");
    expect(t).toContain("Create your first job to assign it to an employee.");
  });

  it("without technicians, says to add one first", () => {
    const t = texts(render({ hasTechnicians: false }));
    expect(t).toContain(
      "Add an employee first, then you can create and assign jobs."
    );
    expect(t).not.toContain(
      "Create your first job to assign it to an employee."
    );
  });

  it.each([true, false])(
    "a viewer (canWrite=false) sees the read-only hint even with technicians=%p",
    (hasTechnicians) => {
      const t = texts(render({ hasTechnicians, canWrite: false }));
      expect(t).toContain("No jobs yet");
      expect(t).toContain("Jobs your team creates will show up here.");
      expect(t.join(" ")).not.toMatch(
        /Create your first job|Add an employee first/
      );
    }
  );
});

describe("NoJobsCard backdrop measurement", () => {
  it("draws no SVG until the card has a measured width", () => {
    const renderer = render({ hasTechnicians: true });
    expect(renderer.root.findAllByType(Svg)).toHaveLength(0);

    const body = renderer.root.findAll(
      (node) => typeof node.props.onLayout === "function"
    )[0];
    act(() => {
      body.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 120 } },
      });
    });
    expect(renderer.root.findAllByType(Svg)).toHaveLength(0);
  });

  it("draws the dotted backdrop once a positive width is measured", () => {
    const renderer = render({ hasTechnicians: true });
    const body = renderer.root.findAll(
      (node) => typeof node.props.onLayout === "function"
    )[0];

    act(() => {
      body.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 180, height: 120 } },
      });
    });

    const svgs = renderer.root.findAllByType(Svg);
    expect(svgs).toHaveLength(1);
    expect(svgs[0].props.width).toBe(180);
    expect(svgs[0].props.height).toBe(120);
  });
});

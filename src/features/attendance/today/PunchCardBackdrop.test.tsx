/**
 * PunchCardBackdrop — the punch card's decorative SVG backdrops (owner
 * request 2026-11-10). Requirements pinned:
 *  - all three motifs are decorative: pointerEvents none and hidden from
 *    assistive technology;
 *  - nothing draws before a positive measured layout; a zero width or
 *    height never renders an SVG;
 *  - the card scene anchors its sun/companion/glow to the measured size
 *    (corner-anchored pixels, never percent sizing) and the radiating
 *    halftone decays with distance from the sun (smaller radii farther
 *    away, dropped below the visibility floor);
 *  - WORKED's rays follow the tone prop (default done green, overridden
 *    so a short day never reads "done");
 *  - the LOST PIN blocker uses the cancelled/red ink and evenodd fill.
 */
jest.mock("react-native-svg", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  const shape = (name: string) => (props: Record<string, unknown>) =>
    ReactLib.createElement(View, { ...props, testID: name });
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { ...props, testID: "svg" }),
    Circle: shape("circle"),
    Line: shape("line"),
    Path: shape("path"),
  };
});

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { colors } from "../../../theme";
import {
  LostPinBackdrop,
  PunchCardBackdrop,
  WorkedChipBackdrop,
} from "./PunchCardBackdrop";

type Root = ReactTestRenderer.ReactTestInstance;

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const r of mounted.splice(0)) act(() => r.unmount());
});

function mount(element: React.ReactElement): Root {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  mounted.push(renderer);
  return renderer.root;
}

function shapes(root: Root, id: string) {
  return root.findAll(
    (n) => n.props.testID === id && typeof n.type === "string"
  );
}

function layout(root: Root, width: number, height: number) {
  const host = root.find(
    (n) =>
      typeof n.props?.onLayout === "function" &&
      n.props?.accessibilityElementsHidden === true
  );
  act(() => {
    host.props.onLayout({ nativeEvent: { layout: { width, height } } });
  });
}

function scene(width: number, height: number): Root {
  const root = mount(<PunchCardBackdrop />);
  layout(root, width, height);
  return root;
}

/** The scene's full-size circles (the radiating dots are tiny). */
function sceneCircles(root: Root) {
  return shapes(root, "circle").filter(
    (c) => typeof c.props.r === "number" && c.props.r > 10
  );
}

describe("the decorative contract (all three backdrops)", () => {
  it.each([
    ["PunchCardBackdrop", <PunchCardBackdrop />],
    ["WorkedChipBackdrop", <WorkedChipBackdrop />],
    ["LostPinBackdrop", <LostPinBackdrop />],
  ])("%s is non-interactive and hidden from assistive tech", (_name, el) => {
    const root = mount(el);
    const host = root.find(
      (n) =>
        typeof n.props?.onLayout === "function" &&
        n.props?.accessibilityElementsHidden === true
    );
    expect(host.props.pointerEvents).toBe("none");
    expect(host.props.importantForAccessibility).toBe("no-hide-descendants");
    // Before layout: no SVG is drawn at all.
    expect(shapes(root, "svg")).toHaveLength(0);
  });

  it.each([
    ["PunchCardBackdrop", <PunchCardBackdrop />],
    ["WorkedChipBackdrop", <WorkedChipBackdrop />],
    ["LostPinBackdrop", <LostPinBackdrop />],
  ])("%s draws nothing with a zero width or height", (_name, el) => {
    const root = mount(el);
    layout(root, 0, 80);
    expect(shapes(root, "svg")).toHaveLength(0);
    layout(root, 120, 0);
    expect(shapes(root, "svg")).toHaveLength(0);
    layout(root, 120, 48);
    expect(shapes(root, "svg")).toHaveLength(1);
  });
});

describe("PunchCardBackdrop — the morning sun scene", () => {
  it("measures the card and anchors the sun, companion and glow to pixel corners", () => {
    const root = scene(240, 160);
    const svg = shapes(root, "svg")[0];
    expect(svg.props.width).toBe(240);
    expect(svg.props.height).toBe(160);

    const circles = sceneCircles(root);
    const sun = circles.find((c) => c.props.fill === colors.status.done.solid);
    const companion = circles.find(
      (c) => c.props.fill === colors.status.checkoutMissing.solid
    );
    const glow = circles.find(
      (c) =>
        c.props.fill === colors.punch.ring &&
        typeof c.props.cy === "number" &&
        c.props.cy > 160
    );
    const ripples = circles.filter((c) => c.props.stroke === colors.punch.ring);
    expect(sun).toBeDefined();
    expect(companion).toBeDefined();
    expect(glow).toBeDefined();
    expect(ripples).toHaveLength(2);
    expect(ripples.every((c) => c.props.fill === "none")).toBe(true);

    // Right/top anchored: the sun + companion hug the right edge above the
    // top; the glow sits inside the left edge below the measured bottom.
    expect(sun!.props.cx).toBeGreaterThan(120);
    expect(sun!.props.cy).toBeLessThan(0);
    expect(companion!.props.cx).toBeGreaterThan(120);
    expect(companion!.props.cy).toBeLessThan(0);
    expect(glow!.props.cx).toBeLessThan(120);
    expect(glow!.props.cy).toBeGreaterThan(160);
    // Quiet caps: big fills stay under 7%, ripple strokes under 15%.
    for (const fillShape of [sun, companion, glow]) {
      expect(fillShape!.props.opacity).toBeGreaterThan(0);
      expect(fillShape!.props.opacity).toBeLessThanOrEqual(0.07);
    }
    for (const ripple of ripples) {
      expect(ripple.props.opacity).toBeGreaterThan(0);
      expect(ripple.props.opacity).toBeLessThanOrEqual(0.15);
    }
  });

  it("re-lays out at the new size (corner anchors follow the measurement)", () => {
    const small = scene(240, 160);
    const smallSvg = shapes(small, "svg")[0];
    expect(smallSvg.props.width).toBe(240);
    const smallCircles = sceneCircles(small);
    const smallSun = smallCircles.find(
      (c) => c.props.fill === colors.status.done.solid
    )!;
    const smallCompanion = smallCircles.find(
      (c) => c.props.fill === colors.status.checkoutMissing.solid
    )!;
    const smallGlow = smallCircles.find(
      (c) => c.props.fill === colors.punch.ring && c.props.cy > 160
    )!;
    const smallRipples = smallCircles.filter(
      (c) => c.props.stroke === colors.punch.ring
    );

    const large = scene(360, 120);
    const largeSvg = shapes(large, "svg")[0];
    expect(largeSvg.props.width).toBe(360);
    expect(largeSvg.props.height).toBe(120);
    const largeCircles = sceneCircles(large);
    const largeSun = largeCircles.find(
      (c) => c.props.fill === colors.status.done.solid
    )!;
    const largeCompanion = largeCircles.find(
      (c) => c.props.fill === colors.status.checkoutMissing.solid
    )!;
    const largeGlow = largeCircles.find(
      (c) => c.props.fill === colors.punch.ring && c.props.cy > 120
    )!;
    const largeRipples = largeCircles.filter(
      (c) => c.props.stroke === colors.punch.ring
    );

    // Right-anchored art tracks the width delta; the bottom-left glow keeps
    // its left anchor and tracks the height delta.
    expect(largeSun.props.cx - smallSun.props.cx).toBe(360 - 240);
    expect(largeCompanion.props.cx - smallCompanion.props.cx).toBe(360 - 240);
    expect(largeGlow.props.cx).toBe(smallGlow.props.cx);
    expect(largeGlow.props.cy - smallGlow.props.cy).toBe(120 - 160);
    expect(largeRipples).toHaveLength(smallRipples.length);
    for (const ripple of largeRipples) {
      const mate = smallRipples.find((r) => r.props.r === ripple.props.r);
      expect(mate).toBeDefined();
      expect(ripple.props.cx - mate!.props.cx).toBe(360 - 240);
    }
  });

  it("the radiating halftone decays away from the sun and drops dots below the floor", () => {
    const root = scene(300, 200);
    const dots = shapes(root, "circle").filter(
      (c) =>
        c.props.fill === colors.punch.ring &&
        typeof c.props.r === "number" &&
        c.props.r <= 10
    );
    expect(dots.length).toBeGreaterThan(0);
    // Reading down the rightmost column moves farther from the sun on every
    // step, so each dot is smaller than the one above it.
    const rightmostX = Math.max(...dots.map((d) => d.props.cx as number));
    const column = dots
      .filter((d) => d.props.cx === rightmostX)
      .sort((a, b) => a.props.cy - b.props.cy);
    expect(column.length).toBeGreaterThan(2);
    for (let i = 1; i < column.length; i++) {
      expect(column[i].props.r).toBeLessThan(column[i - 1].props.r);
    }
    // Quiet caps: every rendered dot stays within the visibility floor and
    // the per-dot ink ceiling.
    for (const dot of dots) {
      expect(dot.props.r).toBeGreaterThanOrEqual(0.4);
      expect(dot.props.r).toBeLessThanOrEqual(2.2);
      expect(dot.props.opacity).toBeGreaterThanOrEqual(0.08);
      expect(dot.props.opacity).toBeLessThanOrEqual(0.3);
    }
    // Far columns fall below the floor before reaching the left edge.
    expect(Math.min(...dots.map((d) => d.props.cx as number))).toBeGreaterThan(
      0
    );
  });
});

describe("WorkedChipBackdrop — the rising sun", () => {
  it("defaults to the celebration green ink with a corner-anchored crown and three rays", () => {
    const root = mount(<WorkedChipBackdrop />);
    layout(root, 140, 56);
    const svg = shapes(root, "svg")[0];
    expect(svg.props.width).toBe(140);
    expect(svg.props.height).toBe(56);
    const circle = shapes(root, "circle")[0];
    expect(circle.props.fill).toBe(colors.status.done.solid);
    // The disc rises into the bottom-right corner.
    expect(circle.props.cx).toBeGreaterThanOrEqual(140);
    expect(circle.props.cy).toBeGreaterThanOrEqual(56);
    expect(circle.props.opacity).toBeGreaterThan(0);
    expect(circle.props.opacity).toBeLessThanOrEqual(0.07);
    const rays = shapes(root, "line");
    expect(rays).toHaveLength(3);
    for (const ray of rays) {
      expect(ray.props.stroke).toBe(colors.status.done.solid);
      expect(ray.props.strokeLinecap).toBe("round");
      expect(ray.props.opacity).toBeGreaterThan(0);
      expect(ray.props.opacity).toBeLessThanOrEqual(0.2);
    }
  });

  it("a short-day ink overrides every stroke and fill (never reads as done)", () => {
    const root = mount(<WorkedChipBackdrop ink={colors.status.scheduled.fg} />);
    layout(root, 140, 56);
    expect(shapes(root, "circle")[0].props.fill).toBe(
      colors.status.scheduled.fg
    );
    for (const ray of shapes(root, "line")) {
      expect(ray.props.stroke).toBe(colors.status.scheduled.fg);
    }
  });
});

describe("LostPinBackdrop — the blocker's dropped pin and missing signal", () => {
  function lostPinScene(width: number, height: number) {
    const root = mount(<LostPinBackdrop />);
    layout(root, width, height);
    const svg = shapes(root, "svg")[0];
    expect(svg.props.width).toBe(width);
    expect(svg.props.height).toBe(height);
    const paths = shapes(root, "path");
    expect(paths).toHaveLength(2);
    const pin = paths.find((p) => p.props.fillRule === "evenodd")!;
    const arc = paths.find((p) => p.props.fill === "none")!;
    expect(pin).toBeDefined();
    expect(arc).toBeDefined();
    return { pin, arc };
  }

  it("uses the cancelled ink, evenodd pin path and a corner-anchored locating arc", () => {
    const { pin, arc } = lostPinScene(240, 140);
    expect(pin.props.fill).toBe(colors.status.cancelled.solid);
    expect(pin.props.opacity).toBeGreaterThan(0);
    expect(pin.props.opacity).toBeLessThanOrEqual(0.1);
    expect(arc.props.stroke).toBe(colors.status.cancelled.solid);
    expect(arc.props.opacity).toBeGreaterThan(0);
    expect(arc.props.opacity).toBeLessThanOrEqual(0.15);
    expect(arc.props.d).toMatch(
      /^M\s+[-\d.]+\s+[-\d.]+\s+A\s+[\d.]+\s+[\d.]+\s+0\s+0\s+1\s+[-\d.]+\s+[-\d.]+$/
    );
  });

  it("re-anchors the pin and arc to the measured width", () => {
    const narrow = lostPinScene(240, 140);
    const wide = lostPinScene(360, 140);
    const translateX = (transform: string) =>
      Number(/translate\(([-\d.]+)/.exec(transform)![1]);
    const arcStartX = (d: string) => Number(/^M\s+([-\d.]+)/.exec(d)![1]);
    const arcEndX = (d: string) =>
      Number(/A\s+[\d.]+\s+[\d.]+\s+0\s+0\s+1\s+([-\d.]+)/.exec(d)![1]);

    expect(translateX(wide.pin.props.transform)).toBeGreaterThan(
      translateX(narrow.pin.props.transform)
    );
    expect(
      translateX(wide.pin.props.transform) -
        translateX(narrow.pin.props.transform)
    ).toBe(360 - 240);
    expect(arcStartX(wide.arc.props.d) - arcStartX(narrow.arc.props.d)).toBe(
      360 - 240
    );
    // The arc starts near the right side and sweeps toward the measured
    // right corner.
    expect(arcStartX(narrow.arc.props.d)).toBeGreaterThan(0);
    expect(arcEndX(narrow.arc.props.d)).toBeGreaterThan(
      arcStartX(narrow.arc.props.d)
    );
  });
});

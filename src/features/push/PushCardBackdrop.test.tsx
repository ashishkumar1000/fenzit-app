/**
 * PushCardBackdrop — the decorative sound-wave drawing on the push cards.
 * Requirements pinned here: it is invisible to assistive tech and takes no
 * touches, renders nothing until it has a measured size (zero width OR zero
 * height), then draws:
 *   - `start` edge: 4 rings centred on the left edge (cx 0),
 *   - `end` (default) edge: 6 rings centred on the right edge (cx width),
 *   - `center`: a 12dp pitch dot grid across the middle third of the card.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";

jest.mock("react-native-svg", () => {
  const record = (kind: "Svg" | "Circle", props: Record<string, unknown>) => {
    const g = globalThis as { __pushBackdropDraws?: unknown[] };
    (g.__pushBackdropDraws ??= []).push({ kind, props });
    return null;
  };
  const ReactLib = require("react");
  const Svg = (props: Record<string, unknown>) => {
    record("Svg", props);
    return ReactLib.createElement(ReactLib.Fragment, null, props.children);
  };
  const Circle = (props: Record<string, unknown>) => record("Circle", props);
  return new Proxy(
    { __esModule: true, default: Svg, Circle },
    {
      get: (target, prop) =>
        prop in target ? target[prop as keyof typeof target] : () => null,
    }
  );
});

import { View } from "react-native";
import PushCardBackdrop, {
  type PushCardBackdropSide,
} from "./PushCardBackdrop";

type Draw = { kind: "Svg" | "Circle"; props: Record<string, unknown> };
const draws = () =>
  ((globalThis as { __pushBackdropDraws?: Draw[] }).__pushBackdropDraws ??
    []) as Draw[];

function layout(width: number, height: number) {
  return { nativeEvent: { layout: { width, height, x: 0, y: 0 } } };
}

function render(side?: PushCardBackdropSide) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(
      React.createElement(PushCardBackdrop, side ? { side } : {})
    );
  });
  return renderer;
}

function applyLayout(
  renderer: ReactTestRenderer.ReactTestRenderer,
  width: number,
  height: number
) {
  act(() => {
    renderer.root
      .findAllByType(View)
      .find((v) => typeof v.props.onLayout === "function")!
      .props.onLayout(layout(width, height));
  });
}

function unmount(renderer: ReactTestRenderer.ReactTestRenderer) {
  act(() => renderer.unmount());
}

const circles = () => draws().filter((d) => d.kind === "Circle");
const svgs = () => draws().filter((d) => d.kind === "Svg");

beforeEach(() => {
  (globalThis as { __pushBackdropDraws?: Draw[] }).__pushBackdropDraws = [];
});

describe("PushCardBackdrop", () => {
  it("is decorative: ignores touches and is hidden from screen readers", () => {
    const renderer = render();
    const wrapper = renderer.root.findAllByType(View)[0];
    expect(wrapper.props.pointerEvents).toBe("none");
    expect(wrapper.props.accessibilityElementsHidden).toBe(true);
    expect(wrapper.props.importantForAccessibility).toBe("no-hide-descendants");
    unmount(renderer);
  });

  it("draws nothing before layout or while either dimension is zero", () => {
    const renderer = render();
    expect(draws()).toHaveLength(0);

    applyLayout(renderer, 200, 0);
    expect(draws()).toHaveLength(0);

    applyLayout(renderer, 0, 80);
    expect(draws()).toHaveLength(0);
    unmount(renderer);
  });

  it("defaults to the end edge: concentric rings centred on the right edge, fading outward", () => {
    const renderer = render();
    applyLayout(renderer, 240, 100);

    expect(svgs()).toHaveLength(1);
    expect(svgs()[0].props).toMatchObject({ width: 240, height: 100 });
    const rings = circles();
    expect(rings).toHaveLength(6);
    for (const ring of rings) {
      expect(ring.props.cx).toBe(240);
      expect(ring.props.cy).toBe(50);
      expect(ring.props.fill).toBe("none");
      expect(ring.props.strokeWidth).toBeGreaterThan(0);
    }
    // Radii grow outward while opacity decays monotonically (quiet waves).
    const radii = rings.map((r) => r.props.r as number);
    const opacities = rings.map((r) => r.props.strokeOpacity as number);
    for (let i = 0; i < rings.length; i++) {
      expect(radii[i]).toBeGreaterThan(0);
      expect(opacities[i]).toBeGreaterThan(0);
      expect(opacities[i]).toBeLessThanOrEqual(1);
      if (i > 0) {
        expect(radii[i]).toBeGreaterThan(radii[i - 1]);
        expect(opacities[i]).toBeLessThan(opacities[i - 1]);
      }
    }
    unmount(renderer);
  });

  it("start edge draws rings rounded on the left edge, no more than the end edge", () => {
    const renderer = render("start");
    applyLayout(renderer, 200, 80);
    const rings = circles();
    expect(rings).toHaveLength(4);
    for (const ring of rings) {
      expect(ring.props.cx).toBe(0);
      expect(ring.props.cy).toBe(40);
    }
    const radii = rings.map((r) => r.props.r as number);
    for (let i = 0; i < rings.length; i++) {
      expect(radii[i]).toBeGreaterThan(0);
      if (i > 0) expect(radii[i]).toBeGreaterThan(radii[i - 1]);
    }
    unmount(renderer);
  });

  it("center draws a quiet uniform dot grid across the middle third only", () => {
    const renderer = render("center");
    applyLayout(renderer, 240, 36);

    const dots = circles();
    expect(dots.length).toBeGreaterThan(0);
    const left = 240 * 0.35;
    const right = 240 * 0.65;
    const xs = [...new Set(dots.map((d) => d.props.cx as number))].sort(
      (a, b) => a - b
    );
    const ys = [...new Set(dots.map((d) => d.props.cy as number))].sort(
      (a, b) => a - b
    );
    expect(xs.length).toBeGreaterThan(1);
    expect(ys.length).toBeGreaterThan(1);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(left);
    expect(Math.max(...xs)).toBeLessThanOrEqual(right);
    expect(Math.min(...ys)).toBeGreaterThan(0);
    expect(Math.max(...ys)).toBeLessThan(36);

    // Uniform grid: every column has the same number of rows, every dot the
    // same small radius and quiet opacity.
    expect(
      new Set(xs.map((x) => dots.filter((d) => d.props.cx === x).length)).size
    ).toBe(1);
    const radii = new Set(dots.map((d) => d.props.r as number));
    const fills = new Set(dots.map((d) => d.props.fillOpacity as number));
    expect(radii.size).toBe(1);
    expect(fills.size).toBe(1);
    const radius = [...radii][0];
    const fillOpacity = [...fills][0];
    expect(radius).toBeGreaterThan(0);
    expect(radius).toBeLessThan(36 / 2);
    expect(fillOpacity).toBeGreaterThan(0);
    expect(fillOpacity).toBeLessThan(1);
    unmount(renderer);
  });

  it("a zero-width dot grid still renders no stray dots", () => {
    const renderer = render("center");
    applyLayout(renderer, 0, 36);
    expect(draws()).toHaveLength(0);
    unmount(renderer);
  });
});

/**
 * WeeklyOffCardBackdrop — the decorative two-week dot grid:
 *  - hidden from assistive tech, non-interactive;
 *  - nothing drawn until laid out with a positive size;
 *  - 2 rows x 7 days: weekdays as circles with a left-to-right fade, the
 *    Saturday/Sunday columns as squares (top row stronger than bottom).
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
    Rect: shape("rect"),
  };
});

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import WeeklyOffCardBackdrop from "./WeeklyOffCardBackdrop";

type R = ReactTestRenderer.ReactTestInstance;

function mount() {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = create(<WeeklyOffCardBackdrop />);
  });
  return {
    get root() {
      return r.root;
    },
    unmount: () => act(() => r.unmount()),
  };
}

function shapes(root: R, id: string) {
  // react-test-renderer mirrors each mocked component + its host View —
  // count only the host nodes so each shape is counted once.
  return root
    .findAllByProps({ testID: id })
    .filter((n) => typeof n.type === "string");
}

function layout(root: R, width: number, height: number) {
  const host = root.find((n) => typeof n.props?.onLayout === "function");
  act(() => {
    host.props.onLayout({ nativeEvent: { layout: { width, height } } });
  });
}

describe("WeeklyOffCardBackdrop", () => {
  it("is decorative: no touches and hidden from accessibility", () => {
    const r = mount();
    const host = r.root.find((n) => typeof n.props?.onLayout === "function");
    expect(host.props.pointerEvents).toBe("none");
    expect(host.props.accessibilityElementsHidden).toBe(true);
    expect(host.props.importantForAccessibility).toBe("no-hide-descendants");
    r.unmount();
  });

  it("draws nothing before layout or with a zero dimension", () => {
    const r = mount();
    expect(shapes(r.root, "svg")).toHaveLength(0);
    layout(r.root, 0, 40);
    expect(shapes(r.root, "svg")).toHaveLength(0);
    layout(r.root, 100, 0);
    expect(shapes(r.root, "svg")).toHaveLength(0);
    r.unmount();
  });

  it("draws 10 weekday dots and 4 weekend squares at the measured size", () => {
    const r = mount();
    layout(r.root, 120, 48);

    const svg = shapes(r.root, "svg")[0];
    expect(svg.props.width).toBe(120);
    expect(svg.props.height).toBe(48);
    // 2 rows x 5 weekdays.
    expect(shapes(r.root, "circle")).toHaveLength(10);
    // 2 rows x (Sat + Sun).
    expect(shapes(r.root, "rect")).toHaveLength(4);
    r.unmount();
  });

  it("weekend squares differ by row opacity (top row stronger)", () => {
    const r = mount();
    layout(r.root, 120, 48);
    const opacities = shapes(r.root, "rect").map((n) => n.props.fillOpacity);
    expect(opacities.filter((o) => o === 0.2)).toHaveLength(2);
    expect(opacities.filter((o) => o === 0.16)).toHaveLength(2);
    r.unmount();
  });

  it("fades weekday dots in from left to right", () => {
    const r = mount();
    layout(r.root, 120, 48);
    // Row-major: first row's 5 circles left→right.
    const fades = shapes(r.root, "circle")
      .slice(0, 5)
      .map((n) => n.props.fillOpacity as number);
    expect(fades[0]).toBeCloseTo(0.07);
    expect(fades[4]).toBeGreaterThan(fades[0]);
    expect(fades).toEqual([...fades].sort((a, b) => a - b));
    r.unmount();
  });
});

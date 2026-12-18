/**
 * OfficeCardBackdrop + AddressMapBackdrop — decorative card backdrops:
 *  - hidden from assistive tech and non-interactive;
 *  - draw nothing before layout gives a non-zero size (and recover when a
 *    dimension is zero);
 *  - draw to the measured size with the expected shape inventory, and the
 *    building windows outside a short building are fully transparent.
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
    Line: shape("line"),
  };
});

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import OfficeCardBackdrop from "./OfficeCardBackdrop";
import AddressMapBackdrop from "./AddressMapBackdrop";

type R = ReactTestRenderer.ReactTestInstance;

function mount(el: React.ReactElement) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = create(el);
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

function rootHost(root: R) {
  return root.find((n) => typeof n.props?.onLayout === "function");
}

function layout(root: R, width: number, height: number) {
  act(() => {
    rootHost(root).props.onLayout({
      nativeEvent: { layout: { width, height } },
    });
  });
}

describe("OfficeCardBackdrop", () => {
  it("is decorative: no touches and hidden from accessibility", () => {
    const r = mount(<OfficeCardBackdrop />);
    const host = rootHost(r.root);
    expect(host.props.pointerEvents).toBe("none");
    expect(host.props.accessibilityElementsHidden).toBe(true);
    expect(host.props.importantForAccessibility).toBe("no-hide-descendants");
    r.unmount();
  });

  it("draws nothing before layout and nothing for a zero dimension", () => {
    const r = mount(<OfficeCardBackdrop />);
    expect(shapes(r.root, "svg")).toHaveLength(0);

    layout(r.root, 0, 120);
    expect(shapes(r.root, "svg")).toHaveLength(0);

    layout(r.root, 160, 0);
    expect(shapes(r.root, "svg")).toHaveLength(0);
    r.unmount();
  });

  it("draws rings, blocks and windows at the measured size", () => {
    const r = mount(<OfficeCardBackdrop />);
    layout(r.root, 160, 120);

    const svg = shapes(r.root, "svg")[0];
    expect(svg.props.width).toBe(160);
    expect(svg.props.height).toBe(120);
    // 4 radar rings + 1 centre dot.
    expect(shapes(r.root, "circle")).toHaveLength(5);
    // 5 buildings + 5 * 3 windows.
    expect(shapes(r.root, "rect")).toHaveLength(20);
    r.unmount();
  });

  it("hides windows that fall below a short building (opacity 0)", () => {
    const r = mount(<OfficeCardBackdrop />);
    layout(r.root, 160, 120);
    const opacities = shapes(r.root, "rect").map((n) => n.props.fillOpacity);
    expect(opacities).toContain(0);
    expect(opacities).toContain(0.9);
    r.unmount();
  });

  it("re-lays out to a new measured size", () => {
    const r = mount(<OfficeCardBackdrop />);
    layout(r.root, 160, 120);
    layout(r.root, 220, 140);
    const svg = shapes(r.root, "svg")[0];
    expect(svg.props.width).toBe(220);
    expect(svg.props.height).toBe(140);
    r.unmount();
  });
});

describe("AddressMapBackdrop", () => {
  it("is decorative: no touches and hidden from accessibility", () => {
    const r = mount(<AddressMapBackdrop />);
    const host = rootHost(r.root);
    expect(host.props.pointerEvents).toBe("none");
    expect(host.props.accessibilityElementsHidden).toBe(true);
    expect(host.props.importantForAccessibility).toBe("no-hide-descendants");
    r.unmount();
  });

  it("draws nothing until both dimensions are measured", () => {
    const r = mount(<AddressMapBackdrop />);
    expect(shapes(r.root, "svg")).toHaveLength(0);
    layout(r.root, 100, 0);
    expect(shapes(r.root, "svg")).toHaveLength(0);
    layout(r.root, 0, 60);
    expect(shapes(r.root, "svg")).toHaveLength(0);
    r.unmount();
  });

  it("draws the street grid, two avenues, dashed centres and the park patch", () => {
    const r = mount(<AddressMapBackdrop />);
    layout(r.root, 100, 60);

    const svg = shapes(r.root, "svg")[0];
    expect(svg.props.width).toBe(100);
    expect(svg.props.height).toBe(60);
    expect(shapes(r.root, "rect")).toHaveLength(1);
    const lines = shapes(r.root, "line");
    // 4 vertical + 3 horizontal + 2 avenue + 2 dashed centre lines.
    expect(lines).toHaveLength(11);
    expect(lines.filter((l) => l.props.strokeDasharray === "4 5")).toHaveLength(
      2
    );
    expect(lines.filter((l) => l.props.strokeWidth === 5)).toHaveLength(2);
    r.unmount();
  });
});

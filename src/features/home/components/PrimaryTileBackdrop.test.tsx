/**
 * PrimaryTileBackdrop — the decorative diagonal stripe layer behind a filled
 * Quick Actions tile. Decorative only: hidden from accessibility and touches,
 * and it draws nothing until its host tile reports a real size.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import Svg, { Line } from "react-native-svg";
import PrimaryTileBackdrop from "./PrimaryTileBackdrop";

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<PrimaryTileBackdrop />);
  });
  mounted.push(renderer);
  return renderer.root;
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function layoutNode(root: ReactTestRenderer.ReactTestInstance) {
  const node = root.findAll((n) => typeof n.props.onLayout === "function")[0];
  if (!node) throw new Error("layout node not found");
  return node;
}

describe("PrimaryTileBackdrop", () => {
  it("is hidden from accessibility and pointer events", () => {
    const root = render();
    const node = layoutNode(root);
    expect(node.props.pointerEvents).toBe("none");
    expect(node.props.accessibilityElementsHidden).toBe(true);
    expect(node.props.importantForAccessibility).toBe("no-hide-descendants");
  });

  it("draws no stripes before layout and scales the stripe count to the tile size", () => {
    const root = render();
    expect(root.findAllByType(Line)).toHaveLength(0);

    act(() => {
      layoutNode(root).props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 200, height: 100 } },
      });
    });

    // ceil((200 + 100) / 22) = 14 diagonal stripes.
    expect(root.findAllByType(Line)).toHaveLength(14);
    const svg = root.findByType(Svg);
    expect(svg.props.width).toBe(200);
    expect(svg.props.height).toBe(100);
  });
});

/**
 * Onboarding artwork — every exported illustration renders at its default
 * size and honours an explicit size override.
 */
import React from "react";
import { act, create } from "react-test-renderer";
import Svg from "react-native-svg";
import {
  BellArt,
  CameraArt,
  CheckInArt,
  JourneyArt,
  LocationArt,
  NavigateArt,
  OwnerArt,
  ProofArt,
  ShieldArt,
  StaffArt,
} from "./artwork";

const ARTS = [
  ["CheckInArt", CheckInArt, 52],
  ["NavigateArt", NavigateArt, 52],
  ["ProofArt", ProofArt, 52],
  ["ShieldArt", ShieldArt, 72],
  ["LocationArt", LocationArt, 44],
  ["CameraArt", CameraArt, 44],
  ["BellArt", BellArt, 44],
  ["OwnerArt", OwnerArt, 44],
  ["StaffArt", StaffArt, 44],
] as const;

describe("onboarding artwork", () => {
  it.each(ARTS)("%s renders at its default size", (_name, Art, expected) => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<Art />);
    });
    const svg = renderer.root.findByType(Svg);
    expect(svg.props.width).toBe(expected);
    expect(svg.props.height).toBe(expected);
  });

  it.each(ARTS)("%s honours an explicit size", (_name, Art) => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<Art size={30} />);
    });
    const svg = renderer.root.findByType(Svg);
    expect(svg.props.width).toBe(30);
    expect(svg.props.height).toBe(30);
  });

  it("JourneyArt renders its full-width band at the fixed 128 height", () => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(<JourneyArt />);
    });
    const svg = renderer.root.findByType(Svg);
    expect(svg.props.width).toBe("100%");
    expect(svg.props.height).toBe(128);
    expect(svg.props.viewBox).toBe("0 0 320 128");
  });
});

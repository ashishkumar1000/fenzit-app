/**
 * RootNavigator registers the tracked-member self routes (plan 28-20).
 * Navigating to each must mount that route's screen; a deleted/renamed
 * registration would otherwise pass every other suite.
 */
const mockMounted: string[] = [];

jest.mock("./MainTabs", () => ({
  __esModule: true,
  default: function MainTabs() {
    return null;
  },
}));
jest.mock("./trackedSelfRoutes", () => {
  const out: Record<string, () => null> = {};
  const map: Record<string, string> = {
    MyAttendanceRoute: "MyAttendance",
    AttendanceIntroRoute: "AttendanceIntro",
    LeaveApplyRoute: "LeaveApply",
    MyMonthRoute: "AttendanceMyMonth",
    MyPayslipsRoute: "MyPayslips",
    MyPayslipDetailRoute: "MyPayslipDetail",
  };
  for (const [exp, route] of Object.entries(map)) {
    out[exp] = function Route() {
      mockMounted.push(route);
      return null;
    };
  }
  return out;
});

import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import {
  createNavigationContainerRef,
  NavigationContainer,
} from "@react-navigation/native";
import RootNavigator from "./RootNavigator";
import type { RootStackParamList } from "./types";

const CASES: [keyof RootStackParamList, object | undefined][] = [
  ["MyAttendance", undefined],
  ["AttendanceIntro", undefined],
  ["LeaveApply", { today: "2026-10-05" }],
  ["AttendanceMyMonth", {}],
  ["MyPayslips", undefined],
  ["MyPayslipDetail", { month: "2026-09" }],
];

describe("RootNavigator tracked self routes", () => {
  it.each(CASES)("navigate(%s) mounts its screen", (name, params) => {
    mockMounted.length = 0;
    const ref = createNavigationContainerRef<RootStackParamList>();
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = create(
        <NavigationContainer ref={ref}>
          <RootNavigator />
        </NavigationContainer>
      );
    });
    expect(mockMounted).toEqual([]);
    act(() => {
      (ref.navigate as (n: string, p?: object) => void)(name, params);
    });
    expect(mockMounted).toContain(name);
    act(() => {
      r.unmount();
    });
  });
});

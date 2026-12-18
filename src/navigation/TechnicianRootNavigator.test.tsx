/**
 * TechnicianRootNavigator — the employee stack's registered routes and module
 * gates. Existing module-gates.test only reads the source; this renders the
 * real native stack so a route that is renamed, dropped or left unguarded fails
 * at runtime. Screens are stubs (their own suites pin them); ModuleGate is a
 * recorder that renders its child, so each navigate proves BOTH the screen
 * mounted and the gate named the right module.
 */
const mockMounted: string[] = [];
const mockGates: string[] = [];

jest.mock("./TechnicianTabs", () => ({
  __esModule: true,
  default: function TechnicianTabs() {
    return null;
  },
}));

jest.mock("../features/appModules", () => {
  const React = require("react");
  return {
    ModuleGate: (props: { module: string; children?: unknown }) => {
      mockGates.push(props.module);
      return React.createElement(React.Fragment, null, props.children);
    },
  };
});

jest.mock("../features/technicianApp/TechJobDetailScreen", () => ({
  __esModule: true,
  default: function TechJobDetailScreen() {
    mockMounted.push("TechJobDetail");
    return null;
  },
}));
jest.mock("../features/technicianApp/MyJobsScreen", () => ({
  __esModule: true,
  default: function MyJobsScreen() {
    mockMounted.push("MyJobsScreen");
    return null;
  },
}));
jest.mock("../features/technicianApp/TechNewJobScreen", () => ({
  __esModule: true,
  default: function TechNewJobScreen() {
    mockMounted.push("TechNewJobScreen");
    return null;
  },
}));
jest.mock("../features/technicianApp/SignatureScreen", () => ({
  __esModule: true,
  default: function SignatureScreen() {
    mockMounted.push("SignatureScreen");
    return null;
  },
}));
jest.mock("../features/technicianApp/LocationCaptureScreen", () => ({
  __esModule: true,
  LocationCaptureScreen: function LocationCaptureScreen() {
    mockMounted.push("LocationCaptureScreen");
    return null;
  },
}));
jest.mock("../features/notifications", () => ({
  __esModule: true,
  NotificationsScreen: function NotificationsScreen() {
    mockMounted.push("NotificationsScreen");
    return null;
  },
}));
jest.mock("../features/attendance/me", () => ({
  __esModule: true,
  AttendanceIntroScreen: function AttendanceIntroScreen() {
    mockMounted.push("AttendanceIntroScreen");
    return null;
  },
  AttendanceMyMonthScreen: function AttendanceMyMonthScreen() {
    mockMounted.push("AttendanceMyMonthScreen");
    return null;
  },
}));
jest.mock("../features/attendance/enrolments/DatePickerScreen", () => ({
  __esModule: true,
  default: function DatePickerScreen() {
    mockMounted.push("DatePickerScreen");
    return null;
  },
}));
jest.mock("../features/attendance/leave/LeaveApplyScreen", () => ({
  __esModule: true,
  default: function LeaveApplyScreen() {
    mockMounted.push("LeaveApplyScreen");
    return null;
  },
}));
jest.mock("../features/attendance/leave/ApplyOnBehalfScreen", () => ({
  __esModule: true,
  default: function ApplyOnBehalfScreen() {
    mockMounted.push("ApplyOnBehalfScreen");
    return null;
  },
}));
jest.mock("../features/team/YourTeamScreen", () => ({
  __esModule: true,
  default: function YourTeamScreen() {
    mockMounted.push("YourTeamScreen");
    return null;
  },
}));
jest.mock("../features/payslips", () => ({
  __esModule: true,
  default: function PayslipsScreen() {
    mockMounted.push("PayslipsScreen");
    return null;
  },
  PayslipDetailScreen: function PayslipDetailScreen() {
    mockMounted.push("PayslipDetailScreen");
    return null;
  },
}));
jest.mock("../features/newJob/SelectSkillsScreen", () => ({
  __esModule: true,
  default: function SelectSkillsScreen() {
    mockMounted.push("SelectSkillsScreen");
    return null;
  },
}));
jest.mock("../features/newJob/SelectCustomersScreen", () => ({
  __esModule: true,
  default: function SelectCustomersScreen() {
    mockMounted.push("SelectCustomersScreen");
    return null;
  },
}));
jest.mock("../features/customers", () => ({
  __esModule: true,
  AddCustomerScreen: function AddCustomerScreen() {
    mockMounted.push("AddCustomerScreen");
    return null;
  },
}));
jest.mock("../features/attendance/offices", () => ({
  __esModule: true,
  MapPinPickerScreen: function MapPinPickerScreen() {
    mockMounted.push("MapPinPickerScreen");
    return null;
  },
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  NavigationContainer,
  createNavigationContainerRef,
} from "@react-navigation/native";
import TechnicianRootNavigator from "./TechnicianRootNavigator";
import type { TechnicianRootStackParamList } from "./types";

type RouteCase = [
  keyof TechnicianRootStackParamList,
  string,
  Record<string, unknown> | undefined,
  string | null,
];

const CASES: RouteCase[] = [
  ["TechJobDetail", "TechJobDetail", { jobId: "j1" }, null],
  ["TechMyJobs", "MyJobsScreen", undefined, null],
  ["TechNewJob", "TechNewJobScreen", undefined, "create_jobs"],
  ["SelectSkills", "SelectSkillsScreen", undefined, "create_jobs"],
  ["SelectCustomers", "SelectCustomersScreen", undefined, "create_jobs"],
  ["AddCustomer", "AddCustomerScreen", undefined, "create_jobs"],
  ["MapPinPicker", "MapPinPickerScreen", undefined, null],
  [
    "Signature",
    "SignatureScreen",
    { jobId: "j1", stepKey: "s1", steps: [] },
    null,
  ],
  [
    "LocationCapture",
    "LocationCaptureScreen",
    { jobId: "j1", stepKey: "s1" },
    null,
  ],
  ["Notifications", "NotificationsScreen", undefined, null],
  ["AttendanceIntro", "AttendanceIntroScreen", undefined, null],
  ["LeaveApply", "LeaveApplyScreen", { today: "2026-10-05" }, "apply_leave"],
  ["AttendanceMyMonth", "AttendanceMyMonthScreen", {}, "my_month"],
  ["DatePicker", "DatePickerScreen", { today: "2026-10-05" }, null],
  ["MyPayslips", "PayslipsScreen", undefined, "payslips"],
  ["MyPayslipDetail", "PayslipDetailScreen", { month: "2026-09" }, "payslips"],
  ["YourTeam", "YourTeamScreen", undefined, null],
  ["ApplyOnBehalf", "ApplyOnBehalfScreen", undefined, null],
];

describe("TechnicianRootNavigator — registered routes and module gates", () => {
  it.each(CASES)(
    "navigate(%s) mounts %s%s",
    (routeName, expectedScreen, params, expectedGate) => {
      mockMounted.length = 0;
      mockGates.length = 0;
      const ref = createNavigationContainerRef<TechnicianRootStackParamList>();
      let renderer!: ReactTestRenderer;

      act(() => {
        renderer = create(
          <NavigationContainer ref={ref}>
            <TechnicianRootNavigator />
          </NavigationContainer>
        );
      });
      expect(ref.isReady()).toBe(true);

      act(() => {
        (ref.navigate as (name: string, p?: object) => void)(routeName, params);
      });

      expect(mockMounted).toContain(expectedScreen);
      if (expectedGate) {
        expect(mockGates).toContain(expectedGate);
      } else {
        expect(mockGates).toEqual([]);
      }

      act(() => renderer.unmount());
    }
  );

  it("the initial route is TechnicianTabs (no employee screen flashes before navigation)", () => {
    mockMounted.length = 0;
    mockGates.length = 0;
    let renderer!: ReactTestRenderer;

    act(() => {
      renderer = create(
        <NavigationContainer>
          <TechnicianRootNavigator />
        </NavigationContainer>
      );
    });

    expect(mockMounted).toEqual([]);
    expect(mockGates).toEqual([]);
    act(() => renderer.unmount());
  });
});

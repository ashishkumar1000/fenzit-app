/**
 * TechnicianTabs' shared TabBar wiring: the bottom-tab navigator is handed a
 * `tabBar` render prop that forwards every prop to the app's TabBar, and the
 * component boots both role-tree lifecycles (attendance access + app modules).
 * The root technician-tabs suite covers the tab set; this pins the
 * composition seams it stubs away.
 */
const mockSeen = {
  tabBarProps: null as Record<string, unknown> | null,
  attendanceLifecycle: 0,
  modulesLifecycle: 0,
};

jest.mock("@react-navigation/native", () => ({
  useRoute: () => ({ params: undefined }),
}));

jest.mock("@react-navigation/bottom-tabs", () => ({
  createBottomTabNavigator: () => ({
    Navigator: (props: {
      children?: unknown;
      tabBar?: (p: object) => unknown;
    }) => {
      (global as Record<string, unknown>).__tabNavigatorProps = props;
      const React = require("react");
      return React.createElement(React.Fragment, null, props.children);
    },
    Screen: () => null,
  }),
}));

jest.mock("../features/technicianApp", () => ({
  TodayScreen: () => null,
  TechJobsScreen: () => null,
  ProfileScreen: () => null,
}));

jest.mock("../features/attendance/me", () => ({
  AttendanceTabScreen: () => null,
  useAttendanceAccess: () => ({ status: "ready", access: null }),
  useAttendanceAccessLifecycle: () => {
    mockSeen.attendanceLifecycle += 1;
  },
}));

jest.mock("../features/appModules", () => ({
  useAppModulesLifecycle: () => {
    mockSeen.modulesLifecycle += 1;
  },
}));

jest.mock("./TabBar", () => ({
  TabBar: (props: Record<string, unknown>) => {
    mockSeen.tabBarProps = props;
    return null;
  },
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import TechnicianTabs from "./TechnicianTabs";

beforeEach(() => {
  mockSeen.tabBarProps = null;
  mockSeen.attendanceLifecycle = 0;
  mockSeen.modulesLifecycle = 0;
  delete (global as Record<string, unknown>).__tabNavigatorProps;
});

describe("TechnicianTabs composition", () => {
  it("forwards navigator props through its tabBar render prop to the shared TabBar", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<TechnicianTabs />);
    });

    const navigatorProps = (global as Record<string, unknown>)
      .__tabNavigatorProps as {
      tabBar?: (props: object) => React.ReactElement;
    };
    expect(typeof navigatorProps.tabBar).toBe("function");

    const tabProps = {
      state: { index: 0 },
      navigation: { navigate: jest.fn() },
    };
    const element = navigatorProps.tabBar!(tabProps);
    let tabRenderer!: ReactTestRenderer;
    act(() => {
      tabRenderer = create(element);
    });

    expect(mockSeen.tabBarProps).toMatchObject(tabProps);
    act(() => {
      tabRenderer.unmount();
      renderer.unmount();
    });
  });

  it("boots the attendance-access and app-modules lifecycles on mount", () => {
    let renderer!: ReactTestRenderer;
    act(() => {
      renderer = create(<TechnicianTabs />);
    });

    expect(mockSeen.attendanceLifecycle).toBe(1);
    expect(mockSeen.modulesLifecycle).toBe(1);
    act(() => renderer.unmount());
  });
});

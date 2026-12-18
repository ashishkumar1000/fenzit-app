/**
 * trackedSelfRoutes — the tracked admin/viewer self-service routes pushed on
 * the owner stack (plan 28-20). Each must render its real employee screen
 * (never a bare placeholder), forward the navigation props, and wrap the
 * employee-app components in the same ModuleGate as the employee stack so a
 * per-person "hide this" holds on the owner side too.
 */
const mockSeen = {
  screen: null as string | null,
  props: null as Record<string, unknown> | null,
  gateModule: null as string | null,
  gateChildren: 0,
};

jest.mock("../features/appModules", () => {
  const React = require("react");
  return {
    ModuleGate: (props: { module: string; children?: unknown }) => {
      mockSeen.gateModule = props.module;
      mockSeen.gateChildren += 1;
      return React.createElement(React.Fragment, null, props.children);
    },
  };
});

jest.mock("../features/attendance/me", () => {
  const make = (name: string) => (props: Record<string, unknown>) => {
    mockSeen.screen = name;
    mockSeen.props = props;
    return null;
  };
  return {
    __esModule: true,
    AttendanceTabScreen: make("AttendanceTabScreen"),
    AttendanceIntroScreen: make("AttendanceIntroScreen"),
    AttendanceMyMonthScreen: make("AttendanceMyMonthScreen"),
  };
});

jest.mock("../features/attendance/leave/LeaveApplyScreen", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockSeen.screen = "LeaveApplyScreen";
    mockSeen.props = props;
    return null;
  },
}));

jest.mock("../features/payslips", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockSeen.screen = "PayslipsScreen";
    mockSeen.props = props;
    return null;
  },
  PayslipDetailScreen: (props: Record<string, unknown>) => {
    mockSeen.screen = "PayslipDetailScreen";
    mockSeen.props = props;
    return null;
  },
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  AttendanceIntroRoute,
  LeaveApplyRoute,
  MyAttendanceRoute,
  MyMonthRoute,
  MyPayslipDetailRoute,
  MyPayslipsRoute,
} from "./trackedSelfRoutes";

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

beforeEach(() => {
  mockSeen.screen = null;
  mockSeen.props = null;
  mockSeen.gateModule = null;
  mockSeen.gateChildren = 0;
});

describe("trackedSelfRoutes", () => {
  it("MyAttendanceRoute renders AttendanceTabScreen with stackHosted and forwards props", () => {
    const props = {
      navigation: { navigate: jest.fn() },
      route: { name: "MyAttendance" },
    };
    const renderer = render(
      <MyAttendanceRoute
        {...(props as unknown as React.ComponentProps<
          typeof MyAttendanceRoute
        >)}
      />
    );

    expect(mockSeen.screen).toBe("AttendanceTabScreen");
    expect(mockSeen.props?.stackHosted).toBe(true);
    expect(mockSeen.props?.navigation).toBe(props.navigation);
    expect(mockSeen.props?.route).toBe(props.route);
    // Not module-gated — the self attendance page is the entry point.
    expect(mockSeen.gateModule).toBeNull();
    act(() => renderer.unmount());
  });

  it("AttendanceIntroRoute renders AttendanceIntroScreen and forwards props", () => {
    const props = {
      navigation: { goBack: jest.fn() },
      route: { name: "AttendanceIntro" },
    };
    const renderer = render(
      <AttendanceIntroRoute
        {...(props as unknown as React.ComponentProps<
          typeof AttendanceIntroRoute
        >)}
      />
    );

    expect(mockSeen.screen).toBe("AttendanceIntroScreen");
    expect(mockSeen.props?.navigation).toBe(props.navigation);
    expect(mockSeen.gateModule).toBeNull();
    act(() => renderer.unmount());
  });

  it.each([
    ["LeaveApplyRoute", "LeaveApplyScreen", "apply_leave"],
    ["MyMonthRoute", "AttendanceMyMonthScreen", "my_month"],
    ["MyPayslipsRoute", "PayslipsScreen", "payslips"],
    ["MyPayslipDetailRoute", "PayslipDetailScreen", "payslips"],
  ] as const)(
    "%s wraps %s in ModuleGate(%s)",
    (routeName, expectedScreen, expectedModule) => {
      const routeProps = {
        navigation: { pop: jest.fn() },
        route: { name: routeName },
      };
      const components = {
        LeaveApplyRoute,
        MyMonthRoute,
        MyPayslipsRoute,
        MyPayslipDetailRoute,
      } as const;
      const RouteComponent = components[routeName] as React.ComponentType<
        Record<string, unknown>
      >;

      const renderer = render(<RouteComponent {...routeProps} />);

      expect(mockSeen.gateModule).toBe(expectedModule);
      expect(mockSeen.gateChildren).toBe(1);
      expect(mockSeen.screen).toBe(expectedScreen);
      expect(mockSeen.props?.navigation).toBe(routeProps.navigation);
      act(() => renderer.unmount());
    }
  );
});

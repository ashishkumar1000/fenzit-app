/**
 * RootNavigator's tracked-self lifecycle mount. The owner side only boots the
 * own-attendance access store for a tracked non-owner admin/viewer (owner
 * never fires the own-self read); the employee tree uses TechnicianTabs.
 * Existing RootNavigator tests cover route registration with no tracked
 * session, so this pins the conditional mount itself.
 */
let mockSession: {
  role: "company_admin" | "employee" | "viewer" | null;
  tenantId: string | null;
  platformAdmin: boolean;
  isOwner: boolean | null;
} | null = null;

const mockUseAttendanceAccessLifecycle = jest.fn();
const mockUseAppModulesLifecycle = jest.fn();

jest.mock("./MainTabs", () => ({
  __esModule: true,
  default: function MainTabs() {
    return null;
  },
}));
jest.mock("./trackedSelfRoutes", () => {
  const routes: Record<string, () => null> = {};
  for (const name of [
    "MyAttendanceRoute",
    "AttendanceIntroRoute",
    "LeaveApplyRoute",
    "MyMonthRoute",
    "MyPayslipsRoute",
    "MyPayslipDetailRoute",
  ]) {
    routes[name] = function TrackedRoute() {
      return null;
    };
  }
  return routes;
});
jest.mock("../features/technicians", () => ({
  TechniciansScreen: function TechniciansScreen() {
    return null;
  },
}));
jest.mock("../features/newJob", () => ({
  NewJobScreen: function NewJobScreen() {
    return null;
  },
  SelectCustomersScreen: function SelectCustomersScreen() {
    return null;
  },
  SelectSkillsScreen: function SelectSkillsScreen() {
    return null;
  },
  SelectTechniciansScreen: function SelectTechniciansScreen() {
    return null;
  },
}));
jest.mock("../features/jobDetail", () => ({
  JobDetailScreen: function JobDetailScreen() {
    return null;
  },
}));
jest.mock("../features/notifications", () => ({
  NotificationsScreen: function NotificationsScreen() {
    return null;
  },
}));
jest.mock("../features/reports", () => ({
  ReportsScreen: function ReportsScreen() {
    return null;
  },
}));
jest.mock("../features/editProfile", () => ({
  EditProfileScreen: function EditProfileScreen() {
    return null;
  },
}));
jest.mock("../features/customerDetail", () => ({
  CustomerDetailScreen: function CustomerDetailScreen() {
    return null;
  },
}));
jest.mock("../features/customers", () => ({
  AddCustomerScreen: function AddCustomerScreen() {
    return null;
  },
  CustomersScreen: function CustomersScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/offices", () => ({
  OfficesScreen: function OfficesScreen() {
    return null;
  },
  OfficeFormScreen: function OfficeFormScreen() {
    return null;
  },
  MapPinPickerScreen: function MapPinPickerScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/home", () => ({
  AttendanceHomeScreen: function AttendanceHomeScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/dashboard", () => ({
  AttendanceDashboardScreen: function AttendanceDashboardScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/monthly/AttendanceMonthlyScreen", () => ({
  __esModule: true,
  default: function AttendanceMonthlyScreen() {
    return null;
  },
}));
jest.mock(
  "../features/attendance/month-detail/AttendanceEmployeeMonthScreen",
  () => ({
    __esModule: true,
    default: function AttendanceEmployeeMonthScreen() {
      return null;
    },
  })
);
jest.mock("../features/attendance/leave/OwnerLeaveScreen", () => ({
  __esModule: true,
  default: function OwnerLeaveScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/leave/ApplyOnBehalfScreen", () => ({
  __esModule: true,
  default: function ApplyOnBehalfScreen() {
    return null;
  },
}));
jest.mock("../features/team/YourTeamScreen", () => ({
  __esModule: true,
  default: function YourTeamScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/settings", () => ({
  SettingsScreen: function SettingsScreen() {
    return null;
  },
  WeeklyOffScreen: function WeeklyOffScreen() {
    return null;
  },
  HolidaysScreen: function HolidaysScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/setup", () => ({
  SetupWizardScreen: function SetupWizardScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/enrolments/RosterScreen", () => ({
  __esModule: true,
  default: function RosterScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/enrolments/DatePickerScreen", () => ({
  __esModule: true,
  default: function DatePickerScreen() {
    return null;
  },
}));
jest.mock("../features/attendance/me", () => ({
  useAttendanceAccessLifecycle: () => mockUseAttendanceAccessLifecycle(),
}));
jest.mock("../features/appModules", () => ({
  useAppModulesLifecycle: () => mockUseAppModulesLifecycle(),
}));
jest.mock("../features/auth", () => ({
  ...jest.requireActual("../features/auth/roles"),
  useAuth: () => ({
    status: mockSession ? "done" : "pending",
    session: mockSession,
    complete: jest.fn(),
    reset: jest.fn(),
  }),
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { NavigationContainer } from "@react-navigation/native";
import RootNavigator from "./RootNavigator";

function renderRoot(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <NavigationContainer>
        <RootNavigator />
      </NavigationContainer>
    );
  });
  return renderer;
}

beforeEach(() => {
  mockSession = null;
  mockUseAttendanceAccessLifecycle.mockReset();
  mockUseAppModulesLifecycle.mockReset();
});

describe("RootNavigator tracked-self lifecycle", () => {
  it("mounts the attendance access lifecycle for a tracked non-owner admin", () => {
    mockSession = {
      role: "company_admin",
      tenantId: "t1",
      platformAdmin: false,
      isOwner: false,
    };

    const renderer = renderRoot();

    expect(mockUseAttendanceAccessLifecycle).toHaveBeenCalledTimes(1);
    expect(mockUseAppModulesLifecycle).toHaveBeenCalledTimes(1);
    act(() => renderer.unmount());
  });

  it("mounts it for a tracked non-owner viewer too", () => {
    mockSession = {
      role: "viewer",
      tenantId: "t1",
      platformAdmin: false,
      isOwner: false,
    };

    const renderer = renderRoot();

    expect(mockUseAttendanceAccessLifecycle).toHaveBeenCalledTimes(1);
    act(() => renderer.unmount());
  });

  const untracked: Array<[string, typeof mockSession]> = [
    [
      "the company owner",
      {
        role: "company_admin",
        tenantId: "t1",
        platformAdmin: false,
        isOwner: true,
      },
    ],
    [
      "a viewer owner",
      {
        role: "viewer",
        tenantId: "t1",
        platformAdmin: false,
        isOwner: true,
      },
    ],
    [
      "an employee",
      {
        role: "employee",
        tenantId: "t1",
        platformAdmin: false,
        isOwner: false,
      },
    ],
    [
      "a session whose ownership is not known yet",
      {
        role: "company_admin",
        tenantId: "t1",
        platformAdmin: false,
        isOwner: null,
      },
    ],
    ["no session", null],
  ];

  it.each(untracked)(
    "does not mount the self lifecycle for %s",
    (_label, session) => {
      mockSession = session;

      const renderer = renderRoot();

      expect(mockUseAttendanceAccessLifecycle).not.toHaveBeenCalled();
      act(() => renderer.unmount());
    }
  );
});

import { createNativeStackNavigator } from "@react-navigation/native-stack";
import MainTabs from "./MainTabs";
import { TechniciansScreen } from "../features/technicians";
import {
  NewJobScreen,
  SelectCustomersScreen,
  SelectSkillsScreen,
  SelectTechniciansScreen,
} from "../features/newJob";
import { JobDetailScreen } from "../features/jobDetail";
import { NotificationsScreen } from "../features/notifications";
import { EditProfileScreen } from "../features/editProfile";
import { ReportsScreen } from "../features/reports";
import { CustomerDetailScreen } from "../features/customerDetail";
import { AddCustomerScreen, CustomersScreen } from "../features/customers";
import {
  OfficesScreen,
  OfficeFormScreen,
  MapPinPickerScreen,
} from "../features/attendance/offices";
import { AttendanceHomeScreen } from "../features/attendance/home";
import { AttendanceDashboardScreen } from "../features/attendance/dashboard";
import AttendanceMonthlyScreen from "../features/attendance/monthly/AttendanceMonthlyScreen";
import AttendanceEmployeeMonthScreen from "../features/attendance/month-detail/AttendanceEmployeeMonthScreen";
import OwnerLeaveScreen from "../features/attendance/leave/OwnerLeaveScreen";
import ApplyOnBehalfScreen from "../features/attendance/leave/ApplyOnBehalfScreen";
import YourTeamScreen from "../features/team/YourTeamScreen";
import {
  SettingsScreen,
  WeeklyOffScreen,
  HolidaysScreen,
} from "../features/attendance/settings";
import { SetupWizardScreen } from "../features/attendance/setup";
import { useAppModulesLifecycle } from "../features/appModules";
import RosterScreen from "../features/attendance/enrolments/RosterScreen";
import DatePickerScreen from "../features/attendance/enrolments/DatePickerScreen";
import { useAuth, isTrackedMember } from "../features/auth";
import { useAttendanceAccessLifecycle } from "../features/attendance/me";
import {
  AttendanceIntroRoute,
  LeaveApplyRoute,
  MyAttendanceRoute,
  MyMonthRoute,
  MyPayslipDetailRoute,
  MyPayslipsRoute,
} from "./trackedSelfRoutes";
import type { RootStackParamList } from "./types";

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * The single source of truth for top-level navigation routes.
 * `MainTabs` holds the four bottom-tab screens (Home, Jobs, Attendance, More).
 * Full-screen routes that should cover the tab bar (e.g. Technicians)
 * go here, as siblings of MainTabs.
 */
/**
 * Boots the own-attendance access store for a tracked admin/viewer (the
 * employee tree mounts the same hook in `TechnicianTabs`). Rendered only for
 * them, so the owner never fires the own-self read.
 */
function TrackedSelfLifecycle() {
  useAttendanceAccessLifecycle();
  return null;
}

/** MainTabs, plus the tracked-only lifecycle (always mounted: the initial route). */
function MainTabsHost() {
  const { session } = useAuth();
  return (
    <>
      {isTrackedMember(session) ? <TrackedSelfLifecycle /> : null}
      <MainTabs />
    </>
  );
}

export default function RootNavigator() {
  // Viewers are employees too (SPEC-employee-app-visibility): the owner shell
  // hides the Your-team row the same way the technician tree does, and this is
  // its foreground refresh. Owners resolve all-on, so the hook is harmless.
  useAppModulesLifecycle();
  return (
    <Stack.Navigator initialRouteName="MainTabs">
      <Stack.Screen
        name="MainTabs"
        component={MainTabsHost}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Technicians"
        component={TechniciansScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="NewJob"
        component={NewJobScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SelectSkills"
        component={SelectSkillsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SelectCustomers"
        component={SelectCustomersScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SelectTechnicians"
        component={SelectTechniciansScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="JobDetail"
        component={JobDetailScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Reports"
        component={ReportsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="EditProfile"
        component={EditProfileScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="CustomerDetail"
        component={CustomerDetailScreen}
        options={{ headerShown: false }}
      />
      {/* 2026-10 — the customer list stacked here (Attendance took the
          footer slot; the Account tab's row pushes it). The route name is
          AddCustomer's post-save return target (`AddCustomerReturnRouteName`). */}
      <Stack.Screen
        name="Customers"
        component={CustomersScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AddCustomer"
        component={AddCustomerScreen}
        options={{ headerShown: false }}
      />
      {/* Story 15-4 — attendance offices (owner-only, FR-5). */}
      <Stack.Screen
        name="AttendanceOffices"
        component={OfficesScreen}
        options={{ headerShown: false }}
      />
      {/* Story 15-6 — attendance home shim + settings surface. */}
      <Stack.Screen
        name="AttendanceHome"
        component={AttendanceHomeScreen}
        options={{ headerShown: false }}
      />
      {/* Story 19-4 — the FR-24 owner dashboard (Today snapshot). */}
      <Stack.Screen
        name="AttendanceDashboard"
        component={AttendanceDashboardScreen}
        options={{ headerShown: false }}
      />
      {/* Story 19-5 — the FR-25 owner monthly view + the employee
          drill-down (the MonthCalendar's first production host). */}
      <Stack.Screen
        name="AttendanceMonthly"
        component={AttendanceMonthlyScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceEmployeeMonth"
        component={AttendanceEmployeeMonthScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceSettings"
        component={SettingsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceEnrolments"
        component={RosterScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="DatePicker"
        component={DatePickerScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceWeeklyOff"
        component={WeeklyOffScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceHolidays"
        component={HolidaysScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="OfficeForm"
        component={OfficeFormScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MapPinPicker"
        component={MapPinPickerScreen}
        options={{ headerShown: false }}
      />
      {/* Story 15-8 — the first-run attendance setup wizard (owner-only;
          AttendanceHome's focus gate replaces into it until completion). */}
      <Stack.Screen
        name="AttendanceSetupWizard"
        component={SetupWizardScreen}
        options={{ headerShown: false }}
      />
      {/* Story 17-6 — the owner's Leave surface (pending queue + history). */}
      <Stack.Screen
        name="OwnerLeave"
        component={OwnerLeaveScreen}
        options={{ headerShown: false }}
      />
      {/* Story 17-6 — apply on behalf (FR-16, born approved). */}
      <Stack.Screen
        name="ApplyOnBehalf"
        component={ApplyOnBehalfScreen}
        options={{ headerShown: false }}
      />
      {/* Epic 24 (24-5) — the viewer manager's team surface. The employee
          manager reaches the same screen through the technician stack. */}
      <Stack.Screen
        name="YourTeam"
        component={YourTeamScreen}
        options={{ headerShown: false }}
      />
      {/* Plan 28-20 — a tracked admin's/viewer's own screens (Account tab
        rows). Registered for everyone; only the rows are gated, and the BE
        refuses the owner (403 ATTENDANCE_NOT_TRACKED). */}
      <Stack.Screen
        name="MyAttendance"
        component={MyAttendanceRoute}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceIntro"
        component={AttendanceIntroRoute}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="LeaveApply"
        component={LeaveApplyRoute}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AttendanceMyMonth"
        component={MyMonthRoute}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MyPayslips"
        component={MyPayslipsRoute}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MyPayslipDetail"
        component={MyPayslipDetailRoute}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}

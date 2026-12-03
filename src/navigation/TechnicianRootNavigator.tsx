/**
 * TechnicianRootNavigator — the technician side's stack, wrapping
 * `TechnicianTabs` so full-screen routes can push over the tab group
 * (mirrors the owner side's `RootNavigator` around `MainTabs`).
 *
 * `TechJobDetail` is the job's one-screen view (Story 3.2); `Signature`
 * pushes over it for the customer-signature capture (Story 3.5).
 * `Notifications` is the shared inbox (Story 14-3) — same component as the
 * owner's, role-routed inside.
 */
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import TechnicianTabs from "./TechnicianTabs";
import { ModuleGate } from "../features/appModules";
import TechJobDetailScreen from "../features/technicianApp/TechJobDetailScreen";
import MyJobsScreen from "../features/technicianApp/MyJobsScreen";
import TechNewJobScreen from "../features/technicianApp/TechNewJobScreen";
import SignatureScreen from "../features/technicianApp/SignatureScreen";
import { LocationCaptureScreen } from "../features/technicianApp/LocationCaptureScreen";
import { NotificationsScreen } from "../features/notifications";
import { AttendanceIntroScreen } from "../features/attendance/me";
import { AttendanceMyMonthScreen } from "../features/attendance/me";
import DatePickerScreen from "../features/attendance/enrolments/DatePickerScreen";
import LeaveApplyScreen from "../features/attendance/leave/LeaveApplyScreen";
import ApplyOnBehalfScreen from "../features/attendance/leave/ApplyOnBehalfScreen";
import YourTeamScreen from "../features/team/YourTeamScreen";
import PayslipsScreen from "../features/payslips";
import { PayslipDetailScreen } from "../features/payslips";
import SelectSkillsScreen from "../features/newJob/SelectSkillsScreen";
import SelectCustomersScreen from "../features/newJob/SelectCustomersScreen";
import { AddCustomerScreen } from "../features/customers";
import { MapPinPickerScreen } from "../features/attendance/offices";
import type { RootStackParamList, TechnicianRootStackParamList } from "./types";

const Stack = createNativeStackNavigator<TechnicianRootStackParamList>();

/**
 * The employee-app visibility guards (SPEC-employee-app-visibility). Every
 * route a hidden component owns is registered through one of these, so a
 * notification tap or a stale link meets the same generic unavailable screen
 * instead of a screen the owner turned off. Your team is deliberately absent:
 * its route stays open for approval notifications (approvals-only posture).
 */
function LeaveApplyGate(
  props: NativeStackScreenProps<TechnicianRootStackParamList, "LeaveApply">
) {
  return (
    <ModuleGate module="apply_leave">
      <LeaveApplyScreen {...props} />
    </ModuleGate>
  );
}

function MyMonthGate(
  props: NativeStackScreenProps<
    TechnicianRootStackParamList,
    "AttendanceMyMonth"
  >
) {
  return (
    <ModuleGate module="my_month">
      <AttendanceMyMonthScreen {...props} />
    </ModuleGate>
  );
}

function MyPayslipsGate(
  props: NativeStackScreenProps<TechnicianRootStackParamList, "MyPayslips">
) {
  return (
    <ModuleGate module="payslips">
      <PayslipsScreen {...props} />
    </ModuleGate>
  );
}

function MyPayslipDetailGate(
  props: NativeStackScreenProps<TechnicianRootStackParamList, "MyPayslipDetail">
) {
  return (
    <ModuleGate module="payslips">
      <PayslipDetailScreen {...props} />
    </ModuleGate>
  );
}

function NewJobGate(
  props: NativeStackScreenProps<TechnicianRootStackParamList, "TechNewJob">
) {
  return (
    <ModuleGate module="create_jobs">
      <TechNewJobScreen {...props} />
    </ModuleGate>
  );
}

function SelectSkillsGate(
  props: NativeStackScreenProps<
    RootStackParamList & TechnicianRootStackParamList,
    "SelectSkills"
  >
) {
  return (
    <ModuleGate module="create_jobs">
      <SelectSkillsScreen {...props} />
    </ModuleGate>
  );
}

function SelectCustomersGate(
  props: NativeStackScreenProps<
    RootStackParamList & TechnicianRootStackParamList,
    "SelectCustomers"
  >
) {
  return (
    <ModuleGate module="create_jobs">
      <SelectCustomersScreen {...props} />
    </ModuleGate>
  );
}

type AddCustomerGateProps = NativeStackScreenProps<
  RootStackParamList & TechnicianRootStackParamList,
  "AddCustomer"
>;

function AddCustomerGate(props: AddCustomerGateProps) {
  return (
    <ModuleGate module="create_jobs">
      <AddCustomerScreen {...props} />
    </ModuleGate>
  );
}

export default function TechnicianRootNavigator() {
  return (
    <Stack.Navigator initialRouteName="TechnicianTabs">
      <Stack.Screen
        name="TechnicianTabs"
        component={TechnicianTabs}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="TechJobDetail"
        component={TechJobDetailScreen}
        options={{ headerShown: false }}
      />
      {/* Epic 22 — the employee's "My jobs" record (the Profile tab's entry card
          opens it) — keeps the Profile page uncluttered. */}
      <Stack.Screen
        name="TechMyJobs"
        component={MyJobsScreen}
        options={{ headerShown: false }}
      />
      {/* Epic 22 — the employee's create-job form (entry: the Jobs tab's
          "Add job" button, gated on the profile's canCreateJobs flag). */}
      <Stack.Screen
        name="TechNewJob"
        component={NewJobGate}
        options={{ headerShown: false }}
      />
      {/* Epic 22 — the pickers' Browse-all browsers, dual-registered (the
          Notifications precedent); they pop back to `returnTo` ('TechNewJob'
          here). */}
      <Stack.Screen
        name="SelectSkills"
        component={SelectSkillsGate}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SelectCustomers"
        component={SelectCustomersGate}
        options={{ headerShown: false }}
      />
      {/* Epic 22 — the owner's full add-customer form, dual-registered so
          TechNewJob's "New customer" mode opens it; here it runs in draft
          mode (collect and return, never POST — employees lack
          `customer.write`). */}
      <Stack.Screen
        name="AddCustomer"
        component={AddCustomerGate}
        options={{ headerShown: false }}
      />
      {/* Epic 22 — the shared map pin picker's second registration, so the
          technician-stack AddCustomer's location box can open it. */}
      <Stack.Screen
        name="MapPinPicker"
        component={MapPinPickerScreen}
        options={{ headerShown: false }}
      />
      {/* 3.5 — pushed over the detail for the customer-signature capture. */}
      <Stack.Screen
        name="Signature"
        component={SignatureScreen}
        options={{ headerShown: false }}
      />
      {/* 7.7 — pushed over the detail for location capture. */}
      <Stack.Screen
        name="LocationCapture"
        component={LocationCaptureScreen}
        options={{ headerShown: false }}
      />
      {/* 14.3 — the shared notification inbox, behind the Today bell. */}
      <Stack.Screen
        name="Notifications"
        component={NotificationsScreen}
        options={{ headerShown: false }}
      />
      {/* 15-10 — the FR-4 intro, pushed over the tabs by the Attendance tab's gate. */}
      <Stack.Screen
        name="AttendanceIntro"
        component={AttendanceIntroScreen}
        options={{ headerShown: false }}
      />
      {/* 17-5 — the leave-apply form, pushed from the Attendance tab's Leave section. */}
      <Stack.Screen
        name="LeaveApply"
        component={LeaveApplyGate}
        options={{ headerShown: false }}
      />
      {/* 2026-10 — the technician's own "My month" full screen, pushed from
          the Attendance tab's My month banner (calendar + summary + legend). */}
      <Stack.Screen
        name="AttendanceMyMonth"
        component={MyMonthGate}
        options={{ headerShown: false }}
      />
      {/* 17-5 — the date picker's second registration (the owner stack has it
          since 15-9); the leave form's From/To rows push it on THIS stack. */}
      <Stack.Screen
        name="DatePicker"
        component={DatePickerScreen}
        options={{ headerShown: false }}
      />
      {/* 23-12 — the employee's payslip history + detail (entry: the Profile
          tab's Payslips row). Month-keyed detail; own-payslip-only is the
          API's enforcement. */}
      <Stack.Screen
        name="MyPayslips"
        component={MyPayslipsGate}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MyPayslipDetail"
        component={MyPayslipDetailGate}
        options={{ headerShown: false }}
      />
      {/* Epic 24 (24-5) — the employee manager's team surface (entry: the
          Profile tab's "Your team" row, gated on team.headcount > 0). */}
      <Stack.Screen
        name="YourTeam"
        component={YourTeamScreen}
        options={{ headerShown: false }}
      />
      {/* Epic 24 (24-5) — apply on behalf's second registration: an employee
          manager files for an active report from team.members. */}
      <Stack.Screen
        name="ApplyOnBehalf"
        component={ApplyOnBehalfScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
}

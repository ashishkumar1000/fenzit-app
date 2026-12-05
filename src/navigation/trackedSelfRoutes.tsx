/**
 * trackedSelfRoutes — the self screens a tracked admin/viewer reaches from the
 * Account tab (plan 28-20): own attendance, leave, My month, payslips.
 *
 * Each screen is the employee app's own screen behind the same `ModuleGate`
 * the employee stack uses (never a bare screen), so a per-person "hide this"
 * from the owner holds here too. None of them read `canWrite`: self service is
 * not a console right, and a 403 from the BE degrades inside each screen's own
 * error state. The screens are typed against the employee stack's route list;
 * the route names and params are identical, so the casts only bridge the
 * phantom list brand.
 */
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { ModuleGate } from "../features/appModules";
import {
  AttendanceIntroScreen,
  AttendanceMyMonthScreen,
  AttendanceTabScreen,
} from "../features/attendance/me";
import LeaveApplyScreen from "../features/attendance/leave/LeaveApplyScreen";
import PayslipsScreen, { PayslipDetailScreen } from "../features/payslips";
import type { RootStackParamList, TechnicianRootStackParamList } from "./types";

type Stack<R extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  R
>;
/** The employee screens' props for the same route name. */
type AsTech<R extends keyof TechnicianRootStackParamList> =
  NativeStackScreenProps<TechnicianRootStackParamList, R>;

export function MyAttendanceRoute(props: Stack<"MyAttendance">) {
  return (
    <AttendanceTabScreen
      {...(props as unknown as React.ComponentProps<
        typeof AttendanceTabScreen
      >)}
      stackHosted
    />
  );
}

export function AttendanceIntroRoute(props: Stack<"AttendanceIntro">) {
  return (
    <AttendanceIntroScreen
      {...(props as unknown as AsTech<"AttendanceIntro">)}
    />
  );
}

export function LeaveApplyRoute(props: Stack<"LeaveApply">) {
  return (
    <ModuleGate module="apply_leave">
      <LeaveApplyScreen {...(props as unknown as AsTech<"LeaveApply">)} />
    </ModuleGate>
  );
}

export function MyMonthRoute(props: Stack<"AttendanceMyMonth">) {
  return (
    <ModuleGate module="my_month">
      <AttendanceMyMonthScreen
        {...(props as unknown as AsTech<"AttendanceMyMonth">)}
      />
    </ModuleGate>
  );
}

export function MyPayslipsRoute(props: Stack<"MyPayslips">) {
  return (
    <ModuleGate module="payslips">
      <PayslipsScreen {...(props as unknown as AsTech<"MyPayslips">)} />
    </ModuleGate>
  );
}

export function MyPayslipDetailRoute(props: Stack<"MyPayslipDetail">) {
  return (
    <ModuleGate module="payslips">
      <PayslipDetailScreen
        {...(props as unknown as AsTech<"MyPayslipDetail">)}
      />
    </ModuleGate>
  );
}

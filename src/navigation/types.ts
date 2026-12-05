/**
 * Type definitions for the root navigator and the nested bottom tabs.
 *
 * `RootStackParamList` is the top-level stack: the tab group plus any
 * full-screen routes pushed on top of it (e.g. Technicians).
 * `MainTabParamList` describes the four bottom-tab routes. The global
 * `RootParamList` augmentation lets `useNavigation()` infer types at every
 * call site.
 */

import type { JobScope, WorkflowTemplateStep } from "../services";
import type { JobFilter } from "../features/jobs/types";
import type { PickedOfficeLocation } from "../types/office";
import type {
  NewCustomerDraft,
  PickedAddress,
} from "../features/customers/types";

/**
 * The shared map pin picker's flows (`MapPinPicker` route). The mode
 * decides the header, whether the geofence radius UI renders, and which
 * route Confirm pops back to.
 */
export type MapPinPickerMode = "office" | "customer";

export type MainTabParamList = {
  Home: undefined;
  /**
   * One-shot scope pre-selection for the Jobs tab — Home's stat tiles
   * navigate here with `scope` (e.g. the overdue strip → `overdue`). JobsScreen
   * consumes the param and clears it (`setParams({ scope: undefined })`):
   * tab params persist across navigations, so an uncleared param would
   * re-apply on every later tab-bar focus and fight a manually picked scope.
   * Epic 22 adds `'pending'` — the approval-queue segment, which is NOT a
   * `GET /jobs` scope; only the owner JobsScreen understands it.
   */
  Jobs: { scope?: JobScope | "pending" } | undefined;
  /**
   * The owner's Attendance tab page (2026-10: Attendance took the Customers
   * footer slot; CAP-1 turned the tiles into a Today | Monthly | Leave
   * segmented page). Shares its key with the technician tab of the same
   * name; the two never mount in one tree, and a root-stack caller reaches
   * either only through its tab group (see the TechnicianTabs delegation
   * note below).
   *
   * `tab` — Home's leave-review banner's Review landing (CAP-4):
   * `navigate('Attendance', { tab: 'leave' })` opens the page on that pane.
   * Tab params persist across navigations, so the page consumes and clears
   * the param on arrival (the Jobs `scope` convention) — an uncleared param
   * would re-select the pane on every later focus and fight manual segment
   * taps. Optional union so plain `navigate('Attendance')` call sites keep
   * typechecking.
   */
  Attendance: { tab?: "today" | "monthly" | "leave" } | undefined;
  More: undefined;
};

/** Bottom-tab routes for a signed-in technician — a separate, much smaller
 * surface than the owner's `MainTabParamList`: no Jobs/Customers management,
 * no More/settings, just their own day. */
export type TechnicianTabParamList = {
  Today: undefined;
  /**
   * Epic 22 — the employee Jobs tab. One-shot params mirror the owner Jobs
   * screen's pattern: the summary card's tiles deep-link a segment
   * (`scope`) and, for History, a status chip (`filter`); the screen
   * consumes and clears them so a later tab-bar focus doesn't re-apply.
   */
  History: { scope?: JobScope | "pending"; filter?: JobFilter } | undefined;
  /**
   * Story 15-10 — the technician's own attendance surfaces. The tab is
   * REGISTERED conditionally: `TechnicianTabs` mounts it only while the
   * access store resolves `attendanceAccess !== 'none'` (FR-3: no
   * attendance UI anywhere for `none`), so this route legitimately may not
   * exist at runtime — deep links must tap-guard through the access seam.
   */
  Attendance: undefined;
  Profile: undefined;
};

export type RootStackParamList = {
  MainTabs: undefined;
  /**
   * Plan 28-20 — the tracked admin's/viewer's own attendance (check-in/out,
   * leave entry, My month), pushed from the Account tab. The owner never
   * sees the row; the BE answers the owner 403 ATTENDANCE_NOT_TRACKED.
   */
  MyAttendance: undefined;
  /** Plan 28-20 — the first-entry intro, pushed by `MyAttendance`'s gate. */
  AttendanceIntro: undefined;
  /** Plan 28-20 — own leave form (same params as the employee stack). */
  LeaveApply: LeaveApplyParams;
  /** Plan 28-20 — own "My month" (same params as the employee stack). */
  AttendanceMyMonth: AttendanceMyMonthParams;
  /** Plan 28-20 — own payslip history. */
  MyPayslips: undefined;
  /** Plan 28-20 — one own payslip, month-keyed. */
  MyPayslipDetail: { month: string };
  /**
   * `autoOpenAdd` — Home's "Add employee" quick action pushes this route
   * with the Add sheet already open, mirroring the one-tap intent (a plain
   * push would land on the list and force a second tap on "Add"). Params are
   * read once on mount, so the sheet never re-opens on later visits.
   */
  Technicians: { autoOpenAdd?: boolean } | undefined;
  /**
   * `createdCustomerId` is set by `AddCustomerScreen` on a successful save
   * when opened from here (`returnRouteName: 'NewJob'`), so this screen can
   * select the new customer in its draft. `Customers` needs no equivalent
   * param — its list reads from the shared `useCustomers` store, which
   * `AddCustomerScreen` already updates directly via `upsertCustomer`.
   */
  NewJob:
    | {
        createdCustomerId?: string;
        selectedSkillId?: string | null;
        selectedCustomerId?: string | null;
        selectedTechnicianId?: string | null;
      }
    | undefined;
  /**
   * Full-screen skill browser behind New Job's "Browse all" link. Opens with
   * the currently picked skill (if any); Apply navigates back to `NewJob`
   * with `selectedSkillId` — a string to pick it, `null` after "Clear", and
   * `undefined` (param absent) when the caller should change nothing.
   */
  SelectSkills:
    | {
        selectedSkillId?: string | null;
        /**
         * Epic 22 — the route to `popTo` on Apply/Clear, defaulting to `'NewJob'`
         * (the owner flow, unchanged). The technician stack dual-registers this
         * screen (the Notifications precedent) and its TechNewJob form passes
         * `'TechNewJob'`. Must be a route already in the stack — the caller
         * pushes the browser on top of itself.
         */
        returnTo?: "NewJob" | "TechNewJob";
      }
    | undefined;
  /**
   * Full-screen customer browser behind New Job's "Browse all" link — the
   * skill picker's twin. Opens with the currently picked customer (if any);
   * Apply navigates back to `NewJob` with `selectedCustomerId` — a string to
   * pick it, `null` after "Clear", and `undefined` (param absent) when the
   * caller should change nothing. `returnTo` behaves exactly as on
   * `SelectSkills` (Epic 22's technician-stack dual registration).
   */
  SelectCustomers:
    | {
        selectedCustomerId?: string | null;
        returnTo?: "NewJob" | "TechNewJob";
      }
    | undefined;
  /**
   * Full-screen technician browser behind New Job's "Browse all" link —
   * also reused as the employee picker in the weekly-off override sheet
   * (Story 15-6). Opens with the currently assigned technician (if any)
   * plus the job's `skillId` (read-only: it marks rows whose `skillIds`
   * include it, it never filters). Apply navigates back to `returnTo`
   * (default `'NewJob'`) with `selectedTechnicianId` — a string to pick
   * it, `null` after "Clear", and `undefined` (param absent) when the
   * caller should change nothing.
   */
  SelectTechnicians:
    | {
        selectedTechnicianId?: string | null;
        skillId?: string;
        /**
         * Route to `popTo` on Apply/Clear — narrowed to the two screens that
         * actually push this picker (15-6 review iteration 1: a
         * `keyof RootStackParamList` admitted ~20 routes while the runtime
         * allowlist takes 2). Defaults to `'NewJob'` for the new-job flow; the
         * weekly-off override sheet passes `'AttendanceWeeklyOff'`. Must be a
         * route already in the stack (the caller pushes the picker on top of
         * itself).
         */
        returnTo?: "NewJob" | "AttendanceWeeklyOff";
        /**
         * Offer only ACTIVE employees (15-6 review iteration 1): the override
         * flow sets `activeOnly: true` so an invited (never-activated)
         * employee cannot be picked and then silently dropped when the
         * capture effect cannot resolve the id. The new-job flow omits it and
         * sees the full roster, exactly as today.
         */
        activeOnly?: boolean;
      }
    | undefined;
  /** Owner/technician job detail — opened with the job's uuid. */
  JobDetail: { jobId: string };
  /**
   * Notification history (bell tap) — no params. Shared screen, rendered in
   * BOTH stacks since Story 14-3: registered in `RootStackParamList`
   * (owner) and `TechnicianRootStackParamList` (technician); role
   * differences are only what a tap leads to.
   */
  Notifications: undefined;
  /**
   * Owner-only PDF reports (story 12-6): request form + live history list.
   * Opened from the Account tab's Reports row — no params.
   */
  Reports: undefined;
  /** Owner-only Edit profile page (name, photo, GST, business types) — no params. */
  EditProfile: undefined;
  /** Owner-only customer profile + job history — opened with the customer's uuid. */
  CustomerDetail: { customerId: string };
  /**
   * The tenant's customer list, stacked on the root stack (2026-10:
   * Attendance took the footer slot; the Account tab's Customers row pushes
   * this). The route NAME is load-bearing: `AddCustomerReturnRouteName`
   * carries `'Customers'` as the post-save return target and
   * `AddCustomerScreen` treats it as defaulting to `'Customers'`. No params —
   * the list reads the shared `useCustomers` store.
   */
  Customers: undefined;
  /**
   * Full-page add/edit customer form — one route for both, the
   * `OfficeFormScreen` precedent. `returnRouteName` decides post-save
   * behavior — see `AddCustomerScreen`'s file doc. `pickedAddress` is set by
   * `MapPinPicker` (mode `customer`) via navigate-back-with-params (the
   * SelectSkills pattern) — a located pick or a manual entry; read once on
   * arrival and cleared so a stale pick can't re-fire. Every field is
   * optional (the NewJob convention) because those merge-returns carry
   * ONLY the returned param; the screen treats `returnRouteName` as
   * defaulting to `'Customers'`.
   */
  AddCustomer:
    | {
        returnRouteName?: AddCustomerReturnRouteName;
        pickedAddress?: PickedAddress;
        /**
         * Present = edit mode: the screen load-and-seeds via `getById` and
         * PATCHes the diff instead of POSTing. Only ever set by the
         * CustomerDetail entry — the NewJob merge-returns never carry it (edit
         * is not part of the job-creation flow), which is why it stays optional
         * like every param on this route.
         */
        customerId?: string;
      }
    | undefined;
  /**
   * Owner's attendance offices (Story 15-4, FR-5) — opened from the More
   * tab's "Offices" row. No params.
   */
  AttendanceOffices: undefined;
  /**
   * Add/edit an attendance office. `officeId` present = edit mode. The map
   * picker returns its confirmed pin via navigate-back-with-params
   * (`pickedLocation`, the SelectSkills pattern) — a search result only
   * moves the map; the final pin position is what the save carries.
   */
  OfficeForm:
    | {
        officeId?: string;
        pickedLocation?: PickedOfficeLocation;
      }
    | undefined;
  /**
   * Full-screen map pin placement (born as Story 15-4's office picker;
   * shared with the customer flow since SPEC-customer-map-pin-picker).
   * `mode` decides the header, the radius UI, and the Confirm return:
   * office pops back to `OfficeForm` with `pickedLocation` (radius +
   * GPS provenance), customer pops back to `AddCustomer` with
   * `pickedAddress` (coordinates + located-address snapshot, no radius).
   * Opens with the current pin (if any); `radiusM` only matters in office
   * mode — the picker falls back to 100 m when it is ever absent.
   */
  MapPinPicker:
    | {
        mode: MapPinPickerMode;
        initialLatitude?: number;
        initialLongitude?: number;
        radiusM?: number;
      }
    | undefined;
  /**
   * Story 15-6 — Attendance Home shim (the owner entry into all
   * attendance settings). Offices, Settings and Team attendance entry tiles; future stories
   * replace this with a real dashboard.
   */
  /** `justEnabled` — set by the setup wizard after "Enable attendance" so the hub confirms it once. */
  AttendanceHome: { justEnabled?: boolean } | undefined;
  /**
   * Story 19-4 — the FR-24 owner dashboard (Today snapshot: five KPI
   * tiles, flag strips, office filter). Owner-only by the BE route;
   * entered from the Attendance tab's "Today" tile and Home's today-pulse
   * card.
   */
  AttendanceDashboard: undefined;
  /**
   * Story 19-5 — the FR-25 owner monthly view (the month-end review:
   * per-employee summary rows + the office filter). No params — the
   * displayed month bootstraps from the device clock (declared
   * scaffolding) and corrects once on the first wire `today` echo (D4).
   */
  AttendanceMonthly: undefined;
  /**
   * Story 19-5 — the drill-down to one employee's month calendar (the
   * Epic-18 component's first production host). `yearMonth` is REQUIRED —
   * the drill-down opens on the month the list showed (continuity);
   * `focusDate` is set only by the dashboard's flag deep-link (D7), and
   * the host normalizes the pair once on params (a mismatched pair is
   * dev-warned and `focusDate` is treated as absent).
   */
  AttendanceEmployeeMonth: {
    employeeId: string;
    employeeName: string;
    yearMonth: string;
    focusDate?: string | null;
  };
  /** Story 15-6 — Attendance Settings landing (Weekly off + Holidays). */
  AttendanceSettings: undefined;
  /** Story 15-9 — the Team enrolment roster (start dates, offices &
   *  tracking per employee), entered from the Attendance settings tile.
   *  `pickedDate`/`context` arrive merged from the full-screen DatePicker
   *  (navigate-back-with-params, the SelectTechniciansScreen pattern);
   *  read once and clear. */
  AttendanceEnrolments:
    | {
        pickedDate?: string | null;
        context?: string | null;
      }
    | undefined;
  /** Story 15-9 — full-screen date selection (user-directed: a calendar
   *  PAGE, not an inline modal — inline calendars collide with pinned
   *  sheet footers). Day tap pops back to `returnTo` merging
   *  { pickedDate, context }; the opener owns what the date means.
   *  Registered in BOTH stacks since 17-5 — shape: `DatePickerParams`. */
  DatePicker: DatePickerParams;
  /** Story 15-6 — tenant-default weekly-off screen + per-employee overrides.
   *  `selectedTechnicianId` is set by `SelectTechniciansScreen` via
   *  navigate-back-with-params (the new-job picker pattern) when the owner
   *  picks an employee for the override flow. Read once on focus + cleared
   *  so a stale pick can't re-fire. */
  /** `returnToSetup`: opened from the setup wizard, so a confirmed save goes
   *  back to the wizard. Absent when the screen is opened directly. */
  AttendanceWeeklyOff:
    | { selectedTechnicianId?: string | null; returnToSetup?: boolean }
    | undefined;
  /** Story 15-6 — holidays list + add/edit sheet. */
  AttendanceHolidays: undefined;
  /**
   * Story 15-8 — the first-run attendance setup wizard. AttendanceHome's
   * focus gate `replace`es here until setup completes; the wizard itself
   * never redirects into itself (completion/already-completed bounce back
   * to AttendanceHome via replace — exactly one of the two routes is ever
   * on the stack). Steps are component state inside the screen, not
   * navigator routes; editing pushes the existing attendance routes.
   */
  AttendanceSetupWizard: undefined;
  /**
   * Story 17-6 — the owner's Leave surface, two-tab since the 2026-11-25
   * redesign (segments ordered Requests first; the `types` value renders
   * under the label "Config" — the leave-type catalog's editor). `tab`
   * deep-links a pane (`requests` default; `types` opens Config).
   * `filter` scopes the Requests pane's entry filter when `tab` is
   * `requests`: the leave.applied card lands on `pending` (the pill's
   * "Needs review"), every other entry point omits it (defaults
   * `pending`) or passes `all` (the on-behalf landing — a born-approved
   * request is invisible in Needs review). Consumed read-once-then-
   * cleared on merge.
   */
  OwnerLeave:
    { tab?: "requests" | "types"; filter?: "pending" | "all" } | undefined;
  /**
   * Story 17-6 — apply on behalf (FR-16). The identity trio is absent when
   * the CTA opens the screen cold (the EmployeePickerSheet fills it);
   * `pickedDate`/`context` are the DatePicker return channel — the same
   * read-once-clear contract as `LeaveApplyParams` (wire-truth F4).
   */
  ApplyOnBehalf: ApplyOnBehalfParams | undefined;
  /**
   * Epic 24 (24-5/CAP-5) — the manager's team surface, pushed from the
   * Account tab's "Your team" row (a viewer manager) and from approval
   * notification taps. Same screen as the technician stack's registration.
   * `segment` deep-links a pane and is consumed read-once-then-cleared.
   */
  YourTeam: { segment?: "leave" | "jobs" | "people" } | undefined;
};

/**
 * Screens that can push `AddCustomer` and be returned to. `Home` is the
 * quick-action entry — its post-save behaviour is the same plain `goBack()`
 * as `Customers` (the shared store already has the new row).
 */
export type AddCustomerReturnRouteName = "Customers" | "NewJob" | "Home";

/**
 * The full-screen date picker's params (Story 15-9). One shared shape for
 * BOTH stacks it is registered on (owner `RootStackParamList` + technician
 * `TechnicianRootStackParamList` — 17-5 added the second registration), so
 * the screen and its callers can never drift. `returnTo` is narrowed to
 * the screens that actually push the picker; `today` is optionalized for
 * 17-5 (the LeaveApply flow has no server today in the `upcoming` state) —
 * the screen destructures it but never uses it (behaviour-safe).
 */
export type DatePickerParams = {
  title: string;
  value: string | null;
  today?: string;
  minDate?: string;
  maxDate?: string;
  /** `'ApplyOnBehalf'` joins in 17-6 (wire-truth F4). */
  returnTo: "AttendanceEnrolments" | "LeaveApply" | "ApplyOnBehalf";
  context: string;
};

/**
 * Story 17-5 — the technician's leave-apply form params. `today` is the
 * server-provided date from the Attendance tab's loaded summary (`active`)
 * or null (`upcoming` — the wire has no today outside active). `pickedDate`
 * /`context` are the DatePicker's return channel (`popTo` merge); consumed
 * read-once-then-cleared so a stale pick can never re-fire. `prefillDate`
 * (2026-10 — the day sheet's "Apply leave" action) seeds From ONCE on
 * mount — the day sheet pushes the form with the tapped work date pre-set:
 * not part of the picker channel and never cleared (a fresh action mounts
 * a fresh form).
 */
export type LeaveApplyParams = {
  today: string | null;
  pickedDate?: string | null;
  context?: "from" | "to" | null;
  prefillDate?: string | null;
};

/**
 * Story 17-6 — the owner's apply-on-behalf params. `employeeId` /
 * `employeeName` / `officeName: string | null` name the picked team member
 * (absent on a cold CTA entry — the picker fills them; `officeName` is
 * nullable on the roster's tracked rows, wire-truth F1). `pickedDate` /
 * `context` are the DatePicker return channel, consumed
 * read-once-then-cleared so a stale pick can never re-fire.
 */
export type ApplyOnBehalfParams = {
  employeeId?: string;
  employeeName?: string;
  officeName?: string | null;
  pickedDate?: string | null;
  context?: "from" | "to" | null;
};

/**
 * Technician full-screen routes pushed over `TechnicianTabs` by
 * `TechnicianRootNavigator`. Technician screens type navigation against THIS
 * list locally (`NativeStackScreenProps<TechnicianRootStackParamList, …>`) —
 * it is deliberately NOT merged into the global `RootParamList` augmentation
 * above, which stays the owner-side list.
 */
export type TechnicianRootStackParamList = {
  /**
   * Nested-navigation delegation (Story 15-10): deep links from the
   * root-stack Notifications screen must use
   * `navigate('TechnicianTabs', { screen: 'Attendance' })` — a plain
   * `navigate('Attendance')` from the root stack is NOT handled (the tab
   * route lives one navigator down; device-found). Params optional so
   * plain `navigate('TechnicianTabs')` call sites keep typechecking.
   */
  /**
   * `params` rides the chosen tab's own param list (the delegation form of
   * 15-10 needs it: the My-jobs screen's tiles deep-link a Jobs-tab scope
   * from the root stack, and a plain `navigate('History')` here is not
   * handled).
   */
  TechnicianTabs:
    | {
        screen: keyof TechnicianTabParamList;
        params?: TechnicianTabParamList[keyof TechnicianTabParamList];
      }
    | undefined;
  TechJobDetail: { jobId: string };
  /**
   * Epic 22 — the employee's "My jobs" record (created/approved/pending/
   * rejected counts for the window, approval rate, average wait, lanes and
   * rejection reasons), opened from the Profile tab's entry card. No
   * params: the screen reads the caller's own report from the token.
   */
  TechMyJobs: undefined;
  /**
   * Epic 22 — the employee's create-job form, pushed from the Jobs tab's
   * "Add job" button. The Jobs tab renders that action only while the
   * profile's `canCreateJobs` is true (fail-hidden), and POST /jobs re-checks
   * the flag server-side — this route is reachable, not a permission gate.
   * Assignee is always the creator (CAP-2's no-assigning-others rule), so the
   * form has no employee picker. `selectedSkillId`/`selectedCustomerId` are
   * the same read-once-clear return channel `NewJob` carries (the
   * dual-registered browser screens popTo here with the picked id; both
   * screens branch their popTo by `returnTo` because `popTo` overloads
   * distribute per route — a union screen name cannot typecheck).
   */
  TechNewJob:
    | {
        selectedSkillId?: string | null;
        selectedCustomerId?: string | null;
        /**
         * The AddCustomer return channel (Epic 22): the full add-customer form
         * pops back here with the collected details WITHOUT saving them (an
         * employee JWT lacks `customer.write`; the fields ride `POST /jobs`'s
         * `newCustomer` instead). Read once, then cleared — same rule as the
         * picker ids above. `undefined` (param absent) means nothing to apply.
         */
        newCustomerDraft?: NewCustomerDraft;
      }
    | undefined;
  /** Registered in Story 3.5 — the type is declared now so nav params are stable. */
  Signature: { jobId: string; stepKey: string; steps: WorkflowTemplateStep[] };
  /** Registered in Story 7.7 — location capture flow. */
  LocationCapture: { jobId: string; stepKey: string; signatureRef?: string };
  /**
   * Story 14-3 — the shared notifications screen, rendered in the technician
   * stack behind the Today header bell. Same component as the owner's; deep
   * links route per role (job cards → TechJobDetail here).
   */
  Notifications: undefined;
  /**
   * Story 15-10 — the FR-4 first-entry intro, pushed OVER the tabs from
   * the Attendance tab's intro gate (active/upcoming + never onboarded).
   */
  AttendanceIntro: undefined;
  /**
   * Story 17-5 — the technician's own leave-apply form, pushed from the
   * Attendance tab's "Leave" section (active AND upcoming). Params:
   * `LeaveApplyParams` — `today` plus the DatePicker return channel
   * (read once, then cleared).
   */
  LeaveApply: LeaveApplyParams;
  /**
   * The 2026-10 tab redesign — the technician's own "My month"
   * (calendar + summary + upcoming holidays + the day-status legend),
   * pushed from the Attendance tab's My month banner. The posture pieces
   * (`historyOnly`, `attendanceEndedOn`, the `todaySignal` bridge
   * fingerprint) travel once per push — the host remounts and
   * re-bootstraps every entry, so params are a snapshot, never a live
   * link back into the tab.
   */
  AttendanceMyMonth: AttendanceMyMonthParams;
  /**
   * Story 17-5 — the full-screen date picker, now DUAL-registered (the
   * owner stack had it since 15-9; the technician stack gains it for the
   * leave form's From/To rows). Same shared shape: `DatePickerParams`.
   */
  DatePicker: DatePickerParams;
  /**
   * Story 23-12 — the employee's payslip history (the Profile tab's row
   * opens it). The BE answers locked months only; the screen owns the
   * empty/failure states, so the route carries no params.
   */
  MyPayslips: undefined;
  /**
   * Story 23-12 — one payslip's detail + PDF, month-keyed (the client
   * never keys anything off membershipId/runId — own-payslip-only is the
   * API's enforcement, never assumed here).
   */
  MyPayslipDetail: { month: string };
  /**
   * Epic 22 — the skill and customer browsers, dual-registered from the
   * owner stack (the Notifications precedent) so TechNewJob's picker
   * sections keep their "Browse all" links. The screens pop back to
   * `returnTo` — TechNewJob passes `'TechNewJob'`; the owner flow omits it
   * and stays on `'NewJob'`. Same param shapes as the owner registrations
   * above.
   */
  SelectSkills:
    | {
        selectedSkillId?: string | null;
        returnTo?: "NewJob" | "TechNewJob";
      }
    | undefined;
  SelectCustomers:
    | {
        selectedCustomerId?: string | null;
        returnTo?: "NewJob" | "TechNewJob";
      }
    | undefined;
  /**
   * Epic 22 — the owner's full add-customer form, dual-registered (the
   * pickers' precedent) so TechNewJob's "New customer" mode opens the same
   * rich form (map pin, structured address, phone-book pick) instead of the
   * retired inline mini-form. In THIS stack the form is a draft collector:
   * it never POSTs (an employee JWT lacks `customer.write`) — Save pops back
   * to `returnTo: 'TechNewJob'` with the collected details as
   * `newCustomerDraft`, and the find-or-create happens server-side inside
   * `POST /jobs`. `draft` is the previous capture, passed back in when the
   * employee reopens the form to change it (a fresh push seeds a fresh
   * form). `pickedAddress` is MapPinPicker's return channel, same as the
   * owner registration above.
   */
  AddCustomer:
    | {
        returnTo?: "TechNewJob";
        pickedAddress?: PickedAddress;
        draft?: NewCustomerDraft;
      }
    | undefined;
  /**
   * Epic 22 — the shared map pin picker, dual-registered so the
   * technician-stack AddCustomer's location box can open it (customer mode
   * only; the office mode's `popTo('OfficeForm')` target never exists on
   * this stack). Same param shape as the owner registration above.
   */
  MapPinPicker:
    | {
        mode: MapPinPickerMode;
        initialLatitude?: number;
        initialLongitude?: number;
        radiusM?: number;
      }
    | undefined;
  /**
   * Epic 24 (24-5/CAP-5) — the employee manager's team surface (Leave / Jobs
   * / People), pushed from the Profile tab's "Your team" row and from
   * approval notification taps. Same screen as the owner stack's
   * registration; `segment` is consumed read-once-then-cleared.
   */
  YourTeam: { segment?: "leave" | "jobs" | "people" } | undefined;
  /**
   * Epic 24 — the shipped apply-on-behalf flow's second registration: an
   * employee manager lacks `attendance.read` (so no enrolment roster) but
   * may file for an active report from `team.members`. Same params as the
   * owner route.
   */
  ApplyOnBehalf: ApplyOnBehalfParams | undefined;
};

/**
 * The 2026-10 tab redesign — AttendanceMyMonthScreen's push params.
 * `attendanceEndedOn` is the wire's history_only-only end date (null
 * elsewhere); `todaySignal` is the active check-in bridge fingerprint
 * (null when the summary is unloaded — history_only never bridges).
 */
export type AttendanceMyMonthParams = {
  attendanceEndedOn?: string | null;
  historyOnly?: boolean;
  todaySignal?: string | null;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}

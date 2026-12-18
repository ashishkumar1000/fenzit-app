/**
 * services/resources/users.ts
 * ────────────────────────────
 * The signed-in user's own profile (`/users/me`).
 *
 * Like `authApi.ts`, this is NOT built on `ApiService<T>` — `/users/me` is a
 * single "the current user" endpoint, not CRUD over a collection, so there's
 * no `list`/`getById` that makes sense here. Plain functions on the shared
 * `apiClient` instead.
 *
 * Note this endpoint is a *bootstrap* payload, not just identity: alongside
 * the user and their tenant it returns the technician roster and the first
 * page of customers and jobs, plus job counts by status. Home reads its
 * greeting and header stats from here rather than firing four requests.
 *
 * Requires the bearer token from `verifyOtp`/`setupCompany` — attached
 * automatically by apiClient's request interceptor. Rejects with `ApiError`
 * on failure, same contract as every other resource.
 */
import { apiClient } from "../api/apiClient";
import type { LoginRole } from "./authApi";
import type { AttendanceAccessState } from "./attendanceMe";
import type { ApiJob } from "./jobs";
import type { BusinessType } from "./company";

export type { Paginated } from "../api/pagination";
import type { Paginated } from "../api/pagination";

/**
 * The tenant as embedded in `/users/me` — the company-level fields only.
 * Deliberately not the `Tenant` type from `authApi.ts`: that one is the
 * `POST /auth/company` response and also carries `createdBy`, `createdAt` and
 * `updatedAt`, which this payload omits.
 */
export interface ProfileTenant {
  id: string;
  companyName: string;
  gstin: string | null;
  address: string | null;
  /** 2-letter uppercase ISO 3166-2:IN code, e.g. `KA`. */
  stateCode: string;
  /** UPI VPA for payments, e.g. `name@bank`. */
  upiVpa: string | null;
  /**
   * The company's business types. Optional so an older backend, or a fixture,
   * fails hidden (the app shows none) rather than crashing.
   */
  businessTypes?: BusinessType[];
}

export type UserStatus = "active" | "inactive";

/**
 * Dashboard job counts, for the Home header stat tiles. Mirrors the backend's
 * `JobCounts` (fenzit-be Story 3-7): today/upcoming/overdue are mutually
 * exclusive IST day-buckets over active jobs, completed/cancelled are the
 * all-time totals — so their sum is every job in the account. There is no
 * plain per-status (scheduled/inProgress) breakdown in the payload.
 */
export interface JobCounts {
  today: number;
  upcoming: number;
  overdue: number;
  completed: number;
  cancelled: number;
  /**
   * Jobs of mine waiting for the owner's approval (Epic 22). Added after
   * the fields above — a cached/older profile payload may omit it, so
   * readers fall back to 0 (`?? 0`).
   */
  pending?: number;
}

/**
 * A technician on the owner's roster, as embedded in `/users/me`.
 *
 * These carry the *server's* technician ids. The local `useTechnicians`
 * store fabricates `invite_<inviteId>` values for invites made on-device,
 * but every profile load hydrates that store from THIS roster (see
 * `hydrateTechnicianRoster`), swapping the placeholders for these real
 * records — so ids read from the store are server ids in practice. Anything
 * that sends a technician id to the backend (assigning a job) must still
 * treat this shape as the source of truth.
 *
 * `skills` are the tenant's skill *names* (free text, created via
 * `POST /skills`), and `skillIds` the matching ids. The two arrays are
 * parallel.
 */
export interface ProfileTechnician {
  id: string;
  /** Short-lived link to the person's photo, or null. Optional: an older backend omits it (initials shown). */
  avatarUrl?: string | null;

  /**
   * Per-tenant human reference (`'EMP-004'`), optional and nullable (the
   * backend types it `string | null`): freshly invited rows hydrate it only
   * on the next profile fetch — fail-hidden, never assume.
   */
  employeeCode?: string | null;
  name: string;
  /** Dial code with `+`, e.g. `+91`. */
  countryCode: string;
  /** Digits only, no country code. */
  phoneNumber: string;
  /**
   * Observed value: `invited`. Deliberately a plain string, not a union — the
   * backend has never published the full enum, and the technicians feature's
   * own `TechnicianStatus` (`active`/`offline`) disagrees with this one, so any
   * union written here would be a guess dressed up as a type.
   */
  status: string;
  /** Skill names, e.g. `['plumber']`. Free text — see `skills.ts`. */
  skills: string[];
  /** Ids for the same skills, in the same order. */
  skillIds: string[];
  /** ISO timestamp of when the technician was invited. */
  createdAt: string;
}

/**
 * The technician embedded on a profile job row (`/users/me` jobs.data[].technician`).
 * Same shape as `JobDetailTechnician`, but nullable-name: unlike the job-detail
 * endpoint (which 500s on a data anomaly), a profile row still renders with
 * `name: null` / empty strings when the mid-page lookup can't find the
 * technician — see fenzit-be Story 3-9 review notes.
 */
export interface ProfileTechnicianSummary {
  id: string;
  name: string | null;
  /** Short-lived link to the person's photo, or null. Optional: an older backend omits it (initials shown). */
  avatarUrl?: string | null;

  countryCode: string;
  phoneNumber: string;
  skills: string[];
}

/** The customer embedded on a profile job row. Same nullable-on-anomaly note as `ProfileTechnicianSummary`. */
export interface ProfileCustomerSummary {
  id: string;
  name: string | null;
  countryCode: string;
  phoneNumber: string;
  address: string | null;
  city: string | null;
}

/**
 * One `/users/me` job row: the plain `ApiJob` fields plus the technician and
 * customer embeds (fenzit-be Story 3-9) — always present (`technician_id` is
 * NOT NULL, so unassigned jobs cannot exist), never re-fetched by id on-device.
 * `Omit` first, not a plain `ApiJob &`: the plain intersection makes
 * `technician`/`customer` the intersection of the thin `{ id, name } | null`
 * union with the full profile — a messy union type that leaked into
 * consumers (a `Partial<ProfileJob>` override widens these props with
 * `| null`). The Omit yields exactly the full profile. (A bare spread of an
 * `ApiJob` over a `ProfileJob` is still a compile hazard; `JobDetail`'s
 * Omit-based type is what makes THAT a compile error.)
 */
export type ProfileJob = Omit<ApiJob, "technician" | "customer"> & {
  technician: ProfileTechnicianSummary;
  customer: ProfileCustomerSummary;
};

/**
 * Story 24-5 — one person in the caller's team directory (`team.members` on
 * `/users/me`). This is the ACTIONABLE subtree the team reads are scoped to,
 * so it is the manager's only directory (an employee JWT cannot read
 * `GET /members`). `status` is `active` | `invited` | `deactivated`; an
 * apply/decision picker takes an active person only.
 */
export interface TeamMember {
  /** The USER id — the same id the roster and the leave rows ride. */
  userId: string;
  name: string | null;
  /** Per-tenant human reference (`EMP-004`), or null on legacy rows. */
  employeeCode?: string | null;
  status: string;
  /** Short-lived photo link, or null. */
  avatarUrl: string | null;
}

/** One step up the reporting tree: the manager's id and their name. */
export interface TeamChainLink {
  userId: string;
  name: string;
}

/**
 * The caller's own place in the reporting tree plus the people below them
 * (Epic 24, CAP-5). `headcount` counts everyone strictly below the caller and
 * is the server-endorsed "you have a team" gate; `members` is the actionable
 * subtree and can be smaller (a disabled member's reports are counted but
 * pruned from the scope). Optional on `MyProfile` so an older backend fails
 * hidden — no team row, no crash. Admins get an empty block (their roster is
 * `GET /members`).
 */
export interface TeamSummary {
  managerId: string | null;
  managerName: string | null;
  /** Nearest-first reporting chain ("Reports to Priya → Arjun (Owner)"). */
  chain: TeamChainLink[];
  headcount: number;
  directReports: number;
  members: TeamMember[];
}

/**
 * The `attendance` mirror embedded on the `/users/me` profile (AD-17):
 * `{ attendanceEnabled, attendanceAccess, attendanceStartDate, onboardedAt }`
 * — the same four facts `GET /attendance/me/access` serves, read from the
 * same view, so entry-point gates seed on FIRST LOAD with no second round
 * trip. `attendanceEnabled` is the TENANT flag (settings enabled AND setup
 * completed) — on owner profiles it is what gates the Home attendance tile;
 * an owner's `attendanceAccess` reads 'none' (owners are never enrolled).
 * Refetches go through the light me/access endpoint, never the profile.
 */
export interface ProfileAttendanceMirror {
  attendanceEnabled: boolean;
  attendanceAccess: AttendanceAccessState;
  attendanceStartDate: string | null;
  onboardedAt: string | null;
  /**
   * 20-1 (AC 12): the owner's open (pending) leave requests with no
   * decision yet — the Home "Leave requests to review" strip's count.
   * The backend (fenzit-be 20-1) stamps it on the same mirror read
   * (`NO_ATTENDANCE_ACCESS` fallback answers 0); the strip gates on
   * count > 0 + attendanceEnabled, so an absent mirror fails HIDDEN
   * exactly like the mirror itself. OPTIONAL (review 2026-10-01): the
   * raw wire passes through unnormalized and the consumer fail-hides
   * with `?? 0` — the type must carry that same contract, not pretend a
   * field the contract cannot guarantee.
   */
  pendingLeaveRequests?: number;
}

export interface MyProfile {
  id: string;
  /**
   * Per-tenant human reference (`'EMP-001'`), nullable on the backend
   * (tenant-less pre-onboarding owners have none). Optional here so an
   * older-deployed backend fails hidden.
   */
  employeeCode?: string | null;
  /**
   * Nullable to match the backend (`UserProfileBase.name: string | null`):
   * `POST /auth/company` never collects a name, so a fresh owner's profile
   * has `name: null` until Profile Edit saves one. Never assume a string.
   */
  name: string | null;
  /** Dial code with `+`, e.g. `+91`. */
  countryCode: string;
  /** Digits only, no country code. */
  phoneNumber: string;
  status: UserStatus;
  tenant: ProfileTenant;
  /**
   * Short-lived link to the person's own photo, or null when none is set.
   * Optional so an older backend fails hidden (initials are shown).
   */
  avatarUrl?: string | null;
  /**
   * `null` when the person has no company (or was removed). The app gate
   * routes on the login session, so screens below the gate always see a
   * company role.
   */
  role: LoginRole | null;
  /** True for Fenzit staff. Optional so an older-deployed backend fails closed (not staff). */
  platformAdmin?: boolean;
  /**
   * The tenant's technician roster, with server-issued ids. Present only on
   * company-wide profiles (company admin, viewer) — the backend omits the
   * field entirely for employees (hence optional). `customers`/`jobs` stay
   * `unknown` until their shapes here are confirmed.
   */
  technicians?: ProfileTechnician[];
  technicianCount: number;
  /**
   * Exact tenant-wide customer total (`customers` itself is just one page).
   * Optional: the backend only issues it on company-wide profiles (admin, viewer).
   */
  customerCount?: number;
  /**
   * AD-17 attendance mirror — issued on BOTH roles (the owner branch was
   * added 2026-09-30 so the Home attendance tile gates without a second
   * round trip). Nested under `attendance` on the wire; optional in the
   * type so an older-deployed backend (no mirror on owners) fails HIDDEN —
   * the tile just doesn't render — instead of crashing.
   */
  attendance?: ProfileAttendanceMirror;
  /**
   * Epic 24 (24-5/CAP-5) — the caller's reporting tree and actionable team.
   * Present on employees and viewers; an admin's block is empty. Optional so
   * an older backend fails hidden: `team.headcount > 0` gates every new
   * surface, and an absent block never crashes.
   */
  team?: TeamSummary;
  /**
   * Company subscription (fenzit-be `/users/me`). `validUntil` is the company's
   * validity as a UTC ISO-8601 string, or null when no date is set. Optional so
   * an older backend fails hidden: no date means no roadblock.
   *
   * `access`, `daysLeft`, `renewalDue` and the owner-only `trial` window are
   * resolved on the SERVER from the stored date and the server clock, so a
   * device clock or a local flag can never extend access. Optional for the
   * same old-backend reason; every reader falls back to `validUntil`.
   */
  subscription?: {
    validUntil: string | null;
    access?: "active" | "expired";
    daysLeft?: number | null;
    renewalDue?: boolean;
    trial?: { endsAt: string; welcomeSeen: boolean } | null;
  };
  customers: Paginated<unknown>;
  jobs: Paginated<ProfileJob>;
  jobCounts: JobCounts;
  /**
   * Epic 22 — the employee's own job-creation switches (memberships row).
   * Issued on employee profiles only; optional so an older backend fails
   * hidden. The New Job action shows only when `canCreateJobs === true`
   * (absent or false → hidden); `jobApprovalRequired` only tells the
   * creator whether their next submission lands pending or scheduled —
   * the POST /jobs endpoint re-checks both server-side.
   */
  canCreateJobs?: boolean;
  jobApprovalRequired?: boolean;
  /**
   * SPEC-employee-app-visibility — the resolved employee-app components for
   * this person (`override ?? company ?? catalog default`), keyed by the
   * `app_modules` vocabulary. Seeds the visibility store at boot so the first
   * render already hides what is off — no second request, no flash. Optional
   * so an older backend falls back to the catalog defaults.
   */
  appModules?: Partial<Record<string, boolean>> | null;
}

/**
 * `GET /users/me` — requires auth. Returns the signed-in user's profile.
 *
 * `jobsScope` narrows `jobs` to today's exclusive IST window, sorted
 * `scheduledStart` ASC (fenzit-be Story 3-9). Omitting it sends no
 * `jobsScope` param at all — the byte-compatible default (`created_at DESC`,
 * no day filter). Passing `'all'` explicitly sends `?jobsScope=all` on the
 * wire rather than omitting the param; the backend treats both identically
 * (fenzit-be 3-9 AC 2), so there's no behavioural difference — just no
 * caller currently exercises `'all'` explicitly.
 */
async function getMe(
  signal?: AbortSignal,
  jobsScope?: "today" | "all"
): Promise<MyProfile> {
  const params: Record<string, unknown> = {};
  if (jobsScope) params.jobsScope = jobsScope;
  const res = await apiClient.get<MyProfile>("/users/me", { signal, params });
  return res.data;
}

/**
 * `GET /users/me/access` — the access fields only (role, company, platform
 * staff flag). Cheap enough to call on every foreground; `getMe` is the full
 * profile. `role` stays a plain string here so the caller can reject a role
 * the app does not know.
 */
export interface UserAccess {
  role: string | null;
  tenant: { id: string } | null;
  platformAdmin: boolean;
  /** True for the company owner. Optional so an older backend reads as unknown. */
  isOwner?: boolean;
}

async function getAccess(signal?: AbortSignal): Promise<UserAccess> {
  const res = await apiClient.get<UserAccess>("/users/me/access", { signal });
  return res.data;
}

/**
 * `POST /users/me/trial-welcome-seen` — records the one-time trial welcome as
 * shown. Owner only and idempotent on the server, so calling it again (or from
 * a second device) never moves the original instant. The app calls it as soon
 * as the card appears, not only on dismiss, so a force-quit cannot repeat it.
 */
async function markTrialWelcomeSeen(): Promise<{ welcomeSeen: boolean }> {
  const res = await apiClient.post<{ welcomeSeen: boolean }>(
    "/users/me/trial-welcome-seen"
  );
  return res.data;
}

/**
 * `PATCH /users/me` — updates the signed-in user's display name. The server
 * trims and validates (`MinLength(1)`, `MaxLength(100)` → 422) and returns
 * the SAME full role-branched profile payload as `GET /users/me`, so callers
 * should treat the response exactly like a GET result and store it wholesale
 * (see `setProfileFromServer`) instead of refetching.
 */
async function updateMe(body: { name: string }): Promise<MyProfile> {
  const res = await apiClient.patch<MyProfile>("/users/me", body);
  return res.data;
}

/** `POST /users/me/avatar/upload-url` response: where to PUT the photo, and the key to confirm. */
export interface AvatarUploadTicket {
  uploadUrl: string;
  key: string;
  expiresAt: string;
  maxBytes: number;
}

/**
 * Step 1 of a photo change: asks for a short-lived upload link. The server
 * checks the type and size claimed here; the real file is checked on confirm.
 */
async function requestAvatarUpload(body: {
  mimeType: "image/jpeg" | "image/png";
  sizeBytes: number;
}): Promise<AvatarUploadTicket> {
  const res = await apiClient.post<AvatarUploadTicket>(
    "/users/me/avatar/upload-url",
    body
  );
  return res.data;
}

/**
 * Step 2: after the file is PUT to `uploadUrl`, confirms it. The server checks
 * the file itself and returns the fresh profile, which is stored wholesale.
 */
async function confirmAvatar(body: { key: string }): Promise<MyProfile> {
  const res = await apiClient.put<MyProfile>("/users/me/avatar", body);
  return res.data;
}

export const usersApi = {
  getMe,
  getAccess,
  updateMe,
  requestAvatarUpload,
  confirmAvatar,
  markTrialWelcomeSeen,
};

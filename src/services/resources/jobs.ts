/**
 * services/resources/jobs.ts
 * ──────────────────────────
 * Jobs for the signed-in user's tenant: create (`POST /jobs`), the
 * paginated list (`GET /jobs`), the detail (`GET /jobs/:id`) and the
 * edit/reassign/cancel patch (`PATCH /jobs/:id`).
 *
 * A plain function object on the shared `apiClient` (same shape as
 * `customers.ts`) rather than an `ApiService<T>`.
 *
 * `GET /jobs` serves both roles from one endpoint: an owner JWT gets the
 * tenant-wide list; a technician JWT gets only their own rows (the server
 * ignores any `technicianId` param sent by the caller). Who calls it and
 * with which params is decided by the store layer — `features/jobs` (owner)
 * and `features/technicianApp/useTechnicianJobs` (technician). Rejects with
 * `ApiError` on failure.
 */
import { apiClient } from "../api/apiClient";
import type { Paginated } from "../api/pagination";
import type { DecisionView } from "./decision";

/**
 * The job service-type enum the API's job rows still spell out in
 * `serviceType` (dead data — the backend stopped accepting/returning it in
 * Story 4.3; the field's readers are removed by the Story 5.3 display sweep,
 * so the type stays until then).
 */
export type JobServiceType =
  | "ac_service"
  | "ac_installation"
  | "pest_control"
  | "plumbing"
  | "electrical"
  | "other";

export type JobPriority = "normal" | "urgent";

/**
 * Status enum as the API spells it (snake_case), per api-contracts §1.
 * Epic 22 adds the employee-created-job states: `pending_approval` (saved,
 * waiting for the owner's decision) and `rejected` (the owner declined it).
 */
export type JobStatusApi =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "pending_approval"
  | "rejected";

/**
 * One step of a job's stamped workflow template, as the Story 4.5 response
 * embed carries it. `key` stays snake_case — it is the step identifier the
 * advance API takes; everything else is camelCase.
 */
export interface WorkflowTemplateStep {
  key: string;
  label: string;
  requiresPhoto: boolean;
  requiresSignature: boolean;
  requiresLocation: boolean;
  /** Status this step sets, or null for an intermediate step. */
  setsStatus: string | null;
  /** Step key an attachment confirm auto-advances to, or null. */
  advancesOn: string | null;
}

export interface WorkflowTemplate {
  version: number;
  steps: WorkflowTemplateStep[];
}

/**
 * Timeline buckets `GET /jobs` splits the tenant's jobs into (fenzit-be
 * Story 3-7). The day scopes are mutually exclusive by construction: Upcoming
 * starts at tomorrow's IST boundary (so a job booked for today is ONLY in
 * Today) and History is the finished set (completed/cancelled/rejected) the
 * active buckets exclude. `all` (Epic 22 — the employee Jobs tab) drops both
 * the day window and the status predicate: every status, newest created first.
 *
 * Each scope also fixes the sort server-side, which is why the FE must never
 * re-sort rows client-side — see `useJobs`' today-only `upsertJob` guard.
 */
export type JobScope = "today" | "upcoming" | "overdue" | "history" | "all";

/**
 * Epic 22 — the inline "new customer" payload (`POST /jobs` `newCustomer`,
 * find-or-create by phone server-side). Exactly one of `customerId` /
 * `newCustomer` may be sent (the API 422s on both or neither). Identity
 * fields (`name`, `countryCode`, `phoneNumber` — all required) plus the
 * same structured-address fields the customer form posts; those address
 * fields are optional — the job's `serviceLocation` still must be
 * non-empty, so a caller creating a customer inline derives it from them
 * (address + city) and blocks submit when nothing yields.
 */
export interface NewCustomerPayload {
  name: string;
  /** Dial code with `+`, e.g. `+91`. */
  countryCode: string;
  /** Digits only, no dial code. */
  phoneNumber: string;
  address?: string;
  city?: string;
  /** Resolved Places line from the address autosuggest, when one was used. */
  formattedAddress?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  /** Extra location detail (flat / building / floor / landmark). */
  addressDetails?: string;
}

/**
 * `POST /jobs` body: the shared job fields plus EXACTLY ONE customer arm —
 * an existing customer id, or the inline new-customer payload (CAP-2). The
 * TS union keeps a caller from sending both (the API would 422).
 */
export type CreateJobRequest =
  | (Omit<CreateJobRequestFields, "customerId" | "newCustomer"> & {
      customerId: string;
    })
  | (Omit<CreateJobRequestFields, "customerId" | "newCustomer"> & {
      newCustomer: NewCustomerPayload;
    });

/** The job fields both arms of `CreateJobRequest` share. */
type CreateJobRequestFields = {
  /** Where the work happens. Required by the API — never omitted. */
  serviceLocation: string;
  /**
   * UUID from the global skills catalog (`GET /skills`). The create RPC
   * stamps the skill's latest workflow template onto the job.
   */
  skillId: string;
  /** ISO 8601, UTC (`…Z`). */
  scheduledStart: string;
  /** UUID of the technician who will do the job. Required. */
  technicianId: string;
  /** ISO 8601. Omitted — the form has no duration input. */
  scheduledEnd?: string;
  description?: string;
  /** Defaults to `normal` server-side when omitted. */
  priority?: JobPriority;
  notesForTechnician?: string;
};

/**
 * `PATCH /jobs/:id` body: any subset of the editable fields, OR exactly
 * `{ status: 'cancelled' }`.
 *
 * Rules the caller must uphold (server enforces each with a 422, see
 * api-contracts §6):
 *   - Cancel is its own request — combining `status` with any edit field 422s,
 *     so the type makes a cancel-payload a distinct variant: `{ status }` can
 *     never carry edit fields, and an edit variant can never carry `status`.
 *   - An empty patch (no fields at all) 422s — diff before sending.
 *   - `null`/absent both mean "leave unchanged": no field can be cleared.
 */
export type UpdateJobRequest = UpdateJobEditFields | { status: "cancelled" };

/** The edit-fields half of `UpdateJobRequest` (a patch that is NOT a cancel). */
export type UpdateJobEditFields = {
  description?: string;
  /** ISO 8601, UTC. One-sided edits are pre-checked against the stored bound. */
  scheduledStart?: string;
  /** ISO 8601, UTC. */
  scheduledEnd?: string;
  notesForTechnician?: string;
  technicianId?: string;
  priority?: JobPriority;
  /** Completion-evidence toggles: absent = unchanged (COALESCE server-side).
   * @deprecated Use workflowTemplate.steps instead. Story 5.3 removes these in favour of per-step requirements.
   */
  requireCompletionPhoto?: boolean;
  /** @deprecated Use workflowTemplate.steps instead. Story 5.3 removes this in favour of per-step requirements. */
  requireCompletionSignature?: boolean;
};

/**
 * One job row, exactly as the API returns it — list, create, patch and
 * workflow responses all share this shape.
 *
 * Mirrors the backend's `JobResponse` verbatim: ids only for customer and
 * technician (names are joined client-side), no amount anywhere, and
 * `currentStep` is null until a technician starts the workflow.
 */
export interface ApiJob {
  /** uuid */
  id: string;
  /** Human-readable reference, e.g. "JB-2026-0042". */
  jobNumber: string;
  tenantId: string;
  /** uuid — resolve the display name from the customers store, not here. */
  customerId: string;
  /** uuid — resolve the display name from the roster, not here. */
  technicianId: string;
  serviceLocation: string;
  /**
   * The job's tagged skills-catalog skill (Story 4.5 response shape), always
   * present on the wire — `null` only for a skill that has since been
   * archived or for pre-4.3 rows.
   */
  skill: { id: string; name: string } | null;
  /**
   * The stamped template the job advances through (Story 4.5 response
   * shape): version plus the step list in template order. `null` on a
   * degraded re-fetch; consumed fully in Stories 5.2/5.3.
   */
  workflowTemplate?: { version: number; steps: WorkflowTemplateStep[] } | null;
  /**
   * 0-based position of `currentStep` in `workflowTemplate.steps`; null
   * while the job is fresh (or on an unknown step). Derived per read.
   */
  currentStepIndex?: number | null;
  /** ISO 8601, UTC. */
  scheduledStart: string;
  /** ISO 8601, UTC, or null when the form had no end time. */
  scheduledEnd: string | null;
  status: JobStatusApi;
  /**
   * ISO 8601, UTC — when the job completed. Null until status becomes
   * `completed` (a cancelled job stays null).
   *
   * ⚠️ Two BE payloads deliberately OMIT this field for now (delta-sync rows
   * and customer-detail job history, per fenzit-be 3-7 AC #10): absent at
   * runtime means "not provided", not "not completed". Nothing consumes those
   * as `ApiJob` today; when the offline-sync / customer stories wire them,
   * treat missing rows as lacking the field rather than asserting it exists.
   */
  completedAt: string | null;
  /** One of the job's template steps, or null before the technician starts. */
  currentStep: string | null;
  priority: JobPriority;
  /**
   * @deprecated Use workflowTemplate.steps[].requiresPhoto instead. Story 5.3 removes this in favour of per-step requirements.
   */
  requireCompletionPhoto: boolean;
  /**
   * Always present — the backend sends it on every row, delta-sync payloads
   * included (BE Story 3-8), so the field is required rather than optional:
   * an optional field would lie about the wire. Read by the technician's
   * signature step (Story 3-5) and editable by the owner (this story).
   * @deprecated Use workflowTemplate.steps[].requiresSignature instead. Story 5.3 removes this in favour of per-step requirements.
   */
  requireCompletionSignature: boolean;
  /** Null when the form left it blank. */
  description: string | null;
  /** Null when the form left it blank. */
  notesForTechnician: string | null;
  /**
   * Epic 22 — creator (`created_by`) and, once the owner has decided on a
   * pending job, the decision time and rejection reason. Optional because
   * these ride only backends at fenzit-be 873273b or newer; absent means the
   * running backend predates the fields, not "no creator".
   */
  createdBy?: string | null;
  decidedAt?: string | null;
  rejectionReason?: string | null;
  /**
   * Epic 24 (24-5/CAP-5) — the caller's decision answer for this row, from
   * the same walk the approval POST runs. Optional: a backend older than
   * 24-5 omits it, so readers show no bar and no note (fail hidden).
   */
  decision?: DecisionView;
  createdAt: string;
  updatedAt: string;
  /**
   * Epic 23 — the assignee's and the customer's thin `{ id, name }` embeds,
   * riding every job response (list, detail, and every mutation). Thin on
   * purpose: the detail endpoint's FULL person profiles are the same keys
   * widened with phones/skills/addresses (`JobDetail.technician/customer`).
   * ⚠️ Never spread a bare `ApiJob` over a `JobDetail` — the thin embeds
   * would clobber the full profiles and crash the next render
   * (`technician.skills.length` — seen live in Crashlytics 2026-11).
   */
  technician?: { id: string; name: string | null } | null;
  customer?: { id: string; name: string | null } | null;
}

/**
 * One entry of the job's activity log (`GET /jobs/:id`). `eventType` is a
 * free string on the wire — the known values are listed in
 * api-contracts §4, but anything else must render (raw) rather than crash;
 * see `eventLabel` in `features/jobDetail/eventLabels.ts`.
 */
export interface ActivityLogEntry {
  /** uuid */
  id: string;
  eventType: string;
  /** uuid, or null for system-emitted events (e.g. an auto photo step). */
  actorId: string | null;
  /** Event-specific payload, e.g. previous/new technicianId on `job_reassigned`. */
  metadata: Record<string, unknown> | null;
  /** ISO 8601, UTC. */
  createdAt: string;
}

/** One uploaded file on the job. `type` is the wire enum, never guessed. */
export interface JobAttachment {
  /** uuid */
  id: string;
  type: "photo" | "signature";
  /**
   * Presigned R2 read URL — 1-hour TTL, regenerated on every detail call and
   * MAY BE NULL on a transient signing failure. NEVER persist it, never
   * cache it: a refetch is the only retry for a null or expired URL.
   */
  url: string | null;
  /** ISO 8601, UTC. */
  createdAt: string;
}

/** The people embedded in a detail response (names joined server-side). */
export interface JobDetailTechnician {
  id: string;
  name: string;
  countryCode: string;
  phoneNumber: string;
  skills: string[];
  /** Short-lived link to the person's photo, or null. Optional: an older backend omits it (initials shown). */
  avatarUrl?: string | null;
}

export interface JobDetailCustomer {
  id: string;
  name: string;
  countryCode: string;
  phoneNumber: string;
  /** Null when the customer was created without one. */
  address: string | null;
  city: string | null;
  /**
   * Saved coordinates (Story 2.1's additive read). Always present, null
   * when the customer has none — never fabricated, never half-used.
   */
  latitude: number | null;
  longitude: number | null;
  /**
   * User-entered extra location detail (flat / building / floor / landmark;
   * CAP-5), null when the customer has none. Rendered above the address on
   * the navigation row — it is what gets the tech to the exact door.
   */
  addressDetails: string | null;
  /**
   * The resolved Places line (null on free-text/manual customers) — shown
   * separately from `address`, which in design v2 carries only the user's
   * own street/landmark text.
   */
  formattedAddress: string | null;
}

/**
 * The full job as `GET /jobs/:id` returns it — the `ApiJob` row plus the
 * embedded profiles, the activity log (oldest-first) and the attachments
 * (oldest-first, presigned URLs fresh per call).
 *
 * `Omit` before widening, not `extends ApiJob`: spreading a bare `ApiJob`
 * (whose `technician`/`customer` are the thin `{ id, name }` embeds) over a
 * detail must be a COMPILE error, not just the documented footgun that
 * crashed `JobDetailScreen` (Crashlytics 2026-11) — with `extends`, the
 * thin embeds type-compatible clobber the full profiles silently. The same
 * shape `ProfileJob` uses. `JobDetail` stays assignable to `ApiJob` (a full
 * profile widens to the thin pair), so every existing pass-through works.
 */
export type JobDetail = Omit<ApiJob, "technician" | "customer"> & {
  technician: JobDetailTechnician;
  customer: JobDetailCustomer;
  activityLog: ActivityLogEntry[];
  attachments: JobAttachment[];
};

/** Query accepted by `GET /jobs`. Omitted fields are simply not sent. */
export interface ListJobsQuery {
  /**
   * Timeline bucket (default `today`). The sort is fixed per scope server-side:
   *   today — any status in today's IST window, `created_at DESC`; the
   *           repeatable `status` filter still applies (the existing chips).
   *   upcoming — scheduled from tomorrow IST, `scheduled_start ASC` (soonest
   *           first), status fixed to `scheduled`.
   *   overdue — scheduled before today IST and not finished, `scheduled_start
   *           ASC` (oldest problem first), status fixed server-side.
   *   history — completed/cancelled by default, `scheduled_start DESC`; the
   *           repeatable `status` filter narrows it.
   *
   * Cursor is scope-tagged server-side — one minted under another scope 400s.
   */
  scope?: JobScope;
  /**
   * YYYY-MM-DD, re-anchors Today's IST window. Only legal with `scope`
   * omitted or `scope='today'` — any non-today scope combined with `date`
   * is a 422 (today is the default scope, so `today` + `date` is allowed).
   */
  date?: string;
  /** Repeatable filter; empty/absent means all statuses. */
  status?: JobStatusApi[];
  /** Owner-only filter; silently ignored for a technician role. */
  technicianId?: string;
  /**
   * 24-5b — narrows the list to the people strictly below the caller, for
   * any role. An empty team answers an empty page (never the caller's own
   * rows). The manager's Jobs queue sets it so the company-wide grants
   * (viewer) cannot leak the whole tenant.
   */
  teamOnly?: boolean;
  /** Opaque cursor from the previous page — pass back verbatim. */
  cursor?: string;
  /** 1–50; server default 50. */
  limit?: number;
}

/**
 * `POST /jobs` — creates a job for the signed-in user's tenant. `201`
 * returns the full row, same shape as list responses. The endpoint also
 * serves employee creators (Epic 22): the backend resolves the caller's
 * `canCreateJobs`/`jobApprovalRequired` memberships flags itself, so the
 * app sends the same body from either role — `technicianId` must be the
 * employee's own id there.
 *
 * `idempotencyKey` is optional but RECOMMENDED for a user-initiated submit:
 * the backend replays the first answer for 24h against the same key, so a
 * double tap cannot create two jobs. Mint a fresh key per action
 * (`generateIdempotencyKey()`), never reuse one across different actions.
 *
 * Documented failures, all surfaced as `ApiError`:
 *   400 company not set up · 403 technician JWT (employee without
 *   `canCreateJobs`) · 404 unknown customer/technician · 422 validation
 *   (exactly one of customerId/newCustomer, past slot, both customer arms)
 */
async function create(
  input: CreateJobRequest,
  idempotencyKey?: string
): Promise<ApiJob> {
  // Spread the config arg in — a keyless call must stay a 2-argument post
  // (the verbatim-body contract the tests assert on).
  const res = await apiClient.post<ApiJob>(
    "/jobs",
    input,
    ...(idempotencyKey
      ? [{ headers: { "X-Idempotency-Key": idempotencyKey } }]
      : [])
  );
  return res.data;
}

/**
 * `GET /jobs` — the tenant's jobs, bucketed by `scope` (default `today`).
 *
 * Sort and window are fixed per scope server-side (see `JobScope`): today is
 * `createdAt DESC` over the day's window; upcoming/overdue sort by
 * `scheduled_start ASC`; history by `scheduled_start DESC`. Empty match is a
 * 200 with `{ data: [], nextCursor: null, hasMore: false }` — not an error.
 *
 * Documented failures, all surfaced as `ApiError`:
 *   400 bad cursor/company · 401 · 422 invalid date/status/scope/limit
 *   (`date` + any non-today scope)
 */
async function list(query: ListJobsQuery = {}): Promise<Paginated<ApiJob>> {
  const params: Record<string, unknown> = {};
  if (query.scope) params.scope = query.scope;
  if (query.date) params.date = query.date;
  if (query.status?.length) params.status = query.status; // array passed through as-is — the axios instance serializes arrays repeat-style (?status=a&status=b), which is what the backend's query parser expects (bracket style is silently ignored there)
  if (query.technicianId) params.technicianId = query.technicianId;
  if (query.teamOnly) params.teamOnly = true;
  if (query.cursor) params.cursor = query.cursor;
  if (query.limit) params.limit = query.limit;
  const res = await apiClient.get<Paginated<ApiJob>>("/jobs", { params });
  return res.data;
}

/**
 * Transforms API response by deriving currentStepIndex from currentStep
 * and the template. If currentStep is a string, finds its index in
 * workflowTemplate.steps; otherwise null/-1 for fresh jobs.
 */
function deriveCurrentStepIndex(job: JobDetail): JobDetail {
  if (!job.currentStep || !job.workflowTemplate?.steps) {
    return { ...job, currentStepIndex: null };
  }
  const stepIndex = job.workflowTemplate.steps.findIndex(
    (s) => s.key === job.currentStep
  );
  return {
    ...job,
    currentStepIndex: stepIndex >= 0 ? stepIndex : null,
  };
}

/**
 * `GET /jobs/:id` — one job with everything: technician and customer
 * profiles (names/phones/skills embedded), the activity log oldest-first,
 * and the attachments with fresh presigned read URLs (1-hour TTL, may be
 * null — a null URL is retried by refetching, never by storing).
 *
 * Owner and the assigned technician only. Documented failures, all surfaced
 * as `ApiError`:
 *   400 malformed uuid/company · 403 technician not assigned · 404 missing
 *   or cross-tenant (cross-tenant is deliberately indistinguishable from
 *   missing — do not leak which)
 */
async function getById(id: string, signal?: AbortSignal): Promise<JobDetail> {
  const res = await apiClient.get<JobDetail>(`/jobs/${id}`, { signal });
  return deriveCurrentStepIndex(res.data);
}

/**
 * `PATCH /jobs/:id` — edits, reassigns or cancels a scheduled job. Only
 * scheduled jobs accept a patch; anything else is a 409. Send a subset of
 * fields for an edit, or exactly `{ status: 'cancelled' }` to cancel — the
 * two never mix.
 *
 * Owner only (a technician JWT is 403). Documented failures, all surfaced as
 * `ApiError`:
 *   403 technician JWT · 404 job or technician · 409 JOB_NOT_MODIFIABLE
 *   (not `scheduled`) · 422 validation (empty patch, inverted window,
 *   cancel combined with edits)
 */
async function update(id: string, patch: UpdateJobRequest): Promise<ApiJob> {
  const res = await apiClient.patch<ApiJob>(`/jobs/${id}`, patch);
  return res.data;
}

/**
 * Geographic coordinates captured at the time of step completion.
 * - `latitude`: degrees north of the equator (±90)
 * - `longitude`: degrees east of the prime meridian (±180)
 * - `accuracy`: radius in meters of the 95% confidence circle
 */
export interface LocationData {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
}

/**
 * `POST /jobs/:id/workflow` — advances the assigned technician's workflow by
 * one step. `200` returns the full post-advance `ApiJob` (same shape as list
 * rows); posting the job's exact `currentStep` again is a 200 no-op (no new
 * log entry).
 *
 * The idempotency key is minted by the CALLER and passed in — never inside
 * this function — because Epic 4 replays the SAME key for a queued action;
 * a fresh key per attempt keeps the backend's 24h replay window honest.
 *
 * Documented failures, all surfaced as `ApiError`:
 *   400 company not set up/bad uuid · 403 owner JWT or not assigned
 *   · 404 job or other tenant · 409 JOB_NOT_MODIFIABLE (terminal status or
 *   a lost concurrent race — indistinguishable, always refetch-and-reconcile)
 *   · 422 INVALID_WORKFLOW_STEP (body carries the server's `currentStep`;
 *   read it via `workflowCurrentStep` in apiError.ts) or a malformed
 *   X-Idempotency-Key (must be a strict UUID v4)
 */
async function advanceWorkflow(
  id: string,
  step: string,
  idempotencyKey: string,
  location?: LocationData
): Promise<ApiJob> {
  const res = await apiClient.post<ApiJob>(
    `/jobs/${id}/workflow`,
    { step, ...(location ?? {}) },
    { headers: { "X-Idempotency-Key": idempotencyKey } }
  );
  return res.data;
}

/** The owner's decision on a pending employee-created job (Epic 22). */
export type PendingDecision = "approve" | "reject";

/**
 * `POST /jobs/:id/approval` — the owner approves or rejects a job in
 * `pending_approval`. `200` returns the job AFTER the decision (approved →
 * `scheduled` and dispatchable; rejected → `rejected` with the reason).
 * `reason` is a reject-only concern at the app layer (the server accepts
 * and trims it; an approval has nothing to explain).
 *
 * Documented failures, all surfaced as `ApiError`:
 *   400 decision/reason not valid · 403 not a company admin · 404 job not
 *   in this company · 409 JOB_NOT_PENDING (already decided — reload the
 *   detail and reconcile).
 */
async function decidePending(
  id: string,
  decision: PendingDecision,
  reason?: string
): Promise<ApiJob> {
  // Blank (or whitespace-only) reason = no reason at all: the key is
  // omitted, never sent as an empty string. A non-blank reason rides
  // verbatim — the server trims and validates it.
  const hasReason = !!reason && reason.trim().length > 0;
  const res = await apiClient.post<ApiJob>(`/jobs/${id}/approval`, {
    decision,
    ...(hasReason ? { reason } : {}),
  });
  return res.data;
}

export const jobService = {
  create,
  list,
  getById,
  update,
  advanceWorkflow,
  decidePending,
};

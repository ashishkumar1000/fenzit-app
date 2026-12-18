/**
 * useWorkflowAdvance — the real hook state machine (not a helper copy).
 * Pins the race hardening and failure routing:
 *  - template-driven signature/location reroutes never POST;
 *  - one in-flight step (double-tap guard), pendingStep lifecycle;
 *  - idempotency key reused across offline failures and cleared on any
 *    server response or success;
 *  - success/reconcile bump detailGenRef first, merge into detail, upsert
 *    both shared stores, log the funnel event, and trigger a silent refetch;
 *  - 422 reconcile (known/unknown/null step), 409 locked, 403 unassigned,
 *    offline, and generic errors route as the model classifies them.
 */
import React, { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

jest.mock("../../services", () => ({
  jobService: { advanceWorkflow: jest.fn() },
  mergeJobIntoDetail: jest.requireActual("../../services/jobDetailMerge")
    .mergeJobIntoDetail,
}));
jest.mock("../../services/telemetry", () => ({
  logEvent: jest.fn(),
}));
jest.mock("../../utils/idempotency", () => ({
  generateIdempotencyKey: jest.fn(),
}));
jest.mock("./useTechnicianJobs", () => ({
  apiJobOf: jest.fn((detail: Record<string, unknown>) => {
    const {
      technician: _t,
      customer: _c,
      activityLog: _a,
      attachments: _at,
      ...row
    } = detail;
    return row;
  }),
  upsertTechnicianJob: jest.fn(),
}));
jest.mock("../jobs/useJobs", () => ({
  upsertJob: jest.fn(),
}));

import { jobService, type ApiError, type JobDetail } from "../../services";
import { logEvent } from "../../services/telemetry";
import { generateIdempotencyKey } from "../../utils/idempotency";
import { apiJobOf, upsertTechnicianJob } from "./useTechnicianJobs";
import { upsertJob } from "../jobs/useJobs";
import { FALLBACK_ERROR_MESSAGE } from "../../services/api/apiError";
import { JOB_LOCKED_MESSAGE } from "./workflowActionBarModel";
import { useWorkflowAdvance } from "./useWorkflowAdvance";

const advanceMock = jobService.advanceWorkflow as jest.Mock;
const logEventMock = logEvent as jest.Mock;
const keyMock = generateIdempotencyKey as jest.Mock;
const apiJobOfMock = apiJobOf as jest.Mock;
const upsertTechnicianJobMock = upsertTechnicianJob as jest.Mock;
const upsertJobMock = upsertJob as jest.Mock;

const template = {
  version: 1,
  steps: [
    {
      key: "on_my_way",
      label: "On my way",
      requiresPhoto: false,
      requiresSignature: false,
      requiresLocation: false,
      setsStatus: null,
      advancesOn: null,
    },
    {
      key: "arrived",
      label: "Arrived",
      requiresPhoto: false,
      requiresSignature: false,
      requiresLocation: false,
      setsStatus: null,
      advancesOn: null,
    },
    {
      key: "sign_step",
      label: "Sign",
      requiresPhoto: false,
      requiresSignature: true,
      requiresLocation: true,
      setsStatus: null,
      advancesOn: null,
    },
    {
      key: "sign_only",
      label: "Sign only",
      requiresPhoto: false,
      requiresSignature: true,
      requiresLocation: false,
      setsStatus: null,
      advancesOn: null,
    },
    {
      key: "locate",
      label: "Verify location",
      requiresPhoto: false,
      requiresSignature: false,
      requiresLocation: true,
      setsStatus: null,
      advancesOn: null,
    },
  ],
};

function makeDetail(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    id: "job-1",
    jobNumber: "JB-2026-0007",
    tenantId: "t-1",
    customerId: "c-1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar",
    skill: { id: "s-1", name: "Plumbing" },
    scheduledStart: "2026-09-04T10:00:00.000Z",
    scheduledEnd: null,
    status: "scheduled",
    completedAt: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-09-01T09:00:00.000Z",
    updatedAt: "2026-09-01T09:00:00.000Z",
    workflowTemplate: template,
    currentStepIndex: null,
    technician: {
      id: "tech-1",
      name: "Anil",
      countryCode: "+91",
      phoneNumber: "9000000001",
      skills: [],
    },
    customer: {
      id: "c-1",
      name: "Ravi",
      countryCode: "+91",
      phoneNumber: "9000000002",
      address: null,
      city: null,
      latitude: null,
      longitude: null,
      addressDetails: null,
      formattedAddress: null,
    },
    activityLog: [],
    attachments: [],
    ...overrides,
  };
}

function jobRow() {
  return {
    id: "job-1",
    jobNumber: "JB-2026-0007",
    tenantId: "t-1",
    customerId: "c-1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar",
    skill: { id: "s-1", name: "Plumbing" },
    scheduledStart: "2026-09-04T10:00:00.000Z",
    scheduledEnd: null,
    status: "in_progress" as const,
    completedAt: null,
    currentStep: "on_my_way",
    priority: "normal" as const,
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-09-01T09:00:00.000Z",
    updatedAt: "2026-09-01T09:30:00.000Z",
  };
}

type ProbeProps = {
  jobId?: string;
  initialDetail: JobDetail | null;
  load?: jest.Mock;
  onUnassigned?: jest.Mock;
  onCaptureSignature?: jest.Mock;
  onCaptureLocation?: jest.Mock;
  detailGenRef?: { current: number };
  setDetailSpy?: jest.Mock;
};

let latest: ReturnType<typeof useWorkflowAdvance> | null = null;
let latestDetail: JobDetail | null = null;

function Probe({
  jobId,
  initialDetail,
  load,
  onUnassigned,
  onCaptureSignature,
  onCaptureLocation,
  detailGenRef,
  setDetailSpy,
}: ProbeProps) {
  const [detail, setDetail] = useState<JobDetail | null>(initialDetail);
  latestDetail = detail;
  const hook = useWorkflowAdvance({
    jobId,
    detail,
    setDetail: (updater) => {
      setDetailSpy?.(updater);
      setDetail((prev) => updater(prev));
    },
    detailGenRef: detailGenRef ?? { current: 0 },
    load: load ?? jest.fn().mockResolvedValue(undefined),
    onUnassigned: onUnassigned ?? jest.fn(),
    onCaptureSignature: onCaptureSignature ?? jest.fn(),
    onCaptureLocation: onCaptureLocation ?? jest.fn(),
  });
  latest = hook;
  return null;
}

const rendered: ReactTestRenderer[] = [];

async function mount(props: ProbeProps) {
  const resolvedProps = {
    ...props,
    jobId: "jobId" in props ? props.jobId : "job-1",
  };
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<Probe {...resolvedProps} />);
  });
  rendered.push(renderer);
  return renderer;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.clearAllMocks();
  let keyN = 0;
  keyMock.mockImplementation(() => `key-${++keyN}`);
  apiJobOfMock.mockImplementation((detail: Record<string, unknown>) => {
    const {
      technician: _t,
      customer: _c,
      activityLog: _a,
      attachments: _at,
      ...row
    } = detail;
    return row;
  });
  latest = null;
  latestDetail = null;
});

afterEach(() => {
  act(() => {
    while (rendered.length) rendered.pop()!.unmount();
  });
});

describe("useWorkflowAdvance — routing and guards", () => {
  it("does nothing without a jobId", async () => {
    await mount({ jobId: undefined, initialDetail: makeDetail() });
    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(advanceMock).not.toHaveBeenCalled();
    expect(latest!.pendingStep).toBeNull();
  });

  it("a signature step routes to the signature screen with thenRequiresLocation, never POSTing", async () => {
    const onCaptureSignature = jest.fn();
    await mount({
      initialDetail: makeDetail(),
      onCaptureSignature,
    });
    await act(async () => {
      await latest!.advance("sign_step");
      await latest!.advance("sign_only");
    });
    expect(advanceMock).not.toHaveBeenCalled();
    expect(logEventMock).not.toHaveBeenCalled();
    expect(onCaptureSignature).toHaveBeenNthCalledWith(1, "sign_step", {
      thenRequiresLocation: true,
    });
    expect(onCaptureSignature).toHaveBeenNthCalledWith(2, "sign_only", {
      thenRequiresLocation: false,
    });
  });

  it("a location step (not signature) routes to location capture, never POSTing", async () => {
    const onCaptureLocation = jest.fn();
    await mount({ initialDetail: makeDetail(), onCaptureLocation });
    await act(async () => {
      await latest!.advance("locate");
    });
    expect(onCaptureLocation).toHaveBeenCalledWith("locate");
    expect(advanceMock).not.toHaveBeenCalled();
  });

  it("a step with neither requirement posts; pendingStep is set during the request", async () => {
    const d = deferred<ReturnType<typeof jobRow>>();
    advanceMock.mockReturnValueOnce(d.promise);
    await mount({ initialDetail: makeDetail() });
    let pending!: Promise<void>;
    act(() => {
      pending = latest!.advance("on_my_way");
    });
    expect(latest!.pendingStep).toBe("on_my_way");
    await act(async () => {
      d.resolve(jobRow());
      await pending;
    });
    expect(latest!.pendingStep).toBeNull();
    expect(advanceMock).toHaveBeenCalledWith("job-1", "on_my_way", "key-1");
  });

  it("a second advance inside the pending window is ignored (double-tap guard)", async () => {
    const d = deferred<ReturnType<typeof jobRow>>();
    advanceMock.mockReturnValueOnce(d.promise);
    await mount({ initialDetail: makeDetail() });
    let first!: Promise<void>;
    let second!: Promise<void>;
    await act(async () => {
      first = latest!.advance("on_my_way");
      second = latest!.advance("arrived");
    });
    expect(advanceMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      d.resolve(jobRow());
      await first;
      await second;
    });
    // After settling the guard is released.
    advanceMock.mockResolvedValueOnce(jobRow());
    await act(async () => {
      await latest!.advance("arrived");
    });
    expect(advanceMock).toHaveBeenCalledTimes(2);
  });
});

describe("useWorkflowAdvance — success path", () => {
  it("mints a key, merges the response, updates both stores, logs, refetches, and clears the key", async () => {
    const load = jest.fn().mockResolvedValue(undefined);
    const detailGenRef = { current: 4 };
    const response = jobRow();
    advanceMock.mockResolvedValueOnce(response);
    await mount({
      initialDetail: makeDetail(),
      load,
      detailGenRef,
    });

    await act(async () => {
      await latest!.advance("on_my_way");
    });

    expect(advanceMock).toHaveBeenCalledWith("job-1", "on_my_way", "key-1");
    expect(detailGenRef.current).toBe(5);
    expect(logEventMock).toHaveBeenCalledWith("job_step_completed", {
      step: "on_my_way",
    });
    // mergeJobIntoDetail kept the full profiles while applying the row update.
    expect(latestDetail!.status).toBe("in_progress");
    expect(latestDetail!.technician.name).toBe("Anil");
    expect(upsertTechnicianJobMock).toHaveBeenCalledWith(response);
    expect(upsertJobMock).toHaveBeenCalledWith(response);
    expect(load).toHaveBeenCalledWith(false);
    expect(latest!.actionError).toBeNull();
    expect(latest!.pendingStep).toBeNull();

    // Success clears the key: the next action mints a new one.
    advanceMock.mockResolvedValueOnce(response);
    await act(async () => {
      await latest!.advance("arrived");
    });
    expect(advanceMock.mock.calls[1][2]).toBe("key-2");
  });

  it("a null detail still upserts the returned row (merge is a no-op on null)", async () => {
    const load = jest.fn().mockResolvedValue(undefined);
    const response = jobRow();
    advanceMock.mockResolvedValueOnce(response);
    await mount({ initialDetail: null, load });
    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(latestDetail).toBeNull();
    expect(upsertTechnicianJobMock).toHaveBeenCalledWith(response);
    expect(upsertJobMock).toHaveBeenCalledWith(response);
    expect(load).toHaveBeenCalledWith(false);
  });
});

describe("useWorkflowAdvance — failure branches", () => {
  it("offline keeps the idempotency key for the retry; any server response clears it", async () => {
    const offline: ApiError = {
      status: 0,
      code: "NETWORK_ERROR",
      message: "No connection",
    };
    advanceMock
      .mockRejectedValueOnce(offline)
      .mockRejectedValueOnce({
        status: 500,
        code: "SERVER_ERROR",
        message: "Server failed",
      } as ApiError)
      .mockResolvedValueOnce(jobRow());
    await mount({ initialDetail: makeDetail() });

    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(latest!.actionError).toBe("No connection");
    expect(latest!.pendingStep).toBeNull();
    expect(advanceMock.mock.calls[0][2]).toBe("key-1");

    // Offline retry reuses the SAME key.
    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(latest!.actionError).toBe("Server failed");
    expect(advanceMock.mock.calls[1][2]).toBe("key-1");

    // The server response cleared the key: the next retry mints a new one.
    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(advanceMock.mock.calls[2][2]).toBe("key-2");
    expect(latest!.actionError).toBeNull();
  });

  it("a non-ApiError-shaped failure surfaces the shared fallback copy", async () => {
    advanceMock.mockRejectedValueOnce(new Error("raw crash"));
    await mount({ initialDetail: makeDetail() });
    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(latest!.actionError).toBe(FALLBACK_ERROR_MESSAGE);
  });

  it("422 with a known currentStep reconciles locally and in the stores, no error copy", async () => {
    const load = jest.fn().mockResolvedValue(undefined);
    const detailGenRef = { current: 0 };
    const detail = makeDetail({ currentStep: "on_my_way" });
    advanceMock.mockRejectedValueOnce({
      status: 422,
      code: "INVALID_WORKFLOW_STEP",
      message: "step race",
      details: { currentStep: "arrived" },
    } as ApiError);
    await mount({ initialDetail: detail, load, detailGenRef });

    await act(async () => {
      await latest!.advance("on_my_way");
    });

    expect(latest!.actionError).toBeNull();
    expect(detailGenRef.current).toBe(1);
    expect(latestDetail!.currentStep).toBe("arrived");
    expect(apiJobOfMock).toHaveBeenCalledWith(detail);
    expect(upsertTechnicianJobMock).toHaveBeenCalledWith(
      expect.objectContaining({ currentStep: "arrived" })
    );
    expect(upsertJobMock).toHaveBeenCalledWith(
      expect.objectContaining({ currentStep: "arrived" })
    );
    expect(load).toHaveBeenCalledWith(false);
    expect(logEventMock).not.toHaveBeenCalled();
  });

  it("422 with a null currentStep and no open detail reconciles without store upserts", async () => {
    const load = jest.fn().mockResolvedValue(undefined);
    const detailGenRef = { current: 0 };
    advanceMock.mockRejectedValueOnce({
      status: 422,
      code: "INVALID_WORKFLOW_STEP",
      message: "fresh job race",
      details: { currentStep: null },
    } as ApiError);
    await mount({ initialDetail: null, load, detailGenRef });

    await act(async () => {
      await latest!.advance("on_my_way");
    });

    expect(detailGenRef.current).toBe(1);
    expect(upsertTechnicianJobMock).not.toHaveBeenCalled();
    expect(upsertJobMock).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledWith(false);
    expect(latest!.actionError).toBeNull();
  });

  it("422 with an out-of-vocabulary currentStep falls back to a silent refetch", async () => {
    const load = jest.fn().mockResolvedValue(undefined);
    const setDetailSpy = jest.fn();
    const detailGenRef = { current: 2 };
    advanceMock.mockRejectedValueOnce({
      status: 422,
      code: "INVALID_WORKFLOW_STEP",
      message: "unknown step",
      details: { currentStep: "ghost_step" },
    } as ApiError);
    await mount({
      initialDetail: makeDetail(),
      load,
      detailGenRef,
      setDetailSpy,
    });

    await act(async () => {
      await latest!.advance("on_my_way");
    });

    expect(setDetailSpy).not.toHaveBeenCalled();
    expect(upsertTechnicianJobMock).not.toHaveBeenCalled();
    expect(detailGenRef.current).toBe(2);
    expect(load).toHaveBeenCalledWith(false);
    expect(latest!.actionError).toBeNull();
  });

  it("422 with no currentStep body refetches silently (reconcileRefresh)", async () => {
    const load = jest.fn().mockResolvedValue(undefined);
    const setDetailSpy = jest.fn();
    advanceMock.mockRejectedValueOnce({
      status: 422,
      code: "INVALID_WORKFLOW_STEP",
      message: "race without body",
      details: {},
    } as ApiError);
    await mount({ initialDetail: makeDetail(), load, setDetailSpy });

    await act(async () => {
      await latest!.advance("on_my_way");
    });

    expect(setDetailSpy).not.toHaveBeenCalled();
    expect(upsertTechnicianJobMock).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledWith(false);
    expect(latest!.actionError).toBeNull();
  });

  it("409 locked shows the fixed copy only after the full refetch lands", async () => {
    const loadDeferred = deferred<void>();
    const load = jest.fn().mockReturnValue(loadDeferred.promise);
    advanceMock.mockRejectedValueOnce({
      status: 409,
      code: "JOB_NOT_MODIFIABLE",
      message: "raw backend message",
    } as ApiError);
    await mount({ initialDetail: makeDetail(), load });

    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(load).toHaveBeenCalledWith(false);
    // The copy is set only AFTER the refetch resolves (fresh truth clears it).
    expect(latest!.actionError).toBeNull();

    await act(async () => {
      loadDeferred.resolve();
      await Promise.resolve();
    });
    expect(latest!.actionError).toBe(JOB_LOCKED_MESSAGE);
  });

  it("403 unassigned routes to the screen's unassigned handler with the error", async () => {
    const onUnassigned = jest.fn();
    const load = jest.fn().mockResolvedValue(undefined);
    const err = {
      status: 403,
      code: "JOB_NOT_ASSIGNED",
      message: "Forbidden",
    } as ApiError;
    advanceMock.mockRejectedValueOnce(err);
    await mount({ initialDetail: makeDetail(), onUnassigned, load });

    await act(async () => {
      await latest!.advance("on_my_way");
    });

    expect(onUnassigned).toHaveBeenCalledWith(err);
    expect(latest!.actionError).toBeNull();
    expect(load).not.toHaveBeenCalled();
    expect(latest!.pendingStep).toBeNull();
  });

  it("clearActionError clears the inline error", async () => {
    advanceMock.mockRejectedValueOnce({
      status: 0,
      code: "NETWORK_ERROR",
      message: "No connection",
    } as ApiError);
    await mount({ initialDetail: makeDetail() });
    await act(async () => {
      await latest!.advance("on_my_way");
    });
    expect(latest!.actionError).toBe("No connection");
    act(() => {
      latest!.clearActionError();
    });
    expect(latest!.actionError).toBeNull();
  });
});

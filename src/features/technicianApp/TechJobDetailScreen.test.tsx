/**
 * TechJobDetailScreen — uncovered state-machine branches: in-flight abort on
 * unmount, refresh failure keeping content, chained-load ordering, a stale
 * refresh dropped after a local advance, decide-pending failure/race/latch
 * paths and the reject sheet wiring, rejection-reason note, urgent badge,
 * recapture/location navigation guards, missing-jobId + no-back-stack exits,
 * and the leaving-Today refetch only after a 403.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { AccessibilityInfo, Alert, ScrollView, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockCanGoBack = jest.fn(() => true);
let mockRouteParams: { jobId?: string } | undefined = { jobId: "j-1" };
const navListeners: Record<string, () => void> = {};

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({
    goBack: mockGoBack,
    canGoBack: mockCanGoBack,
    navigate: mockNavigate,
    addListener: (event: string, cb: () => void) => {
      navListeners[event] = cb;
      return jest.fn();
    },
  }),
  useRoute: () => ({ params: mockRouteParams }),
  useFocusEffect: () => {},
}));

jest.mock("../../services", () => ({
  jobService: {
    getById: jest.fn(),
    advanceWorkflow: jest.fn(),
    decidePending: jest.fn(),
  },
  mergeJobIntoDetail: jest.requireActual("../../services/jobDetailMerge")
    .mergeJobIntoDetail,
}));
jest.mock("../../utils/idempotency", () => ({
  generateIdempotencyKey: jest.fn(() => "key-1"),
}));
jest.mock("../profile", () => ({
  formatPhone: () => "+91 90000 00000",
}));
let mockMyId: string | null = null;
jest.mock("../profile/useMyProfile", () => ({
  useMyProfileSnapshot: () => (mockMyId == null ? null : { id: mockMyId }),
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
  loadToday: jest.fn(),
}));
jest.mock("../jobs/useJobs", () => ({ upsertJob: jest.fn() }));

let mockLastPhotoProps: {
  photos: Array<{ id: string }>;
  readOnly: boolean;
} | null = null;
jest.mock("./components/PhotoSection", () => ({
  PhotoSection: (props: {
    photos: Array<{ id: string }>;
    readOnly: boolean;
  }) => {
    mockLastPhotoProps = props;
    return null;
  },
}));

let mockLastRejectProps: {
  visible: boolean;
  jobNumber: string | null;
  employeeName: string | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
} | null = null;
jest.mock("../jobDetail/components/RejectJobSheet", () => ({
  RejectJobSheet: (props: {
    visible: boolean;
    jobNumber: string | null;
    employeeName: string | null;
    submitting: boolean;
    onClose: () => void;
    onConfirm: (reason: string) => void;
  }) => {
    mockLastRejectProps = props;
    return null;
  },
}));

import TechJobDetailScreen from "./TechJobDetailScreen";
import { WorkflowActionBar } from "./components/WorkflowActionBar";
import { jobService, type ApiJob, type JobDetail } from "../../services";
import { loadToday, upsertTechnicianJob } from "./useTechnicianJobs";
import { upsertJob } from "../jobs/useJobs";
import { Button } from "../../components/ui";

const getById = jobService.getById as jest.Mock;
const advanceWorkflow = jobService.advanceWorkflow as jest.Mock;
const decidePending = jobService.decidePending as jest.Mock;
const loadTodayMock = loadToday as jest.Mock;
const upsertTechMock = upsertTechnicianJob as jest.Mock;
const upsertJobMock = upsertJob as jest.Mock;

const defaultTemplate = {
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
      key: "in_progress",
      label: "Start work",
      requiresPhoto: false,
      requiresSignature: false,
      requiresLocation: false,
      setsStatus: "in_progress",
      advancesOn: null,
    },
    {
      key: "photos_uploaded",
      label: "Upload photos",
      requiresPhoto: true,
      requiresSignature: false,
      requiresLocation: false,
      setsStatus: null,
      advancesOn: "photo_confirm",
    },
    {
      key: "signature_captured",
      label: "Capture signature",
      requiresPhoto: false,
      requiresSignature: true,
      requiresLocation: false,
      setsStatus: null,
      advancesOn: null,
    },
    {
      key: "completed",
      label: "Mark complete",
      requiresPhoto: false,
      requiresSignature: false,
      requiresLocation: false,
      setsStatus: "completed",
      advancesOn: null,
    },
  ],
};

function makeDetail(overrides: Partial<JobDetail> = {}): JobDetail {
  let currentStepIndex: number | null = overrides.currentStepIndex ?? null;
  if (overrides.currentStep && overrides.currentStepIndex === undefined) {
    const found = defaultTemplate.steps.findIndex(
      (s) => s.key === overrides.currentStep
    );
    currentStepIndex = found >= 0 ? found : null;
  }
  return {
    id: "j-1",
    jobNumber: "JB-2026-0007",
    tenantId: "t1",
    customerId: "c-1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar",
    skill: { id: "s-1", name: "plumbing" },
    scheduledStart: "2026-09-04T10:00:00Z",
    scheduledEnd: "2026-09-04T11:00:00Z",
    status: "scheduled",
    completedAt: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: true,
    requireCompletionSignature: true,
    description: "Leaking tap",
    notesForTechnician: "Gate code 1234",
    createdAt: "2026-09-01T09:00:00Z",
    updatedAt: "2026-09-01T09:00:00Z",
    workflowTemplate: defaultTemplate,
    currentStepIndex: currentStepIndex ?? null,
    technician: {
      id: "tech-1",
      name: "Anil",
      countryCode: "+91",
      phoneNumber: "9000000001",
      skills: [],
    },
    customer: {
      id: "c-1",
      name: "Ravi Kumar",
      countryCode: "+91",
      phoneNumber: "9000000002",
      address: "12 Anna Nagar",
      city: "Chennai",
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

function listRow(): ApiJob {
  return {
    id: "j-1",
    jobNumber: "JB-2026-0007",
    tenantId: "t1",
    customerId: "c-1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar",
    skill: { id: "s-1", name: "plumbing" },
    scheduledStart: "2026-09-04T10:00:00Z",
    scheduledEnd: "2026-09-04T11:00:00Z",
    status: "scheduled",
    completedAt: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: true,
    requireCompletionSignature: true,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-09-01T09:00:00Z",
    updatedAt: "2026-09-01T09:00:00Z",
  };
}

const SAFE_METRICS = {
  insets: { top: 0, bottom: 34, left: 0, right: 0 },
  frame: { x: 0, y: 0, width: 0, height: 0 },
};

const rendered: ReactTestRenderer.ReactTestRenderer[] = [];

async function mountScreen(): Promise<ReactTestRenderer.ReactTestRenderer> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <TechJobDetailScreen />
      </SafeAreaProvider>
    );
  });
  rendered.push(renderer);
  return renderer;
}

function renderedText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => c != null)
            .map(String)
            .join(" ")
        : String(node.props.children)
    )
    .join("\n");
}

function advancePressable(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root
    .findAllByProps({ testID: "workflow-advance-button" })
    .filter((n) => typeof n.props.onPress === "function");
}

function buttonByText(
  renderer: ReactTestRenderer.ReactTestRenderer,
  label: string
) {
  return renderer.root
    .findAllByType(Button)
    .filter((b) => String(b.props.children) === label);
}

const flush = async (ticks = 10) => {
  await act(async () => {
    for (let i = 0; i < ticks; i++) await Promise.resolve();
  });
};

let warnSpy: jest.SpyInstance;
let alertSpy: jest.SpyInstance;
let announceSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockRouteParams = { jobId: "j-1" };
  mockCanGoBack.mockReturnValue(true);
  mockMyId = null;
  mockLastPhotoProps = null;
  mockLastRejectProps = null;
  Object.keys(navListeners).forEach((k) => delete navListeners[k]);
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  announceSpy = jest
    .spyOn(AccessibilityInfo, "announceForAccessibility")
    .mockImplementation(() => {});
  getById.mockReset();
  advanceWorkflow.mockReset();
  decidePending.mockReset();
  loadTodayMock.mockReset();
  upsertTechMock.mockReset();
  upsertJobMock.mockReset();
});

afterEach(() => {
  act(() => {
    while (rendered.length) rendered.pop()!.unmount();
  });
  warnSpy.mockRestore();
  alertSpy.mockRestore();
  announceSpy.mockRestore();
});

describe("TechJobDetailScreen — route guard, back and unmount", () => {
  it("a missing jobId renders nothing and leaves via goBack", async () => {
    mockRouteParams = {};
    await mountScreen();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("a missing jobId with no back stack resets to TechnicianTabs", async () => {
    mockRouteParams = undefined;
    mockCanGoBack.mockReturnValue(false);
    await mountScreen();
    expect(mockNavigate).toHaveBeenCalledWith("TechnicianTabs");
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it("header back falls back to TechnicianTabs when the stack cannot go back", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    mockCanGoBack.mockReturnValue(false);
    const renderer = await mountScreen();
    const back = renderer.root
      .findAllByProps({ label: "Go back" })
      .find((n) => typeof n.props.onPress === "function");
    await act(async () => {
      back!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("TechnicianTabs");
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it("header back calls goBack when the stack can go back", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    const renderer = await mountScreen();
    const back = renderer.root
      .findAllByProps({ label: "Go back" })
      .find((n) => typeof n.props.onPress === "function");
    await act(async () => {
      back!.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("unmounting aborts the in-flight detail request", async () => {
    let signal: AbortSignal | undefined;
    getById.mockImplementationOnce((_id: string, sig: AbortSignal) => {
      signal = sig;
      return new Promise(() => {});
    });
    const renderer = await mountScreen();
    expect(signal).toBeDefined();
    expect(signal!.aborted).toBe(false);
    await act(async () => {
      renderer.unmount();
    });
    expect(signal!.aborted).toBe(true);
  });
});

describe("TechJobDetailScreen — load ordering and refresh", () => {
  it("a failed refresh keeps the loaded detail on screen and only warns", async () => {
    getById
      .mockResolvedValueOnce(makeDetail())
      .mockRejectedValueOnce(
        Object.assign(new Error("Refresh blew up"), { status: 500 })
      );
    const renderer = await mountScreen();
    await act(async () => {
      renderer.root
        .findByType(ScrollView)
        .props.refreshControl.props.onRefresh();
    });
    await flush();
    const text = renderedText(renderer);
    expect(text).toContain("Progress");
    expect(text).toContain("Ravi Kumar");
    expect(text).not.toContain("Refresh blew up");
    expect(getById).toHaveBeenCalledTimes(2);
    expect(warnSpy).toHaveBeenCalledWith(
      "[TechJobDetail] refresh failed →",
      expect.anything()
    );
  });

  it("only the first queued refresh proceeds when several overlap the in-flight load", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    let resolveFirst!: (value: JobDetail) => void;
    getById.mockImplementationOnce(
      () =>
        new Promise<JobDetail>((resolve) => {
          resolveFirst = resolve;
        })
    );
    getById.mockResolvedValueOnce(makeDetail({ jobNumber: "JB-QUEUED" }));
    const renderer = await mountScreen();
    const refresh = () =>
      renderer.root
        .findByType(ScrollView)
        .props.refreshControl.props.onRefresh();
    act(() => {
      refresh();
      refresh();
      refresh();
    });
    expect(getById).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveFirst(makeDetail({ jobNumber: "JB-FIRST" }));
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(getById).toHaveBeenCalledTimes(3);
    expect(renderedText(renderer)).toContain("JB-QUEUED");
  });

  it("unmounting while a queued refresh waits stops it from starting a new request", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    let resolveFirst!: (value: JobDetail) => void;
    getById.mockImplementationOnce(
      () =>
        new Promise<JobDetail>((resolve) => {
          resolveFirst = resolve;
        })
    );
    const renderer = await mountScreen();
    const refresh = () =>
      renderer.root
        .findByType(ScrollView)
        .props.refreshControl.props.onRefresh();
    act(() => {
      refresh();
      refresh(); // queued behind the first
    });
    expect(getById).toHaveBeenCalledTimes(2);
    await act(async () => {
      renderer.unmount();
    });
    rendered.pop();
    await act(async () => {
      resolveFirst(makeDetail());
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
    expect(getById).toHaveBeenCalledTimes(2);
  });

  it("a stale refresh response cannot revert a local advance that landed while it was away", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    let resolveRefresh!: (value: JobDetail) => void;
    getById.mockImplementationOnce(
      () =>
        new Promise<JobDetail>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    // The queued post-advance resync stays pending: the assertion window is
    // the advanced state before newer server truth lands.
    getById.mockImplementationOnce(() => new Promise<JobDetail>(() => {}));
    advanceWorkflow.mockResolvedValueOnce({
      ...listRow(),
      status: "in_progress",
      currentStep: "on_my_way",
    });
    const renderer = await mountScreen();
    expect(upsertTechMock).toHaveBeenCalledTimes(1);
    expect(upsertJobMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      renderer.root
        .findByType(ScrollView)
        .props.refreshControl.props.onRefresh();
    });
    expect(getById).toHaveBeenCalledTimes(2);

    await act(async () => {
      advancePressable(renderer)[0].props.onPress();
    });
    await flush();
    expect(advanceWorkflow).toHaveBeenCalledTimes(1);
    expect(renderedText(renderer)).toContain("In Progress");
    expect(upsertTechMock).toHaveBeenCalledTimes(2);
    expect(upsertJobMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh(makeDetail({ status: "scheduled", currentStep: null }));
      for (let i = 0; i < 15; i++) await Promise.resolve();
    });
    // The stale "scheduled" refresh was dropped; the queued resync started
    // its own request (still pending), so the advanced state stays on screen.
    expect(getById).toHaveBeenCalledTimes(3);
    expect(renderedText(renderer)).toContain("In Progress");
    expect(renderedText(renderer)).not.toContain("Scheduled");
    expect(upsertTechMock).toHaveBeenCalledTimes(2);
    expect(upsertJobMock).toHaveBeenCalledTimes(2);
  });

  it("beforeRemove does not refetch Today unless a 403 was seen", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    await mountScreen();
    act(() => {
      navListeners.beforeRemove?.();
    });
    expect(loadTodayMock).not.toHaveBeenCalled();
  });
});

describe("TechJobDetailScreen — decision bar", () => {
  const pendingDetail = () =>
    makeDetail({
      status: "pending_approval",
      currentStep: null,
      decision: { canDecide: true, reason: null },
    });

  it("JOB_NOT_PENDING closes the reject sheet and reloads instead of shouting", async () => {
    getById
      .mockResolvedValueOnce(pendingDetail())
      .mockResolvedValueOnce(makeDetail({ status: "scheduled" }));
    decidePending.mockRejectedValueOnce({
      status: 409,
      code: "JOB_NOT_PENDING",
      message: "Already decided",
    });
    const renderer = await mountScreen();
    await act(async () => {
      buttonByText(renderer, "Decline")[0].props.onPress();
    });
    expect(mockLastRejectProps!.visible).toBe(true);
    await act(async () => {
      mockLastRejectProps!.onConfirm("Too far");
    });
    await flush();
    expect(decidePending).toHaveBeenCalledWith("j-1", "reject", "Too far");
    expect(mockLastRejectProps!.visible).toBe(false);
    expect(getById).toHaveBeenCalledTimes(2);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("a decision failure alerts with the server message, then the fallback copy", async () => {
    getById.mockResolvedValue(pendingDetail());
    decidePending
      .mockRejectedValueOnce({
        status: 500,
        code: "SERVER_ERROR",
        message: "Save failed",
      })
      .mockRejectedValueOnce({
        status: 500,
        code: "SERVER_ERROR",
        message: "",
      });
    const renderer = await mountScreen();
    await act(async () => {
      buttonByText(renderer, "Approve")[0].props.onPress();
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "Couldn't save the decision",
      "Save failed"
    );
    await act(async () => {
      buttonByText(renderer, "Approve")[0].props.onPress();
    });
    expect(alertSpy).toHaveBeenLastCalledWith(
      "Couldn't save the decision",
      "Please try again."
    );
    // Unlocked after failure.
    expect(buttonByText(renderer, "Approve")[0].props.disabled).toBe(false);
  });

  it("double-tapping Approve sends only one decision", async () => {
    getById.mockResolvedValue(pendingDetail());
    let resolveDecision!: (value: unknown) => void;
    decidePending.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDecision = resolve;
        })
    );
    getById.mockResolvedValueOnce(pendingDetail());
    const renderer = await mountScreen();
    await act(async () => {
      const approve = buttonByText(renderer, "Approve")[0];
      approve.props.onPress();
      approve.props.onPress();
    });
    expect(decidePending).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolveDecision({ ...pendingDetail(), status: "scheduled" });
    });
  });

  it("unmounting while a decision is in flight announces and reloads nothing", async () => {
    getById.mockResolvedValue(pendingDetail());
    let resolveDecision!: (value: unknown) => void;
    decidePending.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDecision = resolve;
        })
    );
    const renderer = await mountScreen();
    await act(async () => {
      buttonByText(renderer, "Approve")[0].props.onPress();
    });
    await act(async () => {
      renderer.unmount();
    });
    rendered.pop();
    await act(async () => {
      resolveDecision({ ...pendingDetail(), status: "scheduled" });
    });
    expect(announceSpy).not.toHaveBeenCalled();
    expect(getById).toHaveBeenCalledTimes(1);
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("the reject sheet opens, closes, and passes reason || undefined to the decision", async () => {
    getById.mockResolvedValue(pendingDetail());
    decidePending.mockResolvedValue({
      ...pendingDetail(),
      status: "rejected",
    });
    const renderer = await mountScreen();
    const decline = buttonByText(renderer, "Decline");
    await act(async () => {
      decline[0].props.onPress();
    });
    expect(mockLastRejectProps!.visible).toBe(true);
    expect(mockLastRejectProps!.jobNumber).toBe("JB-2026-0007");
    expect(mockLastRejectProps!.employeeName).toBe("Anil");

    act(() => {
      mockLastRejectProps!.onClose();
    });
    expect(mockLastRejectProps!.visible).toBe(false);

    await act(async () => {
      decline[0].props.onPress();
    });
    await act(async () => {
      mockLastRejectProps!.onConfirm("Too far");
    });
    expect(decidePending).toHaveBeenLastCalledWith("j-1", "reject", "Too far");

    await act(async () => {
      decline[0].props.onPress();
    });
    await act(async () => {
      mockLastRejectProps!.onConfirm("");
    });
    expect(decidePending).toHaveBeenLastCalledWith("j-1", "reject", undefined);
  });

  it("a pending job without an employee name passes null to the reject sheet", async () => {
    getById.mockResolvedValue(
      makeDetail({
        status: "pending_approval",
        currentStep: null,
        decision: { canDecide: true, reason: null },
        technician: undefined as never,
      })
    );
    const renderer = await mountScreen();
    await act(async () => {
      buttonByText(renderer, "Decline")[0].props.onPress();
    });
    expect(mockLastRejectProps!.employeeName).toBeNull();
  });
});

describe("TechJobDetailScreen — header, notes and navigation guards", () => {
  it("shows the urgent badge and the owner's rejection reason note", async () => {
    getById.mockResolvedValueOnce(
      makeDetail({
        status: "rejected",
        priority: "urgent",
        rejectionReason: "Too far from the office",
      } as Partial<JobDetail>)
    );
    const renderer = await mountScreen();
    const text = renderedText(renderer);
    expect(text).toContain("Urgent");
    expect(text).toContain("Rejected");
    expect(text).toContain("Owner's reason");
    expect(text).toContain("Too far from the office");
  });

  it("a rejected job without a reason still shows the badge but no note", async () => {
    getById.mockResolvedValueOnce(
      makeDetail({ status: "rejected" } as Partial<JobDetail>)
    );
    const renderer = await mountScreen();
    const text = renderedText(renderer);
    expect(text).toContain("Rejected");
    expect(text).not.toContain("Owner's reason");
  });

  it("the captured signature's Re-capture button opens Signature with the template step", async () => {
    getById.mockResolvedValueOnce(
      makeDetail({
        status: "in_progress",
        attachments: [
          {
            id: "sig-1",
            type: "signature",
            url: "https://r2/signature",
            createdAt: "2026-09-04T10:30:00Z",
          },
        ],
      })
    );
    const renderer = await mountScreen();
    const recapture = buttonByText(renderer, "Re-capture");
    expect(recapture).toHaveLength(1);
    await act(async () => {
      recapture[0].props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("Signature", {
      jobId: "j-1",
      stepKey: "signature_captured",
      steps: defaultTemplate.steps,
    });
  });

  it("Re-capture does nothing when the signature step has an empty key", async () => {
    const template = {
      version: 1,
      steps: [
        {
          key: "",
          label: "Sign",
          requiresPhoto: false,
          requiresSignature: true,
          requiresLocation: false,
          setsStatus: null,
          advancesOn: null,
        },
      ],
    };
    getById.mockResolvedValueOnce(
      makeDetail({
        status: "in_progress",
        workflowTemplate: template,
        attachments: [
          {
            id: "sig-1",
            type: "signature",
            url: "https://r2/signature",
            createdAt: "2026-09-04T10:30:00Z",
          },
        ],
      })
    );
    const renderer = await mountScreen();
    const recapture = buttonByText(renderer, "Re-capture");
    await act(async () => {
      recapture[0].props.onPress();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("a location-required step navigates to LocationCapture and never POSTs", async () => {
    const template = {
      version: 1,
      steps: [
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
    getById.mockResolvedValueOnce(makeDetail({ workflowTemplate: template }));
    const renderer = await mountScreen();
    expect(advancePressable(renderer).length).toBeGreaterThan(0);
    await act(async () => {
      advancePressable(renderer)[0].props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("LocationCapture", {
      jobId: "j-1",
      stepKey: "locate",
    });
    expect(advanceWorkflow).not.toHaveBeenCalled();
  });

  it("empty-key location and signature steps never navigate or POST", async () => {
    const locTemplate = {
      version: 1,
      steps: [
        {
          key: "",
          label: "Verify location",
          requiresPhoto: false,
          requiresSignature: false,
          requiresLocation: true,
          setsStatus: null,
          advancesOn: null,
        },
      ],
    };
    getById.mockResolvedValueOnce(
      makeDetail({ workflowTemplate: locTemplate })
    );
    const locRenderer = await mountScreen();
    await act(async () => {
      advancePressable(locRenderer)[0].props.onPress();
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    mockNavigate.mockClear();
    const sigTemplate = {
      version: 1,
      steps: [
        {
          key: "",
          label: "Sign",
          requiresPhoto: false,
          requiresSignature: true,
          requiresLocation: false,
          setsStatus: null,
          advancesOn: null,
        },
      ],
    };
    getById.mockResolvedValueOnce(
      makeDetail({ workflowTemplate: sigTemplate })
    );
    const sigRenderer = await mountScreen();
    await act(async () => {
      advancePressable(sigRenderer)[0].props.onPress();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(advanceWorkflow).not.toHaveBeenCalled();
  });

  it("a 403 on advance switches to the unassigned view and leaving refetches Today", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    advanceWorkflow.mockRejectedValueOnce({
      status: 403,
      code: "JOB_NOT_ASSIGNED",
      message: "Forbidden",
    });
    const renderer = await mountScreen();
    await act(async () => {
      advancePressable(renderer)[0].props.onPress();
    });
    await flush();
    const text = renderedText(renderer);
    expect(text).toContain("This job is no longer assigned to you");
    expect(text).not.toContain("Progress");
    expect(loadTodayMock).not.toHaveBeenCalled();

    act(() => {
      navListeners.beforeRemove?.();
    });
    expect(loadTodayMock).toHaveBeenCalledWith({ force: true });
  });

  it("a manager who created the job still gets the workflow bar", async () => {
    mockMyId = "mgr-1";
    getById.mockResolvedValueOnce(
      makeDetail({
        status: "scheduled",
        technicianId: "tech-1",
        createdBy: "mgr-1",
      } as Partial<JobDetail>)
    );
    const renderer = await mountScreen();
    expect(
      renderer.root.findAllByType(WorkflowActionBar).length
    ).toBeGreaterThan(0);
    expect(mockLastPhotoProps!.readOnly).toBe(false);
  });
});

/**
 * JobDetailScreen — behavior beyond the root suite's fixtures:
 *
 *  - a deep link with no jobId leaves immediately (or pops when there is a
 *    back stack) and never fetches;
 *  - Retry re-runs a failed initial load and restores the detail;
 *  - copy-phone ignores a blank half, copies the raw countries+number and
 *    resets "Copied" after 2s (including a second copy restarting the timer);
 *  - Call / Directions hand off exact arguments; employee Directions is
 *    gated on a captured step fix and enabled by one;
 *  - edit open/close/save wiring, non-admin manager reject sheet wiring, the
 *    cancel dialog's Keep action, rejected reason card, and hidden workflow
 *    for pending/rejected jobs.
 */
let mockRouteParams: Record<string, unknown> | undefined = { jobId: "j-1" };
let mockCanGoBack = true;
let mockCanWrite = true;
let mockProfile: { technicians: Array<Record<string, unknown>> } | null = {
  technicians: [],
};

const mockGoBack = jest.fn();
const mockNavigate = jest.fn();
const mockLoadMyProfile = jest.fn((..._args: unknown[]) => Promise.resolve());
const mockRemoveApprovalQueueItem = jest.fn();
const mockOpenTel = jest.fn();
const mockOpenMaps = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({
    goBack: mockGoBack,
    canGoBack: jest.fn(() => mockCanGoBack),
    navigate: mockNavigate,
  }),
  useRoute: () => ({ params: mockRouteParams }),
}));

jest.mock("../auth", () => ({
  useCanWrite: () => mockCanWrite,
}));

jest.mock("../profile", () => ({
  useMyProfile: () => ({ profile: mockProfile }),
  loadMyProfile: (...args: unknown[]) => mockLoadMyProfile(...args),
  formatPhone: (person: {
    countryCode?: string | null;
    phoneNumber?: string | null;
  }) => `${person?.countryCode ?? ""} ${person?.phoneNumber ?? ""}`.trim(),
}));

jest.mock("../../services", () => ({
  jobService: {
    getById: jest.fn(),
    update: jest.fn(),
    decidePending: jest.fn(),
  },
  mergeJobIntoDetail: jest.requireActual("../../services/jobDetailMerge")
    .mergeJobIntoDetail,
}));

jest.mock("../jobs/useApprovalQueue", () => ({
  get removeApprovalQueueItem() {
    return mockRemoveApprovalQueueItem;
  },
}));
jest.mock("../jobs", () => ({
  upsertJob: jest.fn(),
}));

jest.mock("../../utils", () => ({
  ...jest.requireActual("../../utils"),
  openTel: (...args: unknown[]) => mockOpenTel(...args),
  openMaps: (...args: unknown[]) => mockOpenMaps(...args),
}));

import React from "react";
import {
  act,
  create,
  type ReactTestRenderer as Renderer,
  type ReactTestRendererJSON,
} from "react-test-renderer";
import { Clipboard, RefreshControl, Text } from "react-native";
import JobDetailScreen from "./JobDetailScreen";
import { Button, ConfirmDialog, InlineError } from "../../components/ui";
import { jobService } from "../../services";
import type { ApiError, ApiJob, JobDetail } from "../../services";
import { upsertJob } from "../jobs";
import { JobActionsSection } from "./components/JobActionsSection";
import { EditJobSheet } from "./components/EditJobSheet";
import { JobHeaderCard } from "./components/JobHeaderCard";
import { RejectJobSheet } from "./components/RejectJobSheet";

const getById = jobService.getById as jest.Mock;
const update = jobService.update as jest.Mock;
const decidePending = jobService.decidePending as jest.Mock;
const upsertJobMock = upsertJob as jest.Mock;
const clipboardSet = jest.fn();

const mounted: Renderer[] = [];

function detail(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    id: "j-1",
    jobNumber: "JB-2026-0042",
    tenantId: "t1",
    customerId: "c1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar, Chennai",
    skill: { id: "skill-plumb", name: "Plumbing" },
    scheduledStart: "2026-09-04T10:00:00.000Z",
    scheduledEnd: "2026-09-04T12:00:00.000Z",
    status: "scheduled",
    currentStepIndex: null,
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    workflowTemplate: {
      version: 1,
      steps: [
        {
          key: "on_my_way",
          label: "On my way",
          advancesOn: null,
          requiresPhoto: false,
          requiresSignature: false,
          requiresLocation: false,
          setsStatus: null,
        },
      ],
    },
    description: "AC not cooling",
    notesForTechnician: "Gate code 1234",
    createdAt: "2026-09-03T09:00:00Z",
    completedAt: null,
    updatedAt: "2026-09-03T09:30:00Z",
    technician: {
      id: "tech-1",
      name: "Anil Kumar",
      countryCode: "+91",
      phoneNumber: "9000000001",
      skills: ["AC service"],
      avatarUrl: null,
    },
    customer: {
      id: "c1",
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
    activityLog: [
      {
        id: "l1",
        eventType: "job_created",
        actorId: "u1",
        metadata: null,
        createdAt: "2026-09-03T09:00:00Z",
      },
    ],
    attachments: [],
    ...overrides,
  };
}

function apiJobOf(source: JobDetail): ApiJob {
  return {
    id: source.id,
    jobNumber: source.jobNumber,
    tenantId: source.tenantId,
    customerId: source.customerId,
    technicianId: source.technicianId,
    serviceLocation: source.serviceLocation,
    skill: source.skill,
    scheduledStart: source.scheduledStart,
    scheduledEnd: source.scheduledEnd,
    status: source.status,
    currentStepIndex: source.currentStepIndex,
    currentStep: source.currentStep,
    priority: source.priority,
    requireCompletionPhoto: source.requireCompletionPhoto,
    requireCompletionSignature: source.requireCompletionSignature,
    description: source.description,
    notesForTechnician: source.notesForTechnician,
    createdAt: source.createdAt,
    completedAt: source.completedAt,
    updatedAt: source.updatedAt,
  };
}

async function mountScreen(): Promise<Renderer> {
  let renderer!: Renderer;
  await act(async () => {
    renderer = create(<JobDetailScreen />);
  });
  mounted.push(renderer);
  return renderer;
}

function button(root: Renderer["root"], label: string) {
  const match = root
    .findAllByType(Button)
    .find((node) => node.props.children === label);
  if (!match) throw new Error(`Button ${label} not found`);
  return match;
}

function copyButton(root: Renderer["root"], label: string) {
  const match = root.findAll(
    (node) =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === "function"
  )[0];
  if (!match) throw new Error(`Copy button ${label} not found`);
  return match;
}

function renderedText(renderer: Renderer): string[] {
  const out: string[] = [];
  const walk = (node: ReactTestRendererJSON | string | null) => {
    if (!node || typeof node === "string") return;
    if (node.type === "Text") {
      const direct = (node.children ?? []).filter(
        (child): child is string => typeof child === "string"
      );
      if (direct.length) out.push(direct.join(""));
    }
    (node.children ?? []).forEach((child) => {
      if (typeof child !== "string") walk(child);
    });
  };
  const json = renderer.toJSON();
  const roots = Array.isArray(json) ? json : json ? [json] : [];
  roots.forEach((root) => walk(root));
  return out;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRouteParams = { jobId: "j-1" };
  mockCanGoBack = true;
  mockCanWrite = true;
  mockProfile = { technicians: [] };
  getById.mockResolvedValue(detail());
  (Clipboard as unknown as { setString: jest.Mock }).setString = clipboardSet;
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("route and back guards", () => {
  it("returns null and resets to MainTabs when a deep link has no jobId", async () => {
    mockRouteParams = {};
    mockCanGoBack = false;
    const renderer = await mountScreen();
    expect(renderer.toJSON()).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith("MainTabs");
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(getById).not.toHaveBeenCalled();
  });

  it("pops the screen when there is a back stack and no jobId", async () => {
    mockRouteParams = {};
    mockCanGoBack = true;
    await mountScreen();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(getById).not.toHaveBeenCalled();
  });

  it("the not-found Go back button resets to MainTabs when there is no back stack", async () => {
    mockCanGoBack = false;
    getById.mockRejectedValueOnce(
      Object.assign(new Error("missing"), {
        status: 404,
        code: "RESOURCE_NOT_FOUND",
      } satisfies Partial<ApiError>)
    );
    const renderer = await mountScreen();
    await act(async () => {
      button(renderer.root, "Go back").props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("MainTabs");
  });
});

describe("loading and retry", () => {
  it("Retry re-runs the failed load and replaces the error with the detail", async () => {
    getById
      .mockRejectedValueOnce(
        Object.assign(new Error("Server down"), {
          status: 500,
          code: "SERVER_ERROR",
        } satisfies Partial<ApiError>)
      )
      .mockResolvedValueOnce(detail());
    const renderer = await mountScreen();

    expect(renderedText(renderer)).toContain("Server down");
    await act(async () => {
      button(renderer.root, "Retry").props.onPress();
    });
    expect(getById).toHaveBeenCalledTimes(2);
    expect(renderer.root.findAllByType(InlineError)).toHaveLength(0);
    expect(renderedText(renderer)).toContain("Ravi Kumar");
  });

  it("pull-to-refresh can be triggered from the detail's RefreshControl", async () => {
    const renderer = await mountScreen();
    await act(async () => {
      await renderer.root.findByType(RefreshControl).props.onRefresh();
    });
    expect(getById).toHaveBeenCalledTimes(2);
  });
});

describe("person actions and copy", () => {
  it("copies the customer phone and clears Copied after two seconds", async () => {
    jest.useFakeTimers();
    const renderer = await mountScreen();

    act(() => {
      copyButton(renderer.root, "Copy customer phone number").props.onPress();
    });
    expect(clipboardSet).toHaveBeenCalledWith("+919000000002");
    expect(renderedText(renderer)).toContain("Copied");

    // A second copy restarts the reset timer rather than stacking another one.
    act(() => {
      copyButton(renderer.root, "Copy customer phone number").props.onPress();
    });
    expect(clipboardSet).toHaveBeenCalledTimes(2);
    await act(async () => {
      jest.advanceTimersByTime(1999);
    });
    expect(renderedText(renderer)).toContain("Copied");
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(renderedText(renderer)).not.toContain("Copied");
  });

  it("copies the employee phone too", async () => {
    const renderer = await mountScreen();
    act(() => {
      copyButton(renderer.root, "Copy employee phone number").props.onPress();
    });
    expect(clipboardSet).toHaveBeenCalledWith("+919000000001");
    expect(renderedText(renderer)).toContain("Copied");
  });

  it.each([
    ["country code", { countryCode: " ", phoneNumber: "9000000002" }],
    ["phone number", { countryCode: "+91", phoneNumber: "  " }],
  ])(
    "does not copy or show feedback when the customer %s is blank",
    async (_half, phone) => {
      getById.mockResolvedValueOnce(
        detail({
          customer: {
            ...detail().customer,
            ...phone,
          },
        })
      );
      const renderer = await mountScreen();
      act(() => {
        copyButton(renderer.root, "Copy customer phone number").props.onPress();
      });
      expect(clipboardSet).not.toHaveBeenCalled();
      expect(renderedText(renderer)).not.toContain("Copied");
    }
  );

  it("Call and Directions pass the customer/employee details to the deep links", async () => {
    const renderer = await mountScreen();
    const calls = renderer.root
      .findAllByType(Button)
      .filter((b) => b.props.children === "Call");
    const directions = renderer.root
      .findAllByType(Button)
      .filter((b) => b.props.children === "Directions");
    expect(calls).toHaveLength(2);
    expect(directions).toHaveLength(2);

    act(() => {
      calls[0].props.onPress();
      calls[1].props.onPress();
      directions[0].props.onPress();
    });

    expect(mockOpenTel).toHaveBeenNthCalledWith(1, "+91", "9000000002");
    expect(mockOpenTel).toHaveBeenNthCalledWith(2, "+91", "9000000001");
    expect(mockOpenMaps).toHaveBeenNthCalledWith(
      1,
      "12 Anna Nagar",
      "Chennai",
      { latitude: null, longitude: null }
    );
  });

  it("gates employee Directions on a captured step fix and uses that fix when enabled", async () => {
    const captured = detail({
      activityLog: [
        {
          id: "l1",
          eventType: "step_arrived",
          actorId: "tech-1",
          metadata: {
            latitude: 12.9716,
            longitude: 77.5946,
            accuracy: 12,
            locationCaptured: true,
          },
          createdAt: "2026-09-03T09:30:00Z",
        },
      ],
    });
    getById.mockResolvedValueOnce(captured);
    const renderer = await mountScreen();
    const directions = renderer.root
      .findAllByType(Button)
      .filter((b) => b.props.children === "Directions");
    expect(directions[1].props.disabled).toBe(false);
    expect(renderedText(renderer).join(" ")).toContain(
      "last known location, not live tracking"
    );

    act(() => {
      directions[1].props.onPress();
    });
    expect(mockOpenMaps).toHaveBeenCalledWith("", null, {
      latitude: 12.9716,
      longitude: 77.5946,
    });
  });

  it("disables employee Directions and explains why with no captured fix", async () => {
    const renderer = await mountScreen();
    const directions = renderer.root
      .findAllByType(Button)
      .filter((b) => b.props.children === "Directions");
    expect(directions[1].props.disabled).toBe(true);
    expect(renderedText(renderer).join(" ")).toContain(
      "Directions appear once the employee's location is captured on a step."
    );
  });
});

describe("edit and cancel flows", () => {
  it("opens the edit sheet and refetches when it closes", async () => {
    const renderer = await mountScreen();
    act(() => {
      renderer.root.findByType(JobActionsSection).props.onEdit();
    });
    expect(renderer.root.findByType(EditJobSheet).props.visible).toBe(true);

    await act(async () => {
      renderer.root.findByType(EditJobSheet).props.onClose();
    });
    expect(renderer.root.findByType(EditJobSheet).props.visible).toBe(false);
    expect(getById).toHaveBeenCalledTimes(2);
  });

  it("applies a saved edit, shows the urgent badge, upserts the job and refreshes the profile counts", async () => {
    const renderer = await mountScreen();
    expect(renderer.root.findByType(JobHeaderCard).props.urgent).toBe(false);
    const saved = apiJobOf(detail({ priority: "urgent" }));
    await act(async () => {
      renderer.root.findByType(EditJobSheet).props.onSaved(saved);
    });
    expect(mockLoadMyProfile).toHaveBeenCalledWith({ force: true });
    expect(upsertJobMock).toHaveBeenCalledWith(saved);
    const header = renderer.root.findByType(JobHeaderCard);
    expect(header.props.urgent).toBe(true);
    expect(header.props.detail.priority).toBe("urgent");
    expect(renderedText(renderer)).toContain("Urgent");
    // The merge keeps the full customer/technician embeds from the detail.
    expect(renderedText(renderer)).toContain("Ravi Kumar");
  });

  it("Cancel job opens the confirm dialog and Keep job closes it without a PATCH", async () => {
    const renderer = await mountScreen();
    act(() => {
      button(renderer.root, "Cancel job").props.onPress();
    });
    const dialog = renderer.root
      .findAllByType(ConfirmDialog)
      .find((d) => d.props.visible === true);
    expect(dialog).toBeDefined();

    act(() => {
      dialog!.props.onCancel();
    });
    expect(
      renderer.root
        .findAllByType(ConfirmDialog)
        .some((d) => d.props.visible === true)
    ).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it("shows the owner's reason for a rejected job and hides the workflow card", async () => {
    getById.mockResolvedValueOnce(
      detail({
        status: "rejected",
        rejectionReason: "Already fixed by another visit",
      })
    );
    const renderer = await mountScreen();
    const text = renderedText(renderer);
    expect(text).toContain("Owner's reason");
    expect(text).toContain("Already fixed by another visit");
    expect(text).not.toContain("PROGRESS");
    expect(
      renderer.root.findAllByProps({ testID: "job-detail-actions" })
    ).toHaveLength(0);
  });
});

describe("pending approval decisions", () => {
  it("an admin's reject sheet can be dismissed before deciding", async () => {
    getById.mockResolvedValueOnce(
      detail({ status: "pending_approval", currentStepIndex: null })
    );
    const renderer = await mountScreen();
    act(() => {
      button(renderer.root, "Reject").props.onPress();
    });
    expect(renderer.root.findByType(RejectJobSheet).props.visible).toBe(true);

    act(() => {
      renderer.root.findByType(RejectJobSheet).props.onClose();
    });
    expect(renderer.root.findByType(RejectJobSheet).props.visible).toBe(false);
    expect(decidePending).not.toHaveBeenCalled();
  });

  it("a non-admin manager with canDecide sees only the reject sheet and can submit without a reason", async () => {
    mockCanWrite = false;
    getById.mockResolvedValueOnce(
      detail({
        status: "pending_approval",
        currentStepIndex: null,
        decision: { canDecide: true, reason: null },
      })
    );
    decidePending.mockResolvedValueOnce(
      apiJobOf(detail({ status: "rejected", currentStepIndex: null }))
    );
    const renderer = await mountScreen();
    expect(
      renderer.root.findAllByProps({ testID: "job-detail-actions" })
    ).toHaveLength(0);
    expect(renderer.root.findAllByType(EditJobSheet)).toHaveLength(0);

    act(() => {
      button(renderer.root, "Reject").props.onPress();
    });
    const sheet = renderer.root.findByType(RejectJobSheet);
    expect(sheet.props.visible).toBe(true);

    await act(async () => {
      sheet.props.onConfirm("");
      await Promise.resolve();
    });
    expect(decidePending).toHaveBeenCalledWith("j-1", "reject", undefined);
    expect(mockRemoveApprovalQueueItem).toHaveBeenCalledWith("j-1");
  });

  it("hides the workflow card and decision bar for a pending job the caller cannot decide", async () => {
    mockCanWrite = false;
    getById.mockResolvedValueOnce(
      detail({
        status: "pending_approval",
        currentStepIndex: null,
        decision: { canDecide: false, reason: "higher_manager" },
      })
    );
    const renderer = await mountScreen();
    expect(renderedText(renderer)).not.toContain("PROGRESS");
    expect(
      renderer.root
        .findAllByType(Button)
        .some((b) => b.props.children === "Approve")
    ).toBe(false);
    expect(renderedText(renderer).join(" ")).toContain(
      "Someone closer to Anil decides this job."
    );
  });
});

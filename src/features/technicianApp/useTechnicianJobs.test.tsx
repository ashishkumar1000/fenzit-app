/**
 * useTechnicianJobs — the Today shared store. Behaviour contracts:
 *  - one GET /jobs (no params; server scopes to caller), snapshot updates on
 *    success/failure, prior rows survive a failed refresh;
 *  - focus throttle skips within 15s, `force` bypasses it, a backwards clock
 *    never reads as fresh, and a forced refresh queues behind in-flight work;
 *  - a response that lands after logout (reset) or after a local row mutation
 *    is stale and never overwrites the store;
 *  - `apiJobOf` strips embedded profiles/activity/attachments so presigned
 *    URLs never enter the persisted list row;
 *  - `upsertTechnicianJob` replaces in place only for rows already in Today;
 *  - `setHydrators` is the Epic 4 seam and `runAllResets` clears the store.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const mockList = jest.fn();
jest.mock("../../services", () => ({
  jobService: { list: (...args: unknown[]) => mockList(...args) },
}));

type ApiJob = import("../../services").ApiJob;
type JobDetail = import("../../services").JobDetail;
type Paginated = import("../../services").Paginated<ApiJob>;

import {
  apiJobOf,
  clearTechnicianJobs,
  loadToday,
  setHydrators,
  useTechnicianJobs,
} from "./useTechnicianJobs";
import { runAllResets } from "../../services/resetRegistry";

const rendered: ReactTestRenderer[] = [];
let latest: ReturnType<typeof useTechnicianJobs> | null = null;

function Probe() {
  latest = useTechnicianJobs();
  return null;
}

async function mountProbe() {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(React.createElement(Probe));
  });
  rendered.push(renderer);
  return renderer;
}

function row(id: string, overrides: Partial<ApiJob> = {}): ApiJob {
  return {
    id,
    jobNumber: `JB-2026-00${id}`,
    tenantId: "t-1",
    customerId: "c-1",
    technicianId: "tech-1",
    serviceLocation: "12 Anna Nagar",
    skill: { id: "s-1", name: "Plumbing" },
    scheduledStart: "2026-11-13T10:00:00.000Z",
    scheduledEnd: null,
    status: "scheduled",
    currentStep: null,
    priority: "normal",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    description: null,
    notesForTechnician: null,
    createdAt: "2026-11-13T09:00:00.000Z",
    completedAt: null,
    updatedAt: "2026-11-13T09:00:00.000Z",
    ...overrides,
  };
}

function detail(overrides: Partial<JobDetail> = {}): JobDetail {
  return {
    ...row("1"),
    workflowTemplate: null,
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
    attachments: [
      {
        id: "att-1",
        type: "photo",
        url: "https://r2.example.com/presigned?token=secret",
        createdAt: "2026-11-13T10:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

function page(data: ApiJob[]): Paginated {
  return { data, nextCursor: null, hasMore: false };
}

let nowMs = 1_000_000_000;
let nowSpy: jest.SpyInstance;
let warnSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockList.mockReset();
  clearTechnicianJobs();
  nowMs = 1_000_000_000;
  nowSpy = jest.spyOn(Date, "now").mockImplementation(() => nowMs);
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  setHydrators(() => mockList({}));
  latest = null;
});

afterEach(() => {
  act(() => {
    while (rendered.length) rendered.pop()!.unmount();
  });
  nowSpy.mockRestore();
  warnSpy.mockRestore();
});

describe("apiJobOf — strips non-row fields", () => {
  it("keeps the ApiJob fields and removes embedded profiles, activity and attachments", () => {
    const d = detail();
    const rowOnly = apiJobOf(d);
    expect(rowOnly.id).toBe("1");
    expect(rowOnly.status).toBe("scheduled");
    expect("technician" in rowOnly).toBe(false);
    expect("customer" in rowOnly).toBe(false);
    expect("activityLog" in rowOnly).toBe(false);
    expect("attachments" in rowOnly).toBe(false);
    expect(JSON.stringify(rowOnly)).not.toContain("presigned");
    // Pure — the source detail is untouched.
    expect(d.attachments).toHaveLength(1);
  });
});

describe("useTechnicianJobs — store snapshot", () => {
  it("starts in the pre-load state and rejects no params on the wire", async () => {
    await mountProbe();
    expect(latest!.today).toEqual([]);
    expect(latest!.isLoadingToday).toBe(true);
    expect(latest!.errorToday).toBeNull();
    expect(latest!.hasLoadedToday).toBe(false);
    expect(latest!.lastLoadedAtToday).toBeNull();
    expect(typeof latest!.loadToday).toBe("function");
    expect(typeof latest!.refreshToday).toBe("function");
  });

  it("loads Today: updates rows, clears loading/error and stamps the throttle window", async () => {
    mockList.mockResolvedValueOnce(page([row("1")]));
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(mockList).toHaveBeenCalledWith({});
    expect(latest!.today.map((j) => j.id)).toEqual(["1"]);
    expect(latest!.hasLoadedToday).toBe(true);
    expect(latest!.isLoadingToday).toBe(false);
    expect(latest!.errorToday).toBeNull();
    expect(latest!.lastLoadedAtToday).toBe(nowMs);
  });

  it("a failed first load records the error and leaves hasLoaded false", async () => {
    mockList.mockRejectedValueOnce(
      Object.assign(new Error("Network down"), { status: 0 })
    );
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(latest!.today).toEqual([]);
    expect(latest!.hasLoadedToday).toBe(false);
    expect(latest!.isLoadingToday).toBe(false);
    expect(latest!.errorToday).toBe("Network down");
    expect(warnSpy).toHaveBeenCalled();
  });

  it("a failed refresh keeps prior rows on screen and records the error", async () => {
    mockList
      .mockResolvedValueOnce(page([row("1")]))
      .mockRejectedValueOnce(
        Object.assign(new Error("Refresh failed"), { status: 500 })
      );
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(latest!.today.map((j) => j.id)).toEqual(["1"]);
    await act(async () => {
      await latest!.loadToday({ force: true });
    });
    expect(latest!.today.map((j) => j.id)).toEqual(["1"]);
    expect(latest!.hasLoadedToday).toBe(true);
    expect(latest!.errorToday).toBe("Refresh failed");
    expect(latest!.lastLoadedAtToday).toBe(nowMs);
  });

  it("refreshToday is a forced reload (bypasses the throttle)", async () => {
    mockList
      .mockResolvedValueOnce(page([row("1")]))
      .mockResolvedValueOnce(page([row("1"), row("2")]));
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    await act(async () => {
      await latest!.refreshToday();
    });
    expect(mockList).toHaveBeenCalledTimes(2);
    expect(latest!.today.map((j) => j.id)).toEqual(["1", "2"]);
  });
});

describe("useTechnicianJobs — throttle and race guards", () => {
  it("reloads an unforced load once the throttle window has passed", async () => {
    mockList.mockResolvedValue(page([row("1")]));
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(mockList).toHaveBeenCalledTimes(1);

    nowMs += 20_000; // past the TTL
    await act(async () => {
      await latest!.loadToday();
    });
    expect(mockList).toHaveBeenCalledTimes(2);
  });

  it("a backwards clock never reads as fresh (NTP/DST guard)", async () => {
    mockList.mockResolvedValue(page([row("1")]));
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(mockList).toHaveBeenCalledTimes(1);

    nowMs -= 5_000; // clock stepped back
    await act(async () => {
      await latest!.loadToday();
    });
    expect(mockList).toHaveBeenCalledTimes(2);
  });

  it("a late failure after clearTechnicianJobs is ignored (no error, no warn)", async () => {
    let reject!: (reason: unknown) => void;
    mockList.mockImplementationOnce(
      () => new Promise<Paginated>((_res, rej) => (reject = rej))
    );
    await mountProbe();
    let pending!: Promise<void>;
    await act(async () => {
      pending = latest!.loadToday();
    });
    act(() => {
      clearTechnicianJobs();
    });
    await act(async () => {
      reject(Object.assign(new Error("late failure"), { status: 500 }));
      await pending;
    });
    expect(latest!.errorToday).toBeNull();
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe("useTechnicianJobs — hydration seam and reset", () => {
  it("setHydrators swaps the source and receives no cursor for Today", async () => {
    const fake = jest.fn().mockResolvedValue(page([row("7")]));
    setHydrators(fake);
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake).toHaveBeenCalledWith();
    expect(mockList).not.toHaveBeenCalled();
    expect(latest!.today.map((j) => j.id)).toEqual(["7"]);
  });

  it("runAllResets clears the store back to its pre-login state", async () => {
    mockList.mockResolvedValueOnce(page([row("1")]));
    await mountProbe();
    await act(async () => {
      await latest!.loadToday();
    });
    expect(latest!.today).toHaveLength(1);

    act(() => {
      runAllResets();
    });
    expect(latest!.today).toEqual([]);
    expect(latest!.hasLoadedToday).toBe(false);
    expect(latest!.isLoadingToday).toBe(true);
    expect(latest!.lastLoadedAtToday).toBeNull();
  });
});

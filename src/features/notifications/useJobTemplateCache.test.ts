/**
 * useJobTemplateCache — fetches each job's workflow template once (deduped
 * and cached), exposes `getTemplate(jobId) → steps | null`, and bumps
 * `updateTrigger` per completed batch so the screen re-derives its cards.
 * The job service is mocked; no network/MMKV is touched.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { createElement } from "react";

jest.mock("../../services", () => ({
  jobService: { getById: jest.fn() },
}));

import { jobService } from "../../services";
import { useJobTemplateCache } from "./useJobTemplateCache";
import type { WorkflowTemplateStep } from "../../services/resources/jobs";

const getById = jobService.getById as jest.Mock;

const STEP_A: WorkflowTemplateStep = {
  key: "start",
  label: "Start",
  requiresPhoto: false,
  requiresSignature: false,
  requiresLocation: false,
  setsStatus: null,
  advancesOn: null,
};
const STEP_B: WorkflowTemplateStep = {
  key: "completed",
  label: "Completed",
  requiresPhoto: false,
  requiresSignature: false,
  requiresLocation: false,
  setsStatus: "completed",
  advancesOn: null,
};

let latest: ReturnType<typeof useJobTemplateCache> | null = null;

function Probe({ jobIds }: { jobIds: string[] }) {
  latest = useJobTemplateCache(jobIds);
  return null;
}

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

let mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function mount(jobIds: string[]) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = ReactTestRenderer.create(createElement(Probe, { jobIds }));
  });
  await flush();
  mounted.push(renderer);
  return renderer;
}

beforeEach(() => {
  latest = null;
  getById.mockReset();
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  for (const r of mounted.splice(0)) {
    act(() => r.unmount());
  }
  jest.restoreAllMocks();
});

describe("useJobTemplateCache", () => {
  it("does nothing for an empty job list", async () => {
    await mount([]);
    expect(getById).not.toHaveBeenCalled();
    expect(latest?.getTemplate("any")).toBeNull();
    expect(latest?.updateTrigger).toBe(0);
  });

  it("fetches each unique job once and exposes its template steps", async () => {
    getById.mockImplementation(async (id: string) => ({
      id,
      workflowTemplate: {
        steps: id === "job-1" ? [STEP_A, STEP_B] : null,
      },
    }));

    await mount(["job-1", "job-1", "job-2"]);

    expect(getById).toHaveBeenCalledTimes(2);
    expect(getById).toHaveBeenCalledWith("job-1");
    expect(getById).toHaveBeenCalledWith("job-2");
    expect(latest?.getTemplate("job-1")).toEqual([STEP_A, STEP_B]);
    // A job without a template caches null (not a re-fetch loop).
    expect(latest?.getTemplate("job-2")).toBeNull();
    expect(latest?.getTemplate("unknown")).toBeNull();
    expect(latest?.updateTrigger).toBe(1);
  });

  it("serves cached jobs on a later render and only fetches newly seen ids", async () => {
    getById.mockResolvedValue({
      workflowTemplate: { steps: [STEP_A] },
    });
    const renderer = await mount(["job-1"]);
    expect(getById).toHaveBeenCalledTimes(1);
    const firstSteps = latest?.getTemplate("job-1");

    await act(async () => {
      renderer.update(createElement(Probe, { jobIds: ["job-1"] }));
    });
    await flush();
    expect(getById).toHaveBeenCalledTimes(1);
    expect(latest?.getTemplate("job-1")).toBe(firstSteps);

    await act(async () => {
      renderer.update(createElement(Probe, { jobIds: ["job-1", "job-2"] }));
    });
    await flush();
    expect(getById).toHaveBeenCalledTimes(2);
    expect(getById).toHaveBeenLastCalledWith("job-2");
    expect(latest?.getTemplate("job-1")).toBe(firstSteps);
  });

  it("caches a failed fetch as null and never retries it (log-only)", async () => {
    getById.mockRejectedValueOnce(new Error("network down"));
    const renderer = await mount(["job-1"]);

    expect(getById).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalled();
    expect(latest?.getTemplate("job-1")).toBeNull();

    // A re-render / same id must not hammer the API again for the failed id.
    await act(async () => {
      renderer.update(createElement(Probe, { jobIds: ["job-1"] }));
    });
    await flush();
    expect(getById).toHaveBeenCalledTimes(1);
    expect(latest?.getTemplate("job-1")).toBeNull();
  });

  it("batches more than 10 job ids and bumps updateTrigger once per batch", async () => {
    const pending: Array<{
      id: string;
      resolve: (value: {
        workflowTemplate: { steps: WorkflowTemplateStep[] };
      }) => void;
    }> = [];
    let active = 0;
    let maxActive = 0;
    getById.mockImplementation((id: string) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      return new Promise((resolve) => {
        pending.push({
          id,
          resolve: (value) => {
            active -= 1;
            resolve(value);
          },
        });
      });
    });

    const ids = Array.from({ length: 11 }, (_, i) => `job-${i + 1}`);
    await mount(ids);

    // First batch only: cap of 10 in flight; the 11th waits for the next batch.
    expect(getById).toHaveBeenCalledTimes(10);
    expect(maxActive).toBeLessThanOrEqual(10);
    expect(latest?.updateTrigger).toBe(0);
    expect(latest?.getTemplate("job-10")).toBeNull(); // not yet resolved

    await act(async () => {
      pending
        .splice(0)
        .forEach((p) => p.resolve({ workflowTemplate: { steps: [STEP_A] } }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(getById).toHaveBeenCalledTimes(11);
    expect(latest?.updateTrigger).toBe(1);
    expect(latest?.getTemplate("job-1")).toEqual([STEP_A]);

    await act(async () => {
      pending
        .splice(0)
        .forEach((p) => p.resolve({ workflowTemplate: { steps: [STEP_B] } }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(latest?.updateTrigger).toBe(2);
    expect(latest?.getTemplate("job-11")).toEqual([STEP_B]);
    expect(maxActive).toBeLessThanOrEqual(10);
  });
});

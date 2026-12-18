/**
 * useSetupWizard — race/edge coverage beyond the main hook suite:
 *  - a 409 ALREADY_COMPLETED on the bootstrap GET exits as completed-elsewhere
 *    (no start POST, no error banner);
 *  - a Retry supersedes an in-flight bootstrap (latest wins, including a
 *    superseded start POST);
 *  - a 404 NOT_STARTED whose restart POST fails generically surfaces the
 *    restart error banner;
 *  - Back before bootstrap resolves is a safe no-op;
 *  - completion is latched against a same-tick double press and ignored once
 *    the wizard has already exited.
 */
jest.mock("../../../services", () => ({
  attendanceSetupService: {
    getSetup: jest.fn(),
    startSetup: jest.fn(),
    saveSetupStep: jest.fn(),
    completeSetup: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { attendanceSetupService, type SetupState } from "../../../services";
import { useSetupWizard } from "./useSetupWizard";

const getSetup = attendanceSetupService.getSetup as jest.Mock;
const startSetup = attendanceSetupService.startSetup as jest.Mock;
const saveSetupStep = attendanceSetupService.saveSetupStep as jest.Mock;
const completeSetup = attendanceSetupService.completeSetup as jest.Mock;

type Settings = {
  started: boolean;
  currentStep: SetupState["currentStep"];
  setupCompletedAt: string | null;
  enabled: boolean;
};

function setupState(overrides: Partial<Settings> = {}): SetupState {
  return {
    started: true,
    currentStep: "offices",
    setupCompletedAt: null,
    enabled: false,
    ...overrides,
  } as SetupState;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let probe: ReturnType<typeof useSetupWizard>;
let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

function Probe({
  options,
}: {
  options?: Parameters<typeof useSetupWizard>[0];
}) {
  probe = useSetupWizard(options);
  return null;
}

function renderHook(options?: Parameters<typeof useSetupWizard>[0]) {
  act(() => {
    renderer = create(<Probe options={options} />);
  });
}

async function flush(times = 6) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

async function settle(fn?: () => void) {
  await act(async () => {
    fn?.();
    await flush();
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  renderer = null;
});

afterEach(() => {
  if (renderer) {
    act(() => renderer!.unmount());
    renderer = null;
  }
});

describe("useSetupWizard bootstrap edge cases", () => {
  it("409 ALREADY_COMPLETED on the bootstrap GET exits as completed-elsewhere", async () => {
    getSetup.mockRejectedValue({
      status: 409,
      code: "ATTENDANCE_SETUP_ALREADY_COMPLETED",
      message: "Already completed",
    });
    renderHook();
    await settle();

    expect(probe.exitReason).toBe("completed-elsewhere");
    expect(probe.bootstrapError).toBeNull();
    expect(probe.isLoading).toBe(false);
    expect(startSetup).not.toHaveBeenCalled();
  });

  it("a Retry supersedes an in-flight GET — latest bootstrap wins", async () => {
    const first = deferred<SetupState>();
    getSetup
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce(setupState({ currentStep: "holidays" }));

    renderHook();
    await act(async () => {
      await Promise.resolve();
    });
    // Retry before the first GET resolves.
    await settle(() => probe.retryBootstrap());
    expect(probe.currentStep).toBe("holidays");

    await settle(() => first.resolve(setupState({ currentStep: "offices" })));
    expect(probe.currentStep).toBe("holidays");
    expect(probe.isLoading).toBe(false);
  });

  it("a Retry supersedes an in-flight start POST — the stale start does not land", async () => {
    const firstStart = deferred<SetupState>();
    getSetup
      .mockResolvedValueOnce(setupState({ started: false, currentStep: null }))
      .mockResolvedValueOnce(
        setupState({ started: true, currentStep: "weekly_off" })
      );
    startSetup.mockImplementationOnce(() => firstStart.promise);

    renderHook();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(startSetup).toHaveBeenCalledTimes(1);

    await settle(() => probe.retryBootstrap());
    expect(probe.currentStep).toBe("weekly_off");

    await settle(() =>
      firstStart.resolve(setupState({ started: true, currentStep: "offices" }))
    );
    expect(probe.currentStep).toBe("weekly_off");
    expect(probe.isLoading).toBe(false);
  });

  it("a rejected bootstrap surfaces bootstrapError and a retry clears it", async () => {
    getSetup
      .mockRejectedValueOnce({ status: 500, message: "boom" })
      .mockResolvedValueOnce(setupState({ currentStep: "employees" }));
    renderHook();
    await settle();
    expect(probe.bootstrapError).toMatchObject({ message: "boom" });
    expect(probe.currentStep).toBeNull();

    await settle(() => probe.retryBootstrap());
    expect(probe.bootstrapError).toBeNull();
    expect(probe.currentStep).toBe("employees");
  });
});

describe("useSetupWizard advance restart edge", () => {
  it("404 NOT_STARTED whose restart POST fails generically surfaces the restart error", async () => {
    getSetup.mockResolvedValue(setupState({ currentStep: "offices" }));
    saveSetupStep.mockRejectedValue({
      status: 404,
      code: "ATTENDANCE_SETUP_NOT_STARTED",
      message: "not started",
    });
    startSetup.mockRejectedValue({ status: 500, message: "restart failed" });

    renderHook();
    await settle();
    await settle(() => probe.advance());

    expect(probe.advanceError).toMatchObject({ message: "restart failed" });
    expect(probe.currentStep).toBe("offices");
    expect(probe.isAdvancing).toBe(false);
  });

  it("Back before bootstrap resolves is a safe no-op", async () => {
    const pending = deferred<SetupState>();
    getSetup.mockImplementation(() => pending.promise);
    renderHook();

    await settle(() => probe.back());
    expect(probe.currentStep).toBeNull();

    await settle(() => pending.resolve(setupState({ currentStep: "offices" })));
    expect(probe.currentStep).toBe("offices");
  });
});

describe("useSetupWizard completion edge", () => {
  it("a same-tick double complete calls the service once (ref latch)", async () => {
    getSetup.mockResolvedValue(setupState({ currentStep: "employees" }));
    const pending = deferred<void>();
    completeSetup.mockImplementation(() => pending.promise);
    renderHook();
    await settle();

    act(() => {
      probe.complete();
      probe.complete();
    });
    expect(completeSetup).toHaveBeenCalledTimes(1);

    await settle(() => pending.resolve());
    expect(probe.exitReason).toBe("completed");
    expect(probe.isCompleting).toBe(false);
  });

  it("complete is ignored once the wizard has already exited", async () => {
    getSetup.mockResolvedValue(
      setupState({
        setupCompletedAt: "2026-10-01T00:00:00Z",
        currentStep: null,
      })
    );
    renderHook();
    await settle();
    expect(probe.exitReason).toBe("completed-elsewhere");

    await settle(() => probe.complete());
    expect(completeSetup).not.toHaveBeenCalled();
  });

  it("advance is ignored once the wizard has already exited mid-wizard", async () => {
    getSetup.mockResolvedValue(setupState({ currentStep: "offices" }));
    saveSetupStep.mockRejectedValue({
      status: 409,
      code: "ATTENDANCE_SETUP_ALREADY_COMPLETED",
      message: "done elsewhere",
    });
    renderHook();
    await settle();
    expect(probe.currentStep).toBe("offices");

    // The first advance hits 409 ALREADY_COMPLETED → exitReason set, while
    // currentStep stays non-null (it is NOT the !currentStep guard that blocks).
    await settle(() => probe.advance());
    expect(probe.exitReason).toBe("completed-elsewhere");
    expect(probe.currentStep).toBe("offices");
    expect(saveSetupStep).toHaveBeenCalledTimes(1);

    await settle(() => probe.advance());
    expect(saveSetupStep).toHaveBeenCalledTimes(1);
  });

  it("a generic completion failure clears the completing latch for retry", async () => {
    getSetup.mockResolvedValue(setupState({ currentStep: "employees" }));
    completeSetup
      .mockRejectedValueOnce({ status: 500, message: "down" })
      .mockResolvedValueOnce(undefined);
    const onSetupIncomplete = jest.fn();
    renderHook({ onSetupIncomplete });
    await settle();

    await settle(() => probe.complete());
    expect(probe.completionError).toMatchObject({ message: "down" });
    expect(onSetupIncomplete).not.toHaveBeenCalled();
    expect(probe.isCompleting).toBe(false);

    await settle(() => probe.complete());
    expect(completeSetup).toHaveBeenCalledTimes(2);
    expect(probe.exitReason).toBe("completed");
  });
});

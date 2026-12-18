/**
 * attendanceAccessStore lifecycle + forced-refresh seam:
 *  - mounting useAttendanceAccessLifecycle boots the initial fetch and
 *    subscribes to AppState; only 'active' triggers a (min-gapped) refetch;
 *  - unmounting removes the AppState subscription;
 *  - refreshAttendanceAccessNow bypasses the min-gap.
 */
jest.mock("../../../services", () => ({
  attendanceMeService: {
    getAccess: jest.fn(),
    recordOnboarding: jest.fn(),
    getSummary: jest.fn(),
  },
}));

jest.mock("../../../services/resetRegistry", () => ({
  registerReset: jest.fn(() => jest.fn()),
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AppState } from "react-native";
import { attendanceMeService } from "../../../services";
import type { AttendanceAccess } from "../../../services";
import {
  ACCESS_REFRESH_MIN_GAP_MS,
  resetAttendanceAccessStoreForTests,
  refreshAttendanceAccessNow,
  useAttendanceAccess,
  useAttendanceAccessLifecycle,
} from "./attendanceAccessStore";
import type { AttendanceAccessStateSnapshot } from "./attendanceAccessStore";

const getAccess = attendanceMeService.getAccess as jest.Mock;

function access(overrides: Partial<AttendanceAccess> = {}): AttendanceAccess {
  return {
    attendanceEnabled: true,
    attendanceAccess: "active",
    attendanceStartDate: null,
    attendanceEndedOn: null,
    enabledAt: "2026-09-28T10:00:00Z",
    onboardedAt: null,
    officeId: "o1",
    officeName: "HQ",
    ...overrides,
  };
}

let probe: AttendanceAccessStateSnapshot;
function Probe() {
  useAttendanceAccessLifecycle();
  probe = useAttendanceAccess();
  return null;
}

async function flush(times = 6) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

async function settle() {
  await act(async () => {
    await flush();
  });
}

let listener: ((state: string) => void) | null;
let remove: jest.Mock;
let appStateSpy: jest.SpyInstance;

beforeEach(() => {
  jest.resetAllMocks();
  listener = null;
  remove = jest.fn();
  appStateSpy = jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    cb: (state: string) => void
  ) => {
    listener = cb;
    return { remove };
  }) as never);
  resetAttendanceAccessStoreForTests();
});

afterEach(() => {
  resetAttendanceAccessStoreForTests();
  appStateSpy.mockRestore();
  jest.restoreAllMocks();
});

describe("useAttendanceAccessLifecycle", () => {
  it("boots the store with an initial access fetch and renders the ready snapshot", async () => {
    getAccess.mockResolvedValue(access());
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    await settle();

    expect(getAccess).toHaveBeenCalledTimes(1);
    expect(probe.status).toBe("ready");
    expect(probe.access?.attendanceAccess).toBe("active");
    expect(listener).not.toBeNull();

    act(() => renderer.unmount());
  });

  it("refetches on AppState active only, and honours the min-gap", async () => {
    let now = 1_000_000;
    jest.spyOn(Date, "now").mockImplementation(() => now);
    getAccess.mockResolvedValue(access());
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    await settle();
    expect(getAccess).toHaveBeenCalledTimes(1);

    // Active within the gap stays throttled.
    await act(async () => {
      listener!("active");
      await flush();
    });
    expect(getAccess).toHaveBeenCalledTimes(1);

    // Past the gap only a real foreground-active transition refetches.
    now += ACCESS_REFRESH_MIN_GAP_MS + 1;
    for (const state of ["background", "inactive", "unknown"]) {
      await act(async () => {
        listener!(state);
        await flush();
      });
      expect(getAccess).toHaveBeenCalledTimes(1);
    }

    // Active after the gap refetches.
    getAccess.mockResolvedValue(access({ officeName: "Branch" }));
    await act(async () => {
      listener!("active");
      await flush();
    });
    expect(getAccess).toHaveBeenCalledTimes(2);
    expect(probe.access?.officeName).toBe("Branch");

    act(() => renderer.unmount());
  });

  it("unmounting removes the AppState subscription", async () => {
    getAccess.mockResolvedValue(access());
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    await settle();

    act(() => renderer.unmount());
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("refreshAttendanceAccessNow", () => {
  it("forces a fetch even inside the min-gap", async () => {
    getAccess.mockResolvedValue(access());
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<Probe />);
    });
    await settle();
    expect(getAccess).toHaveBeenCalledTimes(1);

    getAccess.mockResolvedValue(access({ attendanceAccess: "history_only" }));
    await act(async () => {
      refreshAttendanceAccessNow();
      await flush();
    });
    expect(getAccess).toHaveBeenCalledTimes(2);
    expect(probe.access?.attendanceAccess).toBe("history_only");

    act(() => renderer.unmount());
  });
});

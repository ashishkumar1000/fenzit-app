/**
 * useMyProfile helper exports and the stale-failure guard:
 *   - getMyProfileSnapshot / getMyProfileError read the shared store outside
 *     React (imperative post-refresh reads);
 *   - dismissError clears a refresh-failure banner while keeping the
 *     stale-but-valid profile on screen;
 *   - a superseded request that FAILS late (not just resolves late) must not
 *     set an error over a newer success.
 */
import React from "react";
import { act, create } from "react-test-renderer";
import { usersApi } from "../../services";
import type { ApiError, MyProfile } from "../../services";
import {
  clearMyProfile,
  getMyProfileError,
  getMyProfileSnapshot,
  loadMyProfile,
  useMyProfile,
} from "./useMyProfile";

const getMe = jest.spyOn(usersApi, "getMe");

function makeProfile(overrides: Partial<MyProfile> = {}): MyProfile {
  return {
    id: "u-1",
    name: "Kumar Selvan",
    countryCode: "+91",
    phoneNumber: "9000000000",
    status: "active",
    role: "company_admin",
    tenant: {
      id: "t-1",
      companyName: "Fenzit Services",
      gstin: null,
      address: null,
      stateCode: "TN",
      upiVpa: null,
    },
    technicians: [],
    technicianCount: 2,
    customers: { data: [], nextCursor: null, hasMore: false },
    jobs: { data: [], nextCursor: null, hasMore: false },
    jobCounts: {
      today: 1,
      upcoming: 2,
      overdue: 0,
      completed: 3,
      cancelled: 1,
    },
    ...overrides,
  };
}

const apiError = (message: string): ApiError => ({
  status: 0,
  code: "NETWORK",
  message,
});

let probe: ReturnType<typeof useMyProfile> | null = null;
const mounted: ReturnType<typeof create>[] = [];

function Probe() {
  probe = useMyProfile();
  return null;
}

async function mountProbe() {
  await act(async () => {
    mounted.push(create(<Probe />));
  });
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

beforeEach(() => {
  getMe.mockReset();
  clearMyProfile();
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
  probe = null;
});

describe("imperative store readers", () => {
  it("return null before any profile has loaded or failed", async () => {
    getMe.mockReturnValue(new Promise<MyProfile>(() => {}));
    await mountProbe();

    expect(getMyProfileSnapshot()).toBeNull();
    expect(getMyProfileError()).toBeNull();
  });

  it("reflect the loaded profile and a null error after success", async () => {
    const profile = makeProfile();
    getMe.mockResolvedValueOnce(profile);
    await mountProbe();

    expect(getMyProfileSnapshot()).toEqual(profile);
    expect(getMyProfileError()).toBeNull();
  });

  it("reflect the last failure message until a load succeeds again", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getMe
      .mockRejectedValueOnce(apiError("Network down"))
      .mockResolvedValueOnce(makeProfile({ name: "Recovered" }));
    await mountProbe();

    expect(getMyProfileError()).toBe("Network down");
    expect(getMyProfileSnapshot()).toBeNull();

    await act(async () => {
      await loadMyProfile({ force: true });
    });

    expect(getMyProfileError()).toBeNull();
    expect(getMyProfileSnapshot()?.name).toBe("Recovered");
    warn.mockRestore();
  });
});

describe("dismissError", () => {
  it("clears the banner error without dropping the profile", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getMe
      .mockResolvedValueOnce(makeProfile())
      .mockRejectedValueOnce(apiError("Network down"));
    await mountProbe();

    await act(async () => {
      await loadMyProfile({ force: true });
    });
    expect(probe?.error).toBe("Network down");
    expect(probe?.profile?.name).toBe("Kumar Selvan");

    act(() => {
      probe?.dismissError();
    });

    expect(probe?.error).toBeNull();
    expect(probe?.profile?.name).toBe("Kumar Selvan");
    expect(getMyProfileError()).toBeNull();
    expect(getMyProfileSnapshot()?.name).toBe("Kumar Selvan");
    warn.mockRestore();
  });
});

describe("stale-failure guard", () => {
  it("a superseded request that fails late cannot set an error over a newer success", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const slow = deferred<MyProfile>();
    getMe.mockReturnValueOnce(slow.promise);
    await mountProbe();

    getMe.mockResolvedValueOnce(makeProfile({ name: "Fresh Owner" }));
    await act(async () => {
      await loadMyProfile({ force: true });
    });
    expect(probe?.profile?.name).toBe("Fresh Owner");
    expect(probe?.error).toBeNull();

    await act(async () => {
      slow.reject(apiError("stale failure"));
      await Promise.resolve();
    });

    expect(probe?.profile?.name).toBe("Fresh Owner");
    expect(probe?.error).toBeNull();
    expect(getMyProfileError()).toBeNull();
    warn.mockRestore();
  });
});

/**
 * useAuth persistence and store edges:
 *   - the module-level store hydrates synchronously at import from MMKV:
 *     valid stored session, older shape (missing isOwner), corrupt JSON, and
 *     invalid shapes are all handled without throwing;
 *   - `reset()` (logout) clears the gate and persisted session but keeps the
 *     device's "returning user" flag;
 *   - `revokeCompanyAccess()` while signed out is a safe no-op, and preserves
 *     the staff flag while removing company access.
 */
import React from "react";
import { act, create } from "react-test-renderer";
import {
  expireSession,
  getSession,
  isReturningUser,
  markReturningUser,
  revokeCompanyAccess,
  useAuth,
} from "./useAuth";
import { storage } from "../../services/storage";

const SESSION_KEY = "fenzit.session";

describe("loading the stored session at module import", () => {
  function loadWithStored(raw: string | undefined) {
    let session: ReturnType<typeof getSession> = null;
    jest.isolateModules(() => {
      // Same fresh module registry as the useAuth copy below, so the
      // in-memory MMKV map starts empty and receives exactly this value.
      const freshStorage = require("../../services/storage")
        .storage as typeof storage;
      if (raw !== undefined) freshStorage.set(SESSION_KEY, raw);
      const auth = require("./useAuth") as typeof import("./useAuth");
      session = auth.getSession();
    });
    return session;
  }

  it("loads a valid stored session", () => {
    const stored = {
      role: "company_admin",
      tenantId: "t-1",
      platformAdmin: false,
      isOwner: false,
    };

    expect(loadWithStored(JSON.stringify(stored))).toEqual(stored);
  });

  it("normalizes an older stored session without isOwner to null", () => {
    const loaded = loadWithStored(
      JSON.stringify({
        role: "employee",
        tenantId: "t-2",
        platformAdmin: false,
      })
    );

    expect(loaded).toEqual({
      role: "employee",
      tenantId: "t-2",
      platformAdmin: false,
      isOwner: null,
    });
  });

  it("treats corrupt JSON as signed out instead of crashing at startup", () => {
    expect(loadWithStored("{not valid json")).toBeNull();
  });

  it.each([
    [
      "an old role name",
      JSON.stringify({ role: "owner", tenantId: "t-1", platformAdmin: false }),
    ],
    [
      "a numeric tenantId",
      JSON.stringify({ role: "employee", tenantId: 3, platformAdmin: false }),
    ],
    [
      "a missing staff flag",
      JSON.stringify({ role: "employee", tenantId: "t-1" }),
    ],
    ["a JSON array", JSON.stringify([])],
    ["a JSON null", "null"],
    ["a JSON string", JSON.stringify("company_admin")],
  ])("drops %s at startup", (_name, raw) => {
    expect(loadWithStored(raw)).toBeNull();
  });

  it("starts signed out when nothing is stored", () => {
    expect(loadWithStored(undefined)).toBeNull();
  });
});

describe("the live store", () => {
  let complete!: ReturnType<typeof useAuth>["complete"];
  let reset!: ReturnType<typeof useAuth>["reset"];
  let status!: ReturnType<typeof useAuth>["status"];

  function Probe() {
    const auth = useAuth();
    complete = auth.complete;
    reset = auth.reset;
    status = auth.status;
    return null;
  }

  const mounted: ReturnType<typeof create>[] = [];

  function mountProbe() {
    act(() => {
      mounted.push(create(<Probe />));
    });
  }

  beforeEach(() => {
    act(() => {
      expireSession();
    });
    storage.remove("fenzit.auth.returning");
  });

  afterEach(() => {
    for (const renderer of mounted.splice(0)) {
      act(() => renderer.unmount());
    }
  });

  it("reset() clears the gate and stored session but keeps the returning-device flag", () => {
    mountProbe();
    markReturningUser();

    act(() => {
      complete({
        role: "company_admin",
        tenantId: "t-1",
        platformAdmin: false,
        isOwner: true,
      });
    });
    expect(status).toBe("done");
    expect(storage.getString(SESSION_KEY)).toBeTruthy();

    act(() => {
      reset();
    });

    expect(status).toBe("pending");
    expect(getSession()).toBeNull();
    expect(storage.getString(SESSION_KEY)).toBeUndefined();
    // A signed-out person is still someone who has logged in on this device.
    expect(isReturningUser()).toBe(true);
  });

  it("reset() while already signed out is harmless and writes nothing", () => {
    mountProbe();
    storage.remove(SESSION_KEY);

    act(() => {
      reset();
    });

    expect(status).toBe("pending");
    expect(getSession()).toBeNull();
    expect(storage.getString(SESSION_KEY)).toBeUndefined();
  });

  it("revokeCompanyAccess() is a no-op when signed out", () => {
    mountProbe();
    storage.remove(SESSION_KEY);

    act(() => {
      revokeCompanyAccess();
    });

    expect(getSession()).toBeNull();
    expect(storage.getString(SESSION_KEY)).toBeUndefined();
  });

  it("revokeCompanyAccess() removes company access but keeps the staff flag", () => {
    mountProbe();
    act(() => {
      complete({
        role: "company_admin",
        tenantId: "t-1",
        platformAdmin: true,
        isOwner: true,
      });
    });

    act(() => {
      revokeCompanyAccess();
    });

    expect(getSession()).toEqual({
      role: null,
      tenantId: null,
      platformAdmin: true,
      isOwner: null,
    });
  });
});

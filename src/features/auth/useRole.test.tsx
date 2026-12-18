/**
 * useRole — the live session-driven role hooks screens use to gate controls.
 * Signed out reads as "no role, no writes, no company role"; each company
 * role maps to its write capability (only company_admin writes).
 */
import React from "react";
import { act, create } from "react-test-renderer";
import { expireSession, useAuth } from "./useAuth";
import type { Session } from "./useAuth";
import { useCanWrite, useSessionRole } from "./useRole";

let complete!: (session: Session) => void;
let canWrite!: boolean;
let role!: ReturnType<typeof useSessionRole>;

function Probe() {
  const auth = useAuth();
  complete = auth.complete;
  canWrite = useCanWrite();
  role = useSessionRole();
  return null;
}

const mounted: ReturnType<typeof create>[] = [];

function mount() {
  act(() => {
    mounted.push(create(<Probe />));
  });
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

beforeEach(() => {
  act(() => {
    expireSession();
  });
});

const session = (
  roleValue: Session["role"],
  overrides: Partial<Session> = {}
): Session => ({
  role: roleValue,
  tenantId: roleValue ? "t-1" : null,
  platformAdmin: false,
  isOwner: null,
  ...overrides,
});

describe("useCanWrite and useSessionRole", () => {
  it("signed out: no role and canWrite false", () => {
    mount();
    expect(role).toBeNull();
    expect(canWrite).toBe(false);
  });

  it("company admin: the role is exposed and writes are allowed", () => {
    mount();
    act(() => {
      complete(session("company_admin"));
    });
    expect(role).toBe("company_admin");
    expect(canWrite).toBe(true);
  });

  it.each(["employee", "viewer"] as const)(
    "%s: the role is exposed but writes are blocked",
    (roleValue) => {
      mount();
      act(() => {
        complete(session(roleValue));
      });
      expect(role).toBe(roleValue);
      expect(canWrite).toBe(false);
    }
  );

  it("no-company / staff sessions report no company role", () => {
    mount();
    act(() => {
      complete(session(null, { tenantId: null, platformAdmin: true }));
    });
    expect(role).toBeNull();
    expect(canWrite).toBe(false);
  });

  it("reacts to the session changing after mount", () => {
    mount();
    act(() => {
      complete(session("company_admin"));
    });
    expect(role).toBe("company_admin");
    act(() => {
      complete(session("viewer"));
    });
    expect(role).toBe("viewer");
    expect(canWrite).toBe(false);
  });
});

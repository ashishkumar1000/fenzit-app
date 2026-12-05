/**
 * Session.isOwner (plan 28-20): parse, change detection and revoke. A stored,
 * missing or non-boolean value must never become a truthy "tracked" flag.
 */
import React from "react";
import { act, create } from "react-test-renderer";
import {
  expireSession,
  getSession,
  parseSession,
  revokeCompanyAccess,
  updateSessionIfChanged,
  useAuth,
} from "./useAuth";
import type { Session } from "./useAuth";

const base = { role: "company_admin", tenantId: "t1", platformAdmin: false };

describe("parseSession isOwner", () => {
  it.each([
    [true, true],
    [false, false],
  ])("keeps a stored boolean %s", (stored, expected) => {
    expect(parseSession({ ...base, isOwner: stored })?.isOwner).toBe(expected);
  });

  it.each([
    ["missing (older build)", undefined],
    ["null", null],
    ["a string 'false'", "false"],
    ["a string 'true'", "true"],
    ["the number 1", 1],
    ["the number 0", 0],
    ["an object", {}],
    ["an array", []],
  ])("%s becomes null, never tracked", (_n, stored) => {
    const raw: Record<string, unknown> = { ...base };
    if (stored !== undefined) raw.isOwner = stored;
    const parsed = parseSession(raw);
    expect(parsed).not.toBeNull();
    expect(parsed?.isOwner).toBeNull();
  });

  it("still rejects a bad role even with a valid isOwner", () => {
    expect(
      parseSession({ ...base, role: "superuser", isOwner: false })
    ).toBeNull();
  });
});

let complete!: (s: Session) => void;
function Probe() {
  complete = useAuth().complete;
  return null;
}
const sess = (isOwner: boolean | null) => ({ ...base, isOwner }) as Session;

describe("the store with isOwner", () => {
  beforeEach(() => {
    act(() => {
      create(<Probe />);
    });
    act(() => expireSession());
  });

  it("updateSessionIfChanged reports a change when only isOwner differs", () => {
    act(() => complete(sess(null)));
    expect(updateSessionIfChanged(sess(null))).toBe(false);
    expect(updateSessionIfChanged(sess(false))).toBe(true);
    expect(updateSessionIfChanged(sess(false))).toBe(false);
    expect(updateSessionIfChanged(sess(true))).toBe(true);
    expect(getSession()?.isOwner).toBe(true);
  });

  it("revokeCompanyAccess sets isOwner to null", () => {
    act(() => complete(sess(false)));
    act(() => revokeCompanyAccess());
    expect(getSession()).toEqual({
      role: null,
      tenantId: null,
      platformAdmin: false,
      isOwner: null,
    });
  });

  it("an update while signed out is ignored", () => {
    expect(updateSessionIfChanged(sess(true))).toBe(false);
    expect(getSession()).toBeNull();
  });
});

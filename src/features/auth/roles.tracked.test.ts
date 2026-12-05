/**
 * isTrackedMember (plan 28-20): an admin or viewer who is NOT the owner is
 * tracked. Anything not known to be non-owner (null) is never tracked.
 */
import { isTrackedMember } from "./roles";

describe("isTrackedMember", () => {
  it.each(["company_admin", "viewer"] as const)(
    "%s with isOwner false is tracked",
    (role) => {
      expect(isTrackedMember({ role, isOwner: false })).toBe(true);
    }
  );

  it.each(["company_admin", "viewer"] as const)(
    "%s with isOwner null (not synced yet) is not tracked",
    (role) => {
      expect(isTrackedMember({ role, isOwner: null })).toBe(false);
    }
  );

  it.each(["company_admin", "viewer"] as const)(
    "%s who is the owner is not tracked",
    (role) => {
      expect(isTrackedMember({ role, isOwner: true })).toBe(false);
    }
  );

  it.each([false, null, true])(
    "an employee is never 'tracked' here (isOwner %s) - they have their own app",
    (isOwner) => {
      expect(isTrackedMember({ role: "employee", isOwner })).toBe(false);
    }
  );

  it("no role is not tracked", () => {
    expect(isTrackedMember({ role: null, isOwner: false })).toBe(false);
  });

  it("no session is not tracked", () => {
    expect(isTrackedMember(null)).toBe(false);
    expect(isTrackedMember(undefined)).toBe(false);
  });
});

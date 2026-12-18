import { firstName, formatPhone, formatRole } from "./format";

describe("formatRole — plain names, never the wire value", () => {
  it.each([
    ["company_admin", "Admin"],
    ["employee", "Employee"],
    ["viewer", "Viewer"],
  ])("%s -> %s", (role, label) => {
    expect(formatRole(role)).toBe(label);
  });

  it.each([
    null,
    undefined,
    "",
    "owner",
    "technician",
    "platform_admin",
    "Company_Admin",
  ])("shows nothing for %p rather than a raw code", (role) => {
    expect(formatRole(role)).toBe("");
  });
});

describe("firstName — greeting helper", () => {
  it("returns the first word of a multi-word name", () => {
    expect(firstName("Ravi Kumar")).toBe("Ravi");
    expect(firstName("Asha")).toBe("Asha");
  });

  it("returns null for a missing name so callers render the nameless greeting", () => {
    expect(firstName(null)).toBeNull();
  });
});

describe("formatPhone — dial code and number joined once", () => {
  it("joins the stored parts with a single space", () => {
    expect(formatPhone({ countryCode: "+91", phoneNumber: "9000000000" })).toBe(
      "+91 9000000000"
    );
  });
});

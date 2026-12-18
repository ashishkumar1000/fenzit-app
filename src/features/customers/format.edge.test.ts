/**
 * Customer display formatters — singular/plural job counts, invalid date
 * fallbacks, and the location/phone composition rules.
 */
import {
  customerLocation,
  customerPhone,
  formatShortDate,
  jobCountLabel,
} from "./format";

describe("customer format edges", () => {
  it.each([
    [0, "No jobs"],
    [1, "1 job"],
    [2, "2 jobs"],
    [17, "17 jobs"],
  ])("formats %s jobs as %s", (count, expected) => {
    expect(jobCountLabel(count)).toBe(expected);
  });

  it("returns an empty string for an unparseable date and formats a valid one", () => {
    expect(formatShortDate("not-a-date")).toBe("");
    const localNoon = new Date(2025, 5, 12, 12, 0).toISOString();
    expect(formatShortDate(localNoon)).toBe("12 Jun 25");
  });

  it("omits the separator when only one location part exists", () => {
    expect(customerLocation({ city: "Chennai", address: null })).toBe(
      "Chennai"
    );
    expect(customerLocation({ city: null, address: "12 MG Road" })).toBe(
      "12 MG Road"
    );
    expect(customerLocation({ city: "", address: "" })).toBe("");
  });

  it("joins the dial code and number with one space", () => {
    expect(
      customerPhone({ countryCode: "+91", phoneNumber: "9000000002" })
    ).toBe("+91 9000000002");
  });
});

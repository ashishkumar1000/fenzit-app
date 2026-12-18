/**
 * The two pure helpers behind the subscription roadblock (`subscriptionDate.ts`).
 *
 * The expiry rule is FAIL SAFE: a missing or unreadable date never blocks the
 * owner, while the boundary instant itself counts as expired (no grace). The
 * date line is IST by hand (Hermes' Intl is not trusted), so the cases that
 * matter are the ones where UTC and IST disagree about the calendar day.
 */
import { formatExpiryDateIst, isSubscriptionExpired } from "./subscriptionDate";

const END = "2026-11-08T00:00:00.000Z";
const END_MS = Date.parse(END);

describe("isSubscriptionExpired", () => {
  it("is false when the company has no end date", () => {
    expect(isSubscriptionExpired(null, Date.now())).toBe(false);
    expect(isSubscriptionExpired(undefined, Date.now())).toBe(false);
    expect(isSubscriptionExpired("", Date.now())).toBe(false);
  });

  it("fails safe on a date that cannot be read", () => {
    expect(isSubscriptionExpired("not-a-date", Date.now())).toBe(false);
    expect(isSubscriptionExpired("2026-13-45T99:99:99Z", Date.now())).toBe(
      false
    );
  });

  it("is false one millisecond before the end instant", () => {
    expect(isSubscriptionExpired(END, END_MS - 1)).toBe(false);
  });

  it("is true exactly at the end instant (the boundary has no grace)", () => {
    expect(isSubscriptionExpired(END, END_MS)).toBe(true);
  });

  it("is true one millisecond after the end instant", () => {
    expect(isSubscriptionExpired(END, END_MS + 1)).toBe(true);
  });

  it("accepts a plain date-only value from an older backend", () => {
    // "2026-11-07" parses as UTC midnight, so 06:00 UTC on the 7th is expired.
    expect(
      isSubscriptionExpired("2026-11-07", Date.parse("2026-11-07T06:00:00Z"))
    ).toBe(true);
    expect(
      isSubscriptionExpired("2026-11-07", Date.parse("2026-11-06T23:59:59Z"))
    ).toBe(false);
  });
});

describe("formatExpiryDateIst", () => {
  it("renders a UTC midnight timestamp as the same IST calendar day", () => {
    expect(formatExpiryDateIst(END)).toBe("8 Nov 2026");
  });

  it("rolls the day forward when UTC is still the previous evening in IST", () => {
    // 20:00 UTC on 7 Nov is 01:30 IST on 8 Nov.
    expect(formatExpiryDateIst("2026-11-07T20:00:00.000Z")).toBe("8 Nov 2026");
  });

  it("keeps the earlier day until 18:30 UTC, when IST crosses midnight", () => {
    expect(formatExpiryDateIst("2026-11-07T18:29:59.000Z")).toBe("7 Nov 2026");
    expect(formatExpiryDateIst("2026-11-07T18:30:00.000Z")).toBe("8 Nov 2026");
  });

  it("rolls the year forward across the IST new year", () => {
    // 19:00 UTC on 31 Dec 2026 is 00:30 IST on 1 Jan 2027.
    expect(formatExpiryDateIst("2026-12-31T19:00:00.000Z")).toBe("1 Jan 2027");
  });

  it("uses no zero padding on the day", () => {
    expect(formatExpiryDateIst("2026-03-05T00:00:00.000Z")).toBe("5 Mar 2026");
  });

  it("returns null when the line should be hidden", () => {
    expect(formatExpiryDateIst(null)).toBeNull();
    expect(formatExpiryDateIst(undefined)).toBeNull();
    expect(formatExpiryDateIst("")).toBeNull();
    expect(formatExpiryDateIst("not-a-date")).toBeNull();
  });
});

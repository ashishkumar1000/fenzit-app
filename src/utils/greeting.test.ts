/**
 * greetingForNow — the device-clock time-of-day greeting boundaries:
 * morning < 12:00, afternoon < 17:00, evening from 17:00 onwards.
 */
import { greetingForNow } from "./greeting";

describe("greetingForNow", () => {
  it.each([
    [0, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [16, "Good afternoon"],
    [17, "Good evening"],
    [23, "Good evening"],
  ])("at %i:00 says %s", (hour, expected) => {
    const now = new Date(2026, 11, 18, hour, 0, 0);
    expect(greetingForNow(now)).toBe(expected);
  });

  it("uses the minute boundary at 11:59 vs 12:00", () => {
    expect(greetingForNow(new Date(2026, 11, 18, 11, 59, 59))).toBe(
      "Good morning"
    );
    expect(greetingForNow(new Date(2026, 11, 18, 12, 0, 0))).toBe(
      "Good afternoon"
    );
    expect(greetingForNow(new Date(2026, 11, 18, 16, 59, 59))).toBe(
      "Good afternoon"
    );
    expect(greetingForNow(new Date(2026, 11, 18, 17, 0, 0))).toBe(
      "Good evening"
    );
  });
});

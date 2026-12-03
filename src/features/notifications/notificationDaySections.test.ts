/**
 * Pins the inbox date grouping: the four IST buckets, their boundaries, the
 * omission of empty sections, input-order preservation, and the two shapes
 * that would otherwise crash a naive `Date.parse` (undated + clock skew).
 */
import {
  groupCardsByDay,
  notificationDayBucket,
  NOTIFICATION_DAY_TITLES,
} from "./notificationDaySections";

/** 2026-11-29 12:00 IST — the pinned "now" every case is measured from. */
const NOW = new Date("2026-11-29T06:30:00.000Z");

/** An instant `days` before NOW at the same IST wall clock. */
function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 86_400_000).toISOString();
}

describe("notificationDayBucket", () => {
  it("files the same IST day under today", () => {
    expect(notificationDayBucket(NOW.toISOString(), NOW)).toBe("today");
    // 00:05 IST today is still today, not yesterday.
    expect(notificationDayBucket("2026-11-28T18:35:00.000Z", NOW)).toBe(
      "today"
    );
  });

  it("files the previous IST day under yesterday", () => {
    expect(notificationDayBucket(daysAgo(1), NOW)).toBe("yesterday");
    // 23:59 IST yesterday — hours ago, but the day has turned.
    expect(notificationDayBucket("2026-11-28T18:29:00.000Z", NOW)).toBe(
      "yesterday"
    );
  });

  it("files 2–6 days back under earlier this week", () => {
    expect(notificationDayBucket(daysAgo(2), NOW)).toBe("week");
    expect(notificationDayBucket(daysAgo(6), NOW)).toBe("week");
  });

  it("files a week and beyond under earlier", () => {
    expect(notificationDayBucket(daysAgo(7), NOW)).toBe("earlier");
    expect(notificationDayBucket(daysAgo(40), NOW)).toBe("earlier");
  });

  it("clamps a future timestamp (clock skew) to today", () => {
    expect(notificationDayBucket(daysAgo(-1), NOW)).toBe("today");
  });

  it("files an unparseable timestamp under earlier rather than throwing", () => {
    expect(notificationDayBucket("not-a-date", NOW)).toBe("earlier");
  });
});

describe("groupCardsByDay", () => {
  const card = (id: string, iso: string) => ({ key: id, latestCreatedAt: iso });

  it("returns sections in display order with their headings", () => {
    const sections = groupCardsByDay(
      [card("a", daysAgo(0)), card("b", daysAgo(30)), card("c", daysAgo(3))],
      NOW
    );
    expect(sections.map((s) => s.title)).toEqual([
      NOTIFICATION_DAY_TITLES.today,
      NOTIFICATION_DAY_TITLES.week,
      NOTIFICATION_DAY_TITLES.earlier,
    ]);
  });

  it("omits sections with no cards", () => {
    const sections = groupCardsByDay([card("a", daysAgo(0))], NOW);
    expect(sections).toHaveLength(1);
    expect(sections[0].key).toBe("today");
  });

  it("preserves the newest-first order inside a section", () => {
    const sections = groupCardsByDay(
      [card("newest", daysAgo(0)), card("older", "2026-11-28T20:00:00.000Z")],
      NOW
    );
    expect(sections[0].data.map((c) => c.key)).toEqual(["newest", "older"]);
  });

  it("returns nothing for an empty inbox and does not mutate its input", () => {
    expect(groupCardsByDay([], NOW)).toEqual([]);
    const cards = [card("a", daysAgo(0))];
    const copy = [...cards];
    groupCardsByDay(cards, NOW);
    expect(cards).toEqual(copy);
  });
});

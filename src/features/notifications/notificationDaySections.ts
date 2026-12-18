/**
 * notificationDaySections — the inbox's date grouping (2026-11 revamp).
 *
 * The inbox used to be one flat newest-first run of cards: a card from three
 * days ago looked exactly as urgent as one from ten minutes ago. Grouping by
 * IST day gives the list a spine the eye can use ("Today" is the part that
 * needs attention; everything below is history).
 *
 * Buckets, in order:
 *   Today            — the IST calendar day of `now`
 *   Yesterday        — the IST day before
 *   Earlier this week— 2–6 IST days back (the last week, not a calendar week:
 *                      "this week" on a Monday would otherwise be empty)
 *   Earlier          — 7+ days back, and undated/drifted rows
 *
 * Day math is the shared `daysOverdue` IST helper, NOT the device clock, so a
 * phone set to another timezone still files a 00:30 IST row under today (the
 * same assumption every attendance/report date in the app makes). A future
 * timestamp (clock skew on the server) clamps to Today rather than inventing
 * a new section above it.
 *
 * Pure: no React, no network, injectable `now`.
 */
import { daysOverdue } from "../../utils";

export type NotificationDaySectionKey =
  "today" | "yesterday" | "week" | "earlier";

export interface NotificationDaySection<T> {
  key: NotificationDaySectionKey;
  /** The visible section heading: "Today", "Yesterday"… */
  title: string;
  data: T[];
}

/** The headings in display order — also the filter's own vocabulary. */
export const NOTIFICATION_DAY_TITLES: Record<
  NotificationDaySectionKey,
  string
> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Earlier this week",
  earlier: "Earlier",
};

/** Which bucket an instant belongs in, relative to `now`. */
export function notificationDayBucket(
  iso: string,
  now: Date = new Date()
): NotificationDaySectionKey {
  const days = daysOverdue(iso, now.toISOString());
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days <= 6) return "week";
  return "earlier";
}

/**
 * Group already-sorted cards into day sections, newest section first.
 *
 * Input order inside a section is preserved (the caller's merge is already
 * newest-first), and empty sections are omitted — a young inbox shows only
 * "Today", no hollow headings.
 */
export function groupCardsByDay<T extends { latestCreatedAt: string }>(
  cards: T[],
  now: Date = new Date()
): NotificationDaySection<T>[] {
  const buckets = new Map<NotificationDaySectionKey, T[]>();
  for (const card of cards) {
    const key = notificationDayBucket(card.latestCreatedAt, now);
    const rows = buckets.get(key);
    if (rows) rows.push(card);
    else buckets.set(key, [card]);
  }
  const order: NotificationDaySectionKey[] = [
    "today",
    "yesterday",
    "week",
    "earlier",
  ];
  return order.flatMap((key) => {
    const data = buckets.get(key);
    return data ? [{ key, title: NOTIFICATION_DAY_TITLES[key], data }] : [];
  });
}

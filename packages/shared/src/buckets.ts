// Pure date/bucketing logic, no db access. A "day" only exists in a time zone, so every function takes the zone first
// and works on instants: a day starts at the zone's midnight, which makes some days 23 or 25 hours long.

import {
  addDays as addDayKeys,
  addMonths as addMonthKeys,
  dayKey,
  dayStart,
  isDayKey,
  startOfMonth as startOfMonthKey,
  startOfWeek as startOfWeekKey,
  type Zone,
} from "@track/core/pure";

export type Span = { startedAt: string; endedAt: string | null };
export type Bucket = { start: Date; end: Date };

/** Calendar arithmetic: midnight of the day `n` days after the one `d` falls on (DST-safe). */
export function addDays(zone: Zone, d: Date, n: number): Date {
  return dayStart(zone, addDayKeys(dayKey(zone, d), n));
}

/** Midnight of the day `d` falls on. */
export function startOfDay(zone: Zone, d: Date): Date {
  return dayStart(zone, dayKey(zone, d));
}

/** Monday 00:00 of the week containing `d`. */
export function startOfWeek(zone: Zone, d: Date): Date {
  return dayStart(zone, startOfWeekKey(dayKey(zone, d)));
}

export function startOfMonth(zone: Zone, d: Date): Date {
  return dayStart(zone, startOfMonthKey(dayKey(zone, d)));
}

/** The first of the month, `n` months after the one `d` falls on. */
export function addMonths(zone: Zone, d: Date, n: number): Date {
  return dayStart(zone, addMonthKeys(dayKey(zone, d), n));
}

/** `YYYY-MM-DD` of the day `d` falls on. */
export function formatDate(zone: Zone, d: Date): string {
  return dayKey(zone, d);
}

/** Midnight of a `YYYY-MM-DD` string (the string must be a valid date). */
export function parseDate(zone: Zone, s: string): Date {
  return dayStart(zone, s);
}

/** Whether `s` is a real `YYYY-MM-DD` day. */
export const validDate = isDayKey;

/** Milliseconds of `span` inside `bucket`; a running span counts up to `now`. */
export function overlapMs(span: Span, bucket: Bucket, now: Date): number {
  const from = Math.max(new Date(span.startedAt).getTime(), bucket.start.getTime());
  const to = Math.min(span.endedAt ? new Date(span.endedAt).getTime() : now.getTime(), bucket.end.getTime());
  return Math.max(0, to - from);
}

/** Tracked milliseconds per bucket. Spans are clipped at bucket boundaries, so an entry crossing midnight is split. */
export function bucketTotals(spans: Span[], buckets: Bucket[], now: Date): number[] {
  return buckets.map((b) => spans.reduce((sum, s) => sum + overlapMs(s, b, now), 0));
}

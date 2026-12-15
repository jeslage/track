// Pure numbers behind the dashboard widgets (no db). Days only exist in a zone, so the zone comes first.

import { dayKey, type Zone } from "@track/core/pure";
import { addDays, type Bucket, bucketTotals, type Span, startOfDay } from "@/lib/buckets";

export type DailyTotal = { key: string; ms: number };

/** Tracked time per day for `days` consecutive days starting at the day `from` falls on (a running span counts up to `now`). */
export function dailyTotals(spans: Span[], zone: Zone, from: Date, days: number, now: Date): DailyTotal[] {
  const buckets: (Bucket & { key: string })[] = [];
  for (let i = 0, start = startOfDay(zone, from); i < days; i++) {
    const end = addDays(zone, start, 1);
    buckets.push({ start, end, key: dayKey(zone, start) });
    start = end;
  }
  const totals = bucketTotals(spans, buckets, now);
  return buckets.map((b, i) => ({ key: b.key, ms: totals[i] }));
}

/** Monday = 0 … Sunday = 6, of a zone-free `YYYY-MM-DD` day. */
export function weekdayIndex(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Average tracked time per weekday (Monday first) over the given days, counting days with nothing tracked as zero. */
export function weekdayAverages(daily: DailyTotal[]): number[] {
  const sums = Array<number>(7).fill(0);
  const counts = Array<number>(7).fill(0);
  for (const d of daily) {
    const i = weekdayIndex(d.key);
    sums[i] += d.ms;
    counts[i]++;
  }
  return sums.map((s, i) => (counts[i] ? s / counts[i] : 0));
}

/** 0 for nothing, 1 to 4 by how a day compares with the busiest one (a quarter steps each). */
export function heatLevel(ms: number, maxMs: number): 0 | 1 | 2 | 3 | 4 {
  if (ms <= 0 || maxMs <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((ms / maxMs) * 4))) as 1 | 2 | 3 | 4;
}

/** The days laid out for a heatmap: columns are weeks (Monday first), rows weekdays; leading and trailing cells are null. */
export function heatWeeks(daily: DailyTotal[]): (DailyTotal | null)[][] {
  if (daily.length === 0) return [];
  const lead = weekdayIndex(daily[0].key);
  const cells: (DailyTotal | null)[] = [...Array<null>(lead).fill(null), ...daily];
  while (cells.length % 7) cells.push(null);
  const weeks: (DailyTotal | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** What the entry-listing widgets need of an entry (the real ones are `TimerEntry`s). */
export type ViewEntry = {
  id: string;
  project: string;
  clientColor: string | null;
  description: string | null;
  startedAt: string;
  endedAt: string | null;
  durationMs: number;
};

// Pure numbers behind the dashboard widgets (no db). Days only exist in a zone, so the zone comes first.

import { dayKey, startOfWeek, toZonedInput, type Zone } from "@track/core/pure";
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

/** ISO 8601 week number (Monday first, week 1 holds the year's first Thursday) of a zone-free `YYYY-MM-DD` day. */
export function isoWeek(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + 3 - weekdayIndex(key)); // the Thursday of this week
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  firstThursday.setUTCDate(firstThursday.getUTCDate() + 3 - weekdayIndex(dayKeyOf(firstThursday)));
  return 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
}
const dayKeyOf = (d: Date) => d.toISOString().slice(0, 10);

/** Consecutive days grouped by calendar week: `start` is the index of the week's first day in the list, `count` how many days of it are in it (a period may cut a week). */
export type WeekGroup = { week: number; start: number; count: number };
export function weekGroups(keys: string[]): WeekGroup[] {
  const groups: (WeekGroup & { monday: string })[] = [];
  keys.forEach((key, i) => {
    const monday = startOfWeek(key);
    const last = groups[groups.length - 1];
    if (last && last.monday === monday) last.count++;
    else groups.push({ week: isoWeek(key), start: i, count: 1, monday });
  });
  return groups.map(({ week, start, count }) => ({ week, start, count }));
}

export type ProjectSeries = { id: string; key: string; name: string; color: string | null; ms: number };
/** One stretch of work inside a day, in minutes on the zone's clock (0 to 1440); `series` indexes `Schedule.series`. */
export type DayBlock = { from: number; to: number; series: number };
export type ScheduleDay = { key: string; label: string; today: boolean; ms: number; blocks: DayBlock[] };
export type Schedule = {
  /** The projects drawn, largest first; with more than `maxSeries` the rest are one `other` series at the end. */
  series: (ProjectSeries & { other?: true })[];
  days: ScheduleDay[];
  weeks: WeekGroup[];
  /** The mean first start and last end of the days with work, in minutes on the clock; null when nothing was tracked. */
  average: { start: number; end: number } | null;
  /** The y-axis in whole hours: `from` to `to`, a gridline every `step`. */
  axis: { from: number; to: number; step: number };
};

/** The mean first start and mean last end over the days that have blocks (rounded to whole minutes), or null. */
export function averageDay(days: { blocks: DayBlock[] }[]): Schedule["average"] {
  const worked = days.filter((d) => d.blocks.length > 0);
  if (worked.length === 0) return null;
  const mean = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  return {
    start: mean(worked.map((d) => Math.min(...d.blocks.map((b) => b.from)))),
    end: mean(worked.map((d) => Math.max(...d.blocks.map((b) => b.to)))),
  };
}

/** The window of the day to draw: at least 08:00 to 18:00, widened to the whole hours that hold all the work. */
export function dayAxis(blocks: DayBlock[]): Schedule["axis"] {
  let from = 8;
  let to = 18;
  for (const b of blocks) {
    from = Math.min(from, Math.floor(b.from / 60));
    to = Math.max(to, Math.ceil(b.to / 60));
  }
  const span = to - from;
  return { from, to, step: span <= 6 ? 1 : span <= 12 ? 2 : span <= 18 ? 3 : 4 };
}

/**
 * When the work happened: per day of the period, one block per stretch (an entry, clipped at the zone's midnights; a
 * running one counts up to `now`), placed by the zone's clock. Projects beyond the `maxSeries` largest share one
 * "other" colour so the colours stay tellable apart.
 */
export function daySchedule(
  zone: Zone,
  entries: (Span & { projectId: string; key: string; name: string; color: string | null })[],
  days: (Bucket & { key: string; label: string; today: boolean })[],
  now: Date,
  maxSeries = 6,
): Schedule {
  const clock = (d: Date) => {
    const [h, m] = toZonedInput(zone, d).slice(11).split(":").map(Number);
    return h * 60 + m;
  };
  const totals = new Map<string, ProjectSeries>();
  const pieces: { project: string; day: number; from: number; to: number; ms: number }[] = [];
  for (const e of entries) {
    const start = new Date(e.startedAt).getTime();
    const end = e.endedAt ? new Date(e.endedAt).getTime() : now.getTime();
    days.forEach((d, day) => {
      const s = Math.max(start, d.start.getTime());
      const t = Math.min(end, d.end.getTime());
      if (t <= s) return;
      const from = clock(new Date(s));
      const to = t === d.end.getTime() ? 1440 : clock(new Date(t));
      const p = totals.get(e.projectId) ?? { id: e.projectId, key: e.key, name: e.name, color: e.color, ms: 0 };
      p.ms += t - s;
      totals.set(e.projectId, p);
      pieces.push({ project: e.projectId, day, from, to: Math.max(to, from + 1), ms: t - s });
    });
  }
  const ranked = [...totals.values()].sort((a, b) => b.ms - a.ms || a.key.localeCompare(b.key));
  const head = ranked.length > maxSeries ? ranked.slice(0, maxSeries - 1) : ranked;
  const rest = ranked.length > maxSeries ? ranked.slice(maxSeries - 1) : [];
  const series: Schedule["series"] = [...head];
  if (rest.length) {
    series.push({ id: "other", key: "", name: "", color: null, ms: rest.reduce((a, r) => a + r.ms, 0), other: true });
  }
  const index = new Map(head.map((p, i) => [p.id, i]));
  const scheduled: ScheduleDay[] = days.map((d) => ({ key: d.key, label: d.label, today: d.today, ms: 0, blocks: [] }));
  for (const p of pieces) {
    const day = scheduled[p.day];
    day.ms += p.ms;
    day.blocks.push({ from: p.from, to: p.to, series: index.get(p.project) ?? head.length });
  }
  for (const d of scheduled) d.blocks.sort((a, b) => a.from - b.from || a.to - b.to);
  return {
    series,
    days: scheduled,
    weeks: weekGroups(days.map((d) => d.key)),
    average: averageDay(scheduled),
    axis: dayAxis(scheduled.flatMap((d) => d.blocks)),
  };
}

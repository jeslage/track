import { dayKey, type Zone } from "@track/core/pure";

/** What the timeline needs of an entry. */
export type TimelineEntry = { startedAt: string; endedAt: string | null; durationMs: number };

/** An entry, or the idle time between it and the entry before it that day. */
export type TimelineItem<E> =
  | { kind: "entry"; entry: E }
  | { kind: "gap"; ms: number /** Start of the entry after the gap (a stable key). */; until: string };

export type DayGroup<E> = {
  /** `YYYY-MM-DD` in the zone. */
  day: string;
  /** Sum of the entries' durations; an entry counts on the day it started. */
  totalMs: number;
  /** Newest first, with gaps in between. */
  items: TimelineItem<E>[];
};

/** Idle time shorter than this isn't shown. */
export const MIN_GAP_MS = 15 * 60_000;

/** The day an entry belongs to: the one it started in. */
export const entryDay = (zone: Zone, entry: { startedAt: string }) => dayKey(zone, entry.startedAt);

/**
 * Entries grouped by day in `zone`, in the order given (newest first expected). Between two entries of one day a
 * gap item appears when they are at least `minGapMs` apart (an older entry that is still running has no end, so no gap).
 */
export function groupByDay<E extends TimelineEntry>(entries: E[], zone: Zone, minGapMs = MIN_GAP_MS): DayGroup<E>[] {
  const groups = new Map<string, DayGroup<E>>();
  const previous = new Map<string, E>();
  for (const entry of entries) {
    const day = entryDay(zone, entry);
    let group = groups.get(day);
    if (!group) {
      group = { day, totalMs: 0, items: [] };
      groups.set(day, group);
    }
    const newer = previous.get(day);
    if (newer && entry.endedAt) {
      const ms = new Date(newer.startedAt).getTime() - new Date(entry.endedAt).getTime();
      if (ms >= minGapMs) group.items.push({ kind: "gap", ms, until: newer.startedAt });
    }
    group.items.push({ kind: "entry", entry });
    group.totalMs += entry.durationMs;
    previous.set(day, entry);
  }
  return [...groups.values()];
}

export type ColorShare = { color: string | null; ms: number };

/** A day's time per client color, biggest first, for the day header's split bar. Zero-length time is left out. */
export function colorShares(entries: { clientColor: string | null; durationMs: number }[]): ColorShare[] {
  const by = new Map<string | null, number>();
  for (const e of entries) by.set(e.clientColor, (by.get(e.clientColor) ?? 0) + e.durationMs);
  return [...by]
    .filter(([, ms]) => ms > 0)
    .map(([color, ms]) => ({ color, ms }))
    .sort((a, b) => b.ms - a.ms);
}

/** Pixels per hour on the rail, and the bounds that keep short entries readable and a forgotten timer from taking over. */
const PX_PER_HOUR = 28;
const ENTRY_PX = { min: 64, max: 240 };
const GAP_PX = { min: 28, max: 56 };

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Height of an entry's segment on the rail: proportional to its duration, within bounds. */
export const entryHeight = (ms: number) =>
  Math.round(clamp((ms / 3_600_000) * PX_PER_HOUR, ENTRY_PX.min, ENTRY_PX.max));

/** Height of an idle gap on the rail: proportional too, but capped so the day stays compact. */
export const gapHeight = (ms: number) => Math.round(clamp((ms / 3_600_000) * PX_PER_HOUR, GAP_PX.min, GAP_PX.max));

/** What the per-day, per-project summary needs of an entry. */
export type SummaryEntry = TimelineEntry & {
  projectId: string;
  key: string;
  project: string;
  client: string | null;
  clientColor: string | null;
  description: string | null;
  running: boolean;
  /** Whose it is, when it isn't yours. */
  person: string | null;
};

export type ProjectDaySum = {
  projectId: string;
  key: string;
  project: string;
  client: string | null;
  clientColor: string | null;
  person: string | null;
  totalMs: number;
  count: number;
  /** Trimmed, without duplicates, oldest entry first. */
  descriptions: string[];
  /** At least one entry is still running, so the total is "so far". */
  running: boolean;
};

export type DaySummary = { day: string; totalMs: number; rows: ProjectDaySum[] };

/**
 * Entries summed per day and project in `zone` (an entry counts on the day it started, like the timeline). Days come
 * newest first; within a day the biggest project comes first.
 * Other people's time on the same project is a row of its own, so it never ends up in your hours.
 */
export function sumByDayProject(entries: SummaryEntry[], zone: Zone): DaySummary[] {
  const days = new Map<string, { day: string; totalMs: number; rows: Map<string, ProjectDaySum> }>();
  // Oldest first, so descriptions read in the order the work happened.
  const ordered = [...entries].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  for (const e of ordered) {
    const day = entryDay(zone, e);
    let d = days.get(day);
    if (!d) {
      d = { day, totalMs: 0, rows: new Map() };
      days.set(day, d);
    }
    const rowKey = `${e.projectId}\u0000${e.person ?? ""}`;
    let row = d.rows.get(rowKey);
    if (!row) {
      row = {
        projectId: e.projectId,
        key: e.key,
        project: e.project,
        client: e.client,
        clientColor: e.clientColor,
        person: e.person,
        totalMs: 0,
        count: 0,
        descriptions: [],
        running: false,
      };
      d.rows.set(rowKey, row);
    }
    row.totalMs += e.durationMs;
    row.count += 1;
    row.running ||= e.running;
    d.totalMs += e.durationMs;
    const text = e.description?.trim();
    if (text && !row.descriptions.includes(text)) row.descriptions.push(text);
  }
  return [...days.values()]
    .sort((a, b) => b.day.localeCompare(a.day))
    .map(({ day, totalMs, rows }) => ({
      day,
      totalMs,
      rows: [...rows.values()].sort((a, b) => b.totalMs - a.totalMs || a.key.localeCompare(b.key)),
    }));
}

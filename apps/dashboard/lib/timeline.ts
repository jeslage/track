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

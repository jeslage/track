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

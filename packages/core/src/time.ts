import { parseDuration, parsePlanned } from "./pure";

/** Length of a working day in hours, for planned days and the reports' Days column: $TRACK_HOURS_PER_DAY, default 8. */
export function workdayHours(): number {
  const hours = Number(process.env.TRACK_HOURS_PER_DAY);
  return hours > 0 && hours <= 24 ? hours : 8;
}

/** Planned time from user input → whole minutes (`parsePlanned` with a working day of `workdayHours()` by default). */
export const parseHours = (input: string, hoursPerDay = workdayHours()): number | undefined =>
  parsePlanned(input, hoursPerDay);

/** Share of the planned minutes used by `usedMs` (1 = 100%, may exceed it); null without a budget. */
export const plannedUsage = (usedMs: number, plannedMinutes: number | null | undefined): number | null =>
  plannedMinutes ? usedMs / (plannedMinutes * 60_000) : null;

/**
 * A point in time from user input: "09:30" (on `day`, default today), "15m ago", "2h ago", or an ISO date/time.
 * Returns undefined when it can't be parsed.
 */
export function parseAt(input: string, now = new Date(), day = now): Date | undefined {
  const text = input.trim();
  const ago = text.match(/^(.+?)\s+ago$/i);
  if (ago) {
    const ms = parseDuration(ago[1]!);
    return ms === undefined ? undefined : new Date(now.getTime() - ms);
  }
  const clock = text.match(/^(\d{1,2}):(\d{2})$/);
  if (clock) {
    const [h, min] = [Number(clock[1]), Number(clock[2])];
    if (h > 23 || min > 59) return undefined;
    const d = new Date(day);
    d.setHours(h, min, 0, 0);
    return d;
  }
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

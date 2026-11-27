import { getMeta } from "./meta";
import {
  dayKey,
  dayStartAt,
  formatClock,
  parseDuration,
  parsePlanned,
  parseZonedInput,
  resolveZone,
  type Zone,
  zonedInstant,
} from "./pure";

/** `meta` key of the zone this database's person works in (`track config timezone`, the local dashboard's Preferences). */
export const ZONE_META_KEY = "display.zone";

/**
 * The zone of this process's person, for the CLI and the local dashboard: `$TRACK_TZ`, else the zone set with
 * `track config timezone`, else the device's. A bad value is skipped, never an error.
 */
export function localZone(): Zone {
  let stored: string | undefined;
  try {
    stored = getMeta(ZONE_META_KEY);
  } catch {
    // no database registered (a pure caller): the device's zone
  }
  return resolveZone(process.env.TRACK_TZ, stored);
}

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
export function parseAt(input: string, now = new Date(), day = now, zone: Zone = localZone()): Date | undefined {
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
    const [y, m, dd] = dayKey(zone, day).split("-").map(Number);
    return zonedInstant(zone, y!, m!, dd!, h, min);
  }
  // A date or date and time without an offset is read on the zone's clock, not the machine's.
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return parseZonedInput(zone, `${text}T00:00`);
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(text)) return parseZonedInput(zone, text);
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/** Midnight of the day `d` falls on in the zone. */
export const startOfDay = (d = new Date(), zone: Zone = localZone()) => dayStartAt(zone, d);

/** `HH:mm` of an instant on the zone's clock. */
export const clock = (iso: string, zone: Zone = localZone()) => formatClock(zone, iso);

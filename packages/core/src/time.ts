/** "1h30", "90m", "2h", "45" (minutes) → milliseconds. */
export function parseDuration(input: string): number | undefined {
  const m = input.trim().match(/^(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+)m?)?$/i);
  if (!m || (!m[1] && !m[2])) return undefined;
  return Math.round((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60_000);
}

/** Length of a working day in hours, for planned days and the reports' Days column: $TRACK_HOURS_PER_DAY, default 8. */
export function workdayHours(): number {
  const hours = Number(process.env.TRACK_HOURS_PER_DAY);
  return hours > 0 && hours <= 24 ? hours : 8;
}

/**
 * Planned time from user input → whole minutes, undefined if unparseable. Hours: "40", "7.5", "7,5", "7:30", "7h30".
 * Working days (not 24h): "40d", "5 days", "2d 4h" (a day is `hoursPerDay`, default `workdayHours()`).
 */
export function parseHours(input: string, hoursPerDay = workdayHours()): number | undefined {
  const days = input.trim().match(/^(\d+(?:[.,]\d+)?)\s*d(?:ays?)?(?:\s+(.+)|(?=\d)(.+))?$/i);
  if (days) {
    const rest = days[2] ?? days[3];
    const extra = rest === undefined ? 0 : parseClock(rest);
    if (extra === undefined) return undefined;
    return Math.round(Number(days[1].replace(",", ".")) * hoursPerDay * 60) + extra;
  }
  return parseClock(input);
}

function parseClock(input: string): number | undefined {
  const text = input.trim().replace(",", ".");
  const clock = text.match(/^(\d+):([0-5]\d)$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 60);
  const ms = parseDuration(text);
  return ms === undefined ? undefined : Math.round(ms / 60_000);
}

/** Planned time for people: 2400 → "40h", 450 → "7h 30m", 6 → "6m". */
export function formatHours(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ") || "0m";
}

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

/** 5_400_000 → "1h 30m"; zero → "0m"; under a minute → "<1m". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (ms <= 0) return "0m";
  if (minutes < 1) return "<1m";
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}

export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "1h30", "90m", "2h", "45" (minutes) → milliseconds. */
export function parseDuration(input: string): number | undefined {
  const m = input.trim().match(/^(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+)m?)?$/i);
  if (!m || (!m[1] && !m[2])) return undefined;
  return Math.round((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60_000);
}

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

/** 5_400_000 → "1h 30m"; under a minute → "<1m". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "<1m";
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${String(minutes % 60).padStart(2, "0")}m` : `${minutes}m`;
}

export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

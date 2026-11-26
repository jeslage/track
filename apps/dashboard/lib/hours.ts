/** Pure helpers for the "planned hours" form field (bundled into client code, so no core import). */

/** "40", "7.5", "7,5" or "7:30"; empty = no budget. Core's `parseHours` does the real conversion on the server. */
export const PLANNED_PATTERN =
  /^(\d+([.,]\d+)?|\d+:[0-5]\d|\d+([.,]\d+)?\s*d(ays?)?(\s+(\d+([.,]\d+)?h?|\d+:[0-5]\d)|(?=\d)(\d+([.,]\d+)?h?|\d+:[0-5]\d))?)?$/i;

/** Planned minutes → what the form shows, always in hours so it is unambiguous: 2400 → "40", 450 → "7:30", 6 → "0:06". */
export const hoursInput = (minutes: number | null | undefined): string => {
  if (!minutes) return "";
  const m = minutes % 60;
  return m ? `${Math.floor(minutes / 60)}:${String(m).padStart(2, "0")}` : String(minutes / 60);
};

const num = (t: string) => Number(t.replace(",", "."));

/** Hours part of a planned time ("7:30", "7,5", "4h", "4h30") in minutes; mirrors core's `parseHours` without days. */
function clockMinutes(input: string): number | undefined {
  const t = input.trim();
  let m = t.match(/^(\d+):([0-5]\d)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = t.match(/^(\d+(?:[.,]\d+)?)\s*h?$/i);
  if (m) return Math.round(num(m[1]) * 60);
  m = t.match(/^(\d+(?:[.,]\d+)?)h\s*(\d+)m?$/i);
  return m ? Math.round(num(m[1]) * 60 + Number(m[2])) : undefined;
}

/** Planned input → minutes with a working day of `hoursPerDay`; a client-side mirror of core's `parseHours`. */
export function plannedMinutes(input: string, hoursPerDay: number): number | undefined {
  const t = input.trim();
  const d = t.match(/^(\d+(?:[.,]\d+)?)\s*d(?:ays?)?(?:\s+(.+)|(?=\d)(.+))?$/i);
  if (!d) return t ? clockMinutes(t) : undefined;
  const rest = d[2] ?? d[3];
  const extra = rest === undefined ? 0 : clockMinutes(rest);
  return extra === undefined ? undefined : Math.round(num(d[1]) * hoursPerDay * 60) + extra;
}

const fmt = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ") || "0m";
};

/**
 * What the input comes to, shown in place of the help text: "40 days × 8h = 320h in total", "2 days × 8h + 4h = 20h in
 * total", "7h 30m in total"; null when empty or unreadable.
 */
export function plannedHint(input: string, hoursPerDay: number): string | null {
  const total = plannedMinutes(input, hoursPerDay);
  if (!total) return null;
  const d = input.trim().match(/^(\d+(?:[.,]\d+)?)\s*d(?:ays?)?(?:\s+(.+)|(?=\d)(.+))?$/i);
  if (!d) return `${fmt(total)} in total`;
  const days = num(d[1]);
  const rest = d[2] ?? d[3];
  const extra = rest === undefined ? 0 : (clockMinutes(rest) ?? 0);
  const label = `${d[1].replace(",", ".")} ${days === 1 ? "day" : "days"} × ${hoursPerDay}h${extra ? ` + ${fmt(extra)}` : ""}`;
  return `${label} = ${fmt(total)} in total`;
}

/** Colour band for a used share (1 = 100%): ok, warn from 80%, over beyond 100%. */
export const usageLevel = (share: number): "ok" | "warn" | "over" =>
  share > 1 ? "over" : share >= 0.8 ? "warn" : "ok";

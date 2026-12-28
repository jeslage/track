import { formatHours, parsePlannedTime } from "@track/core/pure";

// Client-safe helpers for the "planned time" form field. The grammar itself lives in core (`@track/core/pure`).

/** Planned minutes → what the form shows, always in hours so it is unambiguous: 2400 → "40", 450 → "7:30", 6 → "0:06". */
export const hoursInput = (minutes: number | null | undefined): string => {
  if (!minutes) return "";
  const m = minutes % 60;
  return m ? `${Math.floor(minutes / 60)}:${String(m).padStart(2, "0")}` : String(minutes / 60);
};

/**
 * What the input comes to, shown in place of the help text: "40 days × 8h = 320h in total", "2 days × 8h + 4h = 20h in
 * total", "7h 30m in total"; null when empty or unreadable.
 */
export function plannedHint(input: string, hoursPerDay: number): string | null {
  const planned = parsePlannedTime(input, hoursPerDay);
  if (!planned?.totalMinutes) return null;
  const total = formatHours(planned.totalMinutes);
  if (planned.days === null) return `${total} in total`;
  const days = `${planned.days} ${planned.days === 1 ? "day" : "days"}`;
  const extra = planned.extraMinutes ? ` + ${formatHours(planned.extraMinutes)}` : "";
  return `${days} × ${hoursPerDay}h${extra} = ${total} in total`;
}

/** Colour band for a used share (1 = 100%): ok, warn from 80%, over beyond 100%. */
export const usageLevel = (share: number): "ok" | "warn" | "over" =>
  share > 1 ? "over" : share >= 0.8 ? "warn" : "ok";

/** `1:05` for 65 minutes. Rounds to the minute. */
export function hoursMinutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

/** Pure helpers for the "planned hours" form field (bundled into client code, so no core import). */

/** "40", "7.5", "7,5" or "7:30"; empty = no budget. Core's `parseHours` does the real conversion on the server. */
export const PLANNED_PATTERN = /^(\d+([.,]\d+)?|\d+:[0-5]\d)?$/;

/** Planned minutes → what the form shows: 2400 → "40", 450 → "7:30", 6 → "0:06", null → "". */
export const hoursInput = (minutes: number | null | undefined): string => {
  if (!minutes) return "";
  const m = minutes % 60;
  return m ? `${Math.floor(minutes / 60)}:${String(m).padStart(2, "0")}` : String(minutes / 60);
};

/** Colour band for a used share (1 = 100%): ok, warn from 80%, over beyond 100%. */
export const usageLevel = (share: number): "ok" | "warn" | "over" =>
  share > 1 ? "over" : share >= 0.8 ? "warn" : "ok";

/** 1.5 (hours) as "1h 30m", 0.25 as "15m". */
export function formatHoursShort(hours: number): string {
  const m = Math.round(hours * 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

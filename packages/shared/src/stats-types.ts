// Plain data shapes the dashboard widgets draw; the queries of @track/api produce them.

export type DayTotal = {
  label: string;
  ms: number;
  today: boolean;
  /** Per-client share of `ms`, in the order of `PeriodStats.clients` (only on the dashboard stats). */
  clientMs?: number[];
};

export type PeriodStats = {
  /** Tracked time today; 0 when the period doesn't contain today. */
  todayMs: number;
  totalMs: number;
  /** Tracked time per day of the period; `today` marks the current day. */
  days: (DayTotal & { clientMs: number[] })[];
  /** Tracked time per project in the period, largest first. */
  projects: { key: string; name: string; ms: number; color: string | null }[];
  /** Tracked time per client in the period, largest first; projects without a client are grouped as "No client". */
  clients: { name: string; ms: number; color: string | null }[];
  /** Tracked time per weekday (Mon first) and local hour of day, summed over the period. */
};

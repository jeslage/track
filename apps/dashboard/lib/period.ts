import { addDays, addMonths, type Bucket, formatDate, startOfDay, startOfMonth, startOfWeek } from "./buckets";

export type Range = "week" | "month";

export type Period = {
  range: Range;
  /** Inclusive start, exclusive end (local midnight). */
  from: Date;
  to: Date;
  label: string;
  /** One bucket per day, with a short label. */
  days: (Bucket & { label: string; today: boolean })[];
  /** `?date=` values for the neighbouring periods; `next` is null when this period contains today. */
  prev: string;
  next: string | null;
  includesToday: boolean;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const short = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** The week (Mon–Sun) or calendar month containing `anchor` (default: today). */
export function resolvePeriod(range: Range, anchor: Date | undefined, now = new Date()): Period {
  const at = anchor ?? now;
  const today = startOfDay(now).getTime();

  const from = range === "week" ? startOfWeek(at) : startOfMonth(at);
  const to = range === "week" ? addDays(from, 7) : addMonths(from, 1);

  const days: Period["days"] = [];
  for (let d = from; d < to; d = addDays(d, 1)) {
    days.push({
      start: d,
      end: addDays(d, 1),
      label: range === "week" ? WEEKDAYS[days.length] : String(d.getDate()),
      today: d.getTime() === today,
    });
  }

  const includesToday = today >= from.getTime() && today < to.getTime();
  const label =
    range === "week"
      ? `${short(from)} – ${short(addDays(to, -1))} ${addDays(to, -1).getFullYear()}`
      : from.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  return {
    range,
    from,
    to,
    label,
    days,
    prev: formatDate(range === "week" ? addDays(from, -7) : addMonths(from, -1)),
    next: includesToday ? null : formatDate(to),
    includesToday,
  };
}

import { dayKey, dayStart, formatDay, type Zone } from "@track/core/pure";
import { addDays, addMonths, type Bucket, formatDate, startOfDay, startOfMonth, startOfWeek } from "./buckets";
import { intlTag } from "./locales";

export type Range = "week" | "month";

export type Period = {
  range: Range;
  /** The zone the days are cut in. */
  zone: Zone;
  /** Inclusive start, exclusive end (local midnight). */
  from: Date;
  to: Date;
  label: string;
  /** One bucket per day, with a short label. */
  days: (Bucket & { label: string; today: boolean; key: string })[];
  /** `?date=` values for the neighbouring periods; `next` is null when this period contains today. */
  prev: string;
  next: string | null;
  includesToday: boolean;
};

/** The week (Mon–Sun) or calendar month containing the day `anchor` (`YYYY-MM-DD`, default: today), in a zone. */
export function resolvePeriod(
  zone: Zone,
  range: Range,
  anchor: string | undefined,
  now = new Date(),
  locale = "en",
): Period {
  const tag = intlTag(locale);
  const weekday = new Intl.DateTimeFormat(tag, { timeZone: zone, weekday: "short" });
  const at = anchor ? dayStart(zone, anchor) : now;
  const today = startOfDay(zone, now).getTime();

  const from = range === "week" ? startOfWeek(zone, at) : startOfMonth(zone, at);
  const to = range === "week" ? addDays(zone, from, 7) : addMonths(zone, from, 1);

  const days: Period["days"] = [];
  for (let d = from; d < to; d = addDays(zone, d, 1)) {
    const key = dayKey(zone, d);
    days.push({
      start: d,
      end: addDays(zone, d, 1),
      key,
      label: range === "week" ? weekday.format(d) : String(Number(key.slice(8))),
      today: d.getTime() === today,
    });
  }

  const includesToday = today >= from.getTime() && today < to.getTime();
  const last = addDays(zone, to, -1);
  const short = (d: Date) => formatDay(zone, d, { year: undefined }, tag);
  const label =
    range === "week"
      ? `${short(from)} – ${short(last)} ${dayKey(zone, last).slice(0, 4)}`
      : formatDay(zone, from, { day: undefined, month: "long", year: "numeric" }, tag);

  return {
    range,
    zone,
    from,
    to,
    label,
    days,
    prev: formatDate(zone, range === "week" ? addDays(zone, from, -7) : addMonths(zone, from, -1)),
    next: includesToday ? null : formatDate(zone, to),
    includesToday,
  };
}

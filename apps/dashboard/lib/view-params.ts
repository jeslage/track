import { formatDate, parseDate } from "./buckets";
import { resolvePeriod } from "./period";
import { firstValues, pageParams, periodParams } from "./schemas";

/** `?range=&date=&page=` of a detail page. Bad values fall back to the current week and page 1. */
export function parsePeriodPage(searchParams: Record<string, string | string[]>) {
  const raw = firstValues(searchParams);
  const p = periodParams.safeParse(raw);
  const { range, date } = p.success ? p.data : { range: "week" as const, date: undefined };
  const period = resolvePeriod(range, date ? parseDate(date) : undefined);
  const page = pageParams.safeParse(raw);
  return {
    period,
    page: page.success ? page.data.page : 1,
    /** The params pagination links must keep. */
    params: { range: period.range, date: formatDate(period.from) },
  };
}

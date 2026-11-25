import { formatDate, parseDate } from "./buckets";
import { resolvePeriod } from "./period";
import { clientTabParam, firstValues, month, pageParams, periodParams, projectTabParam } from "./schemas";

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

/** `?tab=` of a client detail page; anything unknown is the overview. */
export function parseClientTab(searchParams: Record<string, string | string[]>) {
  return clientTabParam.parse(firstValues(searchParams).tab);
}

/** `?tab=` of a project detail page; anything unknown is the overview. */
export function parseProjectTab(searchParams: Record<string, string | string[]>) {
  return projectTabParam.parse(firstValues(searchParams).tab);
}

/** `?month=YYYY-MM` of the client Reports tab; bad or missing values are the current month. */
export function parseReportMonth(searchParams: Record<string, string | string[]>) {
  const m = month.safeParse(firstValues(searchParams).month);
  return m.success ? m.data : formatDate(new Date()).slice(0, 7);
}

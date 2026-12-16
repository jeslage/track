import {
  BriefcaseIcon,
  CalendarBlankIcon,
  CaretLeftIcon,
  CaretRightIcon,
  ClockIcon,
  CurrencyCircleDollarIcon,
  DownloadSimpleIcon,
  ListBulletsIcon,
  TimerIcon,
  UserIcon,
} from "@phosphor-icons/react/dist/ssr";
import { formatDuration, formatMoney, workdayHours } from "@track/core";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ClientBadge } from "@/components/client-badge";
import { CellsTable, type ColumnSpec } from "@/components/data-table/cells-table";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { ProjectKey } from "@/components/project-key";
import { Button } from "@/components/ui/button";
import { readColumnVisibility } from "@/lib/column-visibility";
import { hoursMinutes } from "@/lib/csv";
import type { Report } from "@/lib/data";
import { linkButton } from "@/lib/link-button";
import { intlTag } from "@/lib/locales";
import type { Period } from "@/lib/period";
import { parseSort, type Sort, sortRows } from "@/lib/sort";

/** A working day for the Days column ($TRACK_HOURS_PER_DAY, default 8). */
const days = (ms: number, fmt: (n: number) => string) => fmt(ms / (workdayHours() * 3_600_000));

export const REPORT_DEFAULT_SORT: Sort = { id: "hours", dir: "desc" };
const REPORT_SORT_IDS = ["project", "client", "entries", "hours", "days", "hm", "billable", "amount"];

/** `?sort=&dir=` of the report table; bad values give the default (most time first). */
export const parseReportSort = (raw: { sort?: string; dir?: string }) =>
  parseSort(raw, REPORT_SORT_IDS, REPORT_DEFAULT_SORT);

/**
 * One month's report: month nav, CSV download, per-project summary and the entries.
 * Shared by /reports and the client page's Reports tab; `link` builds the URL for another month (`YYYY-MM`).
 */
export async function ReportView({
  report,
  period,
  link,
  exportHref,
  sort = REPORT_DEFAULT_SORT,
  filter,
}: {
  report: Report;
  period: Period;
  link: (month: string) => string;
  exportHref: string;
  /** Current table order (`parseReportSort`). */
  sort?: Sort;
  /** Filters shown at the left of the summary's toolbar (the /reports form). */
  filter?: ReactNode;
}) {
  const t = await getTranslations("reports.view");
  const tag = intlTag(await getLocale());
  // Two decimals in the reader's own separators; the sort values stay plain numbers.
  const fmt = new Intl.NumberFormat(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format;
  const sorted = sortRows(
    report.projects,
    {
      project: (p) => p.name,
      client: (p) => p.client,
      entries: (p) => p.entries,
      hours: (p) => p.ms,
      days: (p) => p.ms,
      hm: (p) => p.ms,
      billable: (p) => p.billableMs,
      amount: (p) => p.amountCents ?? -1,
    },
    sort,
  );
  const num = "text-right tabular-nums";
  // Money columns only when some project in the report has a rate you may see.
  const withMoney = report.projects.some((p) => p.rate);
  const columns: ColumnSpec[] = [
    { id: "project", label: t("columns.project"), icon: <BriefcaseIcon />, sortable: true, hideable: false },
    ...(report.client ? [] : [{ id: "client", label: t("columns.client"), icon: <UserIcon />, sortable: true }]),
    { id: "entries", label: t("columns.entries"), icon: <ListBulletsIcon />, sortable: true, className: num },
    { id: "hours", label: t("columns.hours"), icon: <ClockIcon />, sortable: true, className: num },
    { id: "days", label: t("columns.days"), icon: <CalendarBlankIcon />, sortable: true, className: num },
    { id: "hm", label: t("columns.hm"), icon: <TimerIcon />, sortable: true, className: num },
    ...(withMoney
      ? [
          { id: "billable", label: t("columns.billable"), icon: <ClockIcon />, sortable: true, className: num },
          { id: "rate", label: t("columns.rate"), icon: <CurrencyCircleDollarIcon />, className: num },
          {
            id: "amount",
            label: t("columns.amount"),
            icon: <CurrencyCircleDollarIcon />,
            sortable: true,
            className: num,
          },
        ]
      : []),
  ];
  const rows = sorted.map((p) => ({
    id: p.key,
    cells: {
      project: (
        <Link href={`/projects/${p.key}`} className="group inline-flex items-center gap-2">
          <ProjectKey value={p.key} color={p.color} />
          <span className="underline-offset-4 group-hover:underline">{p.name}</span>
        </Link>
      ),
      client: p.client ? (
        <ClientBadge name={p.client} color={p.color} href={p.clientSlug && `/clients/${p.clientSlug}`} />
      ) : (
        "–"
      ),
      entries: p.entries,
      hours: fmt(p.ms / 3_600_000),
      days: days(p.ms, fmt),
      hm: hoursMinutes(p.ms),
      billable: p.rate ? fmt(p.billableMs / 3_600_000) : "–",
      rate: p.rate ? `${formatMoney(p.rate.cents, p.rate.currency, tag)}/h` : "–",
      amount: p.amountCents !== null && p.rate ? formatMoney(p.amountCents, p.rate.currency, tag) : "–",
    },
  }));

  const download = (
    <a href={exportHref} download className={linkButton()}>
      <DownloadSimpleIcon /> {t("downloadCsv")}
    </a>
  );

  const start = (
    <>
      {filter ?? (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={link(period.prev.slice(0, 7))}
            aria-label={t("previousMonth")}
            className={linkButton({ variant: "outline", size: "icon-sm" })}
          >
            <CaretLeftIcon />
          </Link>
          <span className="min-w-44 text-center font-medium">
            {report.client?.name ?? t("allClients")} · {period.label}
          </span>
          {period.next ? (
            <Link
              href={link(period.next.slice(0, 7))}
              aria-label={t("nextMonth")}
              className={linkButton({
                variant: "outline",
                size: "icon-sm",
              })}
            >
              <CaretRightIcon />
            </Link>
          ) : (
            <Button variant="outline" size="icon-sm" disabled aria-label={t("nextMonth")}>
              <CaretRightIcon />
            </Button>
          )}
          <span className="text-muted-foreground text-xs" title={t("zoneHint")}>
            {period.zone}
          </span>
        </div>
      )}
    </>
  );

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{t("summary")}</h2>
      {report.projects.length === 0 ? (
        <>
          <TableToolbar start={start} end={download} />
          <EmptyState title={t("emptyTitle")} description={t("emptyDescription", { period: period.label })} />
        </>
      ) : (
        <CellsTable
          tableId="report"
          initialVisibility={await readColumnVisibility("report")}
          columns={columns}
          rows={rows}
          sort={sort}
          defaultSort={REPORT_DEFAULT_SORT}
          toolbarStart={start}
          toolbarEnd={download}
          footerCells={{
            project: <span className="font-semibold">{t("total")}</span>,
            entries: report.entries.length,
            hours: <span className="font-semibold">{fmt(report.totalMs / 3_600_000)}</span>,
            days: <span className="font-semibold">{days(report.totalMs, fmt)}</span>,
            hm: <span className="font-semibold">{hoursMinutes(report.totalMs)}</span>,
            billable: withMoney ? (
              <span className="font-semibold">{fmt(report.billableMs / 3_600_000)}</span>
            ) : undefined,
            // One line per currency: a report of all clients can mix them.
            amount: withMoney ? (
              <span className="font-semibold">
                {report.amounts.map((a) => formatMoney(a.cents, a.currency, tag)).join(" + ") || "–"}
              </span>
            ) : undefined,
          }}
        />
      )}
      <p className="text-muted-foreground text-xs">{t("footnote", { total: formatDuration(report.totalMs, tag) })}</p>
    </section>
  );
}

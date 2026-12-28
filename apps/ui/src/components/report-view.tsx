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
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Report } from "@track/api/queries";
import { formatDuration, formatMoney } from "@track/core/pure";
import { hoursMinutes } from "@track/shared/hours";
import { intlTag } from "@track/shared/locales";
import type { Period } from "@track/shared/period";
import { parseSort, type Sort, sortRows } from "@track/shared/sort";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "use-intl";
import { ClientBadge } from "@/components/client-badge";
import { CellsTable, type ColumnSpec } from "@/components/data-table/cells-table";
import { TableToolbar } from "@/components/data-table/toolbar";
import { EmptyState } from "@/components/empty-state";
import { ProjectKey } from "@/components/project-key";
import { Button } from "@/components/ui/button";
import { linkButton } from "@/lib/link-button";

export const REPORT_DEFAULT_SORT: Sort = { id: "hours", dir: "desc" };
const REPORT_SORT_IDS = ["project", "client", "entries", "hours", "days", "hm", "billable", "amount"];

/** `?sort=&dir=` of the report table; bad values give the default (most time first). */
export const parseReportSort = (raw: { sort?: string; dir?: string }) =>
  parseSort(raw, REPORT_SORT_IDS, REPORT_DEFAULT_SORT);

/**
 * One month's report: month nav, CSV download, per-project summary and the entries.
 * Shared by /reports and the client page's Reports tab; `link` builds the URL for another month (`YYYY-MM`).
 */
export function ReportView({
  report,
  period,
  link,
  onDownload,
  hoursPerDay,
  sort = REPORT_DEFAULT_SORT,
  filter,
}: {
  report: Report;
  period: Period;
  /** Search params of the same page for another month (`YYYY-MM`). */
  link: (month: string) => Record<string, string>;
  onDownload: () => void;
  /** Length of a working day, for the Days column. */
  hoursPerDay: number;
  /** Current table order (`parseReportSort`). */
  sort?: Sort;
  /** Filters shown at the left of the summary's toolbar (the /reports form). */
  filter?: ReactNode;
}) {
  const t = useTranslations("reports.view");
  const tag = intlTag(useLocale());
  const days = (ms: number, f: (n: number) => string) => f(ms / (hoursPerDay * 3_600_000));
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
        <Link to="/projects/$key" params={{ key: p.key }} className="group inline-flex items-center gap-2">
          <ProjectKey value={p.key} color={p.color} />
          <span className="underline-offset-4 group-hover:underline">{p.name}</span>
        </Link>
      ),
      client: p.client ? (
        <ClientBadge
          name={p.client}
          color={p.color}
          to={p.clientSlug ? { to: "/clients/$slug", params: { slug: p.clientSlug } } : undefined}
        />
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
    <Button onClick={onDownload}>
      <DownloadSimpleIcon data-icon="inline-start" /> {t("downloadCsv")}
    </Button>
  );

  const start = (
    <>
      {filter ?? (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="."
            search={link(period.prev.slice(0, 7))}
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
              to="."
              search={link(period.next.slice(0, 7))}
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

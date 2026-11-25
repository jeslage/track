import { formatDuration } from "@track/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientActions } from "@/components/client-actions";
import { EntriesTable } from "@/components/entries-table";
import { AddEntryButton } from "@/components/entry-actions";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PeriodNav } from "@/components/period-nav";
import { PingDot } from "@/components/ping-dot";
import { AddProjectButton } from "@/components/project-actions";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { ReportView } from "@/components/report-view";
import { RouteTabs } from "@/components/route-tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DayChart, ProjectChart } from "@/components/week-charts";
import { parseDate } from "@/lib/buckets";
import { getClientDetail, getReport, getRunningTimers } from "@/lib/data";
import { resolvePeriod } from "@/lib/period";
import { parseClientTab, parsePeriodPage, parseReportMonth } from "@/lib/view-params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DATE: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const { period, page, params: periodKeep } = parsePeriodPage(sp);
  const tab = parseClientTab(sp);
  const keep = { tab, ...periodKeep };

  const detail = getClientDetail(decodeURIComponent(slug), period, page);
  if (!detail) notFound();

  const { client: c, entries, entryCount, days, periodMs, totalMs, projects, lastStartedAt, running } = detail;

  const path = `/clients/${slug}`;
  const [runningTimer] = getRunningTimers();
  const periodMsByKey = new Map(projects.map((p) => [p.key, p.ms]));
  const reportClient = c.code ?? c.id ?? "";
  const reportMonth = parseReportMonth(sp);
  const report = tab === "reports" && c.id ? getReport({ client: reportClient, month: reportMonth }) : undefined;
  const reportPeriod = resolvePeriod("month", parseDate(`${reportMonth}-01`));
  const tabHref = (t: string) => `${path}?${new URLSearchParams({ ...periodKeep, tab: t })}`;

  const stats = [
    { label: "Total tracked", value: formatDuration(totalMs) },
    { label: period.label, value: formatDuration(periodMs) },
    { label: "Projects", value: String(c.projects.length) },
    { label: "Entries", value: String(entryCount) },
    {
      label: "Last tracked",
      value: lastStartedAt ? new Date(lastStartedAt).toLocaleDateString("en-GB", DATE) : "never",
    },
  ];

  return (
    <>
      <PageHeader title={c.name} parents={[{ label: "Clients", href: "/clients" }]} />

      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div>
            {c.code && <ProjectKey value={c.code} color={c.color} />}
            <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
              {running && <PingDot className="size-4" />}
              {c.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm self-end">
            {c.id && (
              <>
                <ClientActions client={{ ...c, id: c.id }} redirectAfterDelete="/clients" />
                <AddProjectButton clientId={c.id} />
              </>
            )}
          </div>
        </div>

        <RouteTabs
          value={tab}
          tabs={[
            { value: "overview", label: "Overview", href: tabHref("overview") },
            { value: "projects", label: "Projects", href: tabHref("projects") },
            { value: "timers", label: "Timers", href: tabHref("timers") },
            ...(c.id
              ? [
                  {
                    value: "reports",
                    label: "Reports",
                    href: tabHref("reports"),
                  },
                ]
              : []),
          ]}
        />

        {(tab === "overview" || tab === "timers") && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PeriodNav period={period} path={path} extra={{ tab }} />
            {tab === "timers" && <AddEntryButton />}
          </div>
        )}

        {tab === "overview" && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {stats.map((s) => (
                <Card key={s.label}>
                  <CardHeader>
                    <CardDescription>{s.label}</CardDescription>
                    <CardTitle className="text-2xl tabular-nums">{s.value}</CardTitle>
                  </CardHeader>
                </Card>
              ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Tracked per day</CardTitle>
                  <CardDescription>All projects, {period.label}</CardDescription>
                </CardHeader>
                <CardContent>
                  <DayChart days={days} color={c.color} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>By project</CardTitle>
                  <CardDescription>{period.label}</CardDescription>
                </CardHeader>
                <CardContent>
                  {projects.length === 0 ? (
                    <p className="text-muted-foreground text-sm">Nothing tracked in this period.</p>
                  ) : (
                    <ProjectChart projects={projects} />
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}

        {tab === "projects" && c.projects.length === 0 && (
          <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-12 text-center">
            <p className="text-muted-foreground text-sm">No projects yet.</p>
            {c.id && <AddProjectButton clientId={c.id} />}
          </div>
        )}

        {tab === "projects" && c.projects.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead className="text-right">{period.label}</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Last tracked</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {c.projects.map((p) => (
                <TableRow key={p.id} className={p.archived ? "opacity-60" : undefined}>
                  <TableCell>
                    <Link href={`/projects/${p.key}`} className="flex items-center gap-2 hover:underline">
                      <ProjectKey value={p.key} color={p.color} />
                      {p.name}
                      {p.running && <PingDot className="size-2" />}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDuration(periodMsByKey.get(p.key) ?? 0)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatDuration(p.totalMs)}</TableCell>
                  <TableCell>
                    {p.lastStartedAt ? new Date(p.lastStartedAt).toLocaleDateString("en-GB", DATE) : "never"}
                  </TableCell>
                  <TableCell>
                    <ProjectTimerButton project={p} running={runningTimer} archived={p.archived} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {tab === "timers" && (
          <section className="space-y-3">
            <EntriesTable entries={entries.rows} showProject editable empty={`No timers in ${period.label}.`} />
            <Pagination path={path} params={keep} {...entries} />
          </section>
        )}

        {tab === "reports" &&
          (report ? (
            <ReportView
              report={report}
              period={reportPeriod}
              link={(m) => `${path}?${new URLSearchParams({ tab: "reports", month: m })}`}
              exportHref={`/reports/export?${new URLSearchParams({ client: reportClient, month: reportMonth })}`}
            />
          ) : (
            <p className="text-muted-foreground text-sm">No report available.</p>
          ))}
      </div>
    </>
  );
}

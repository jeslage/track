import { BriefcaseIcon, CalendarBlankIcon, ChartBarHorizontalIcon, ClockIcon } from "@phosphor-icons/react/dist/ssr";
import { formatDuration } from "@track/core";
import { formatDay } from "@track/core/pure";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { TrackedOfPlanned } from "@/components/budget-usage";
import { ClientActions } from "@/components/client-actions";
import { CellsTable, type ColumnSpec } from "@/components/data-table/cells-table";
import { EmptyState } from "@/components/empty-state";
import { EntriesTable } from "@/components/entries-table";
import { AddEntryButton } from "@/components/entry-actions";
import { Notes } from "@/components/notes";
import { PageCommands } from "@/components/page-commands";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PeriodNav } from "@/components/period-nav";
import { PingDot } from "@/components/ping-dot";
import { AddProjectButton } from "@/components/project-actions";
import { ProjectKey } from "@/components/project-key";
import { ClientTeam } from "@/components/project-team";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { PropertiesList } from "@/components/properties-list";
import { parseReportSort, ReportView } from "@/components/report-view";
import { RouteTabs } from "@/components/route-tabs";
import { StatStrip } from "@/components/stat-strip";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DayChart, ProjectChart } from "@/components/week-charts";
import { accountsEnabled } from "@/lib/auth-mode";
import { readColumnVisibility } from "@/lib/column-visibility";
import { getCapabilities, getClientDetail, getClientTree, getReport, getRunningTimers } from "@/lib/data";
import { intlTag } from "@/lib/locales";
import { getClientTeamView } from "@/lib/members";
import { decodeParam } from "@/lib/params";
import { resolvePeriod } from "@/lib/period";
import { firstValues } from "@/lib/schemas";
import { requireSession } from "@/lib/session";
import { parseSort, type Sort, sortRows } from "@/lib/sort";
import { parseClientTab, parsePeriodPage, parseReportMonth } from "@/lib/view-params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { actor } = await requireSession();
  const t = await getTranslations("clients");
  const slug = decodeParam((await params).slug);
  const client =
    slug === null
      ? undefined
      : getClientTree(actor).find(
          (c) => c.id !== null && (c.code?.toLowerCase() === slug.toLowerCase() || c.id === slug),
        );
  return { title: client?.name ?? t("metaTitleFallback") };
}

const PROJECT_DEFAULT_SORT: Sort = { id: "project", dir: "asc" };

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
  const { actor, zone, reportZone } = await requireSession();
  const t = await getTranslations("clients.detail");
  const locale = await getLocale();
  const tag = intlTag(locale);
  const { slug } = await params;
  const sp = await searchParams;
  const { period, page, sort, sortParams, params: periodKeep } = parsePeriodPage(zone, sp, locale);
  const requested = parseClientTab(sp);

  const decoded = decodeParam(slug);
  if (decoded === null) notFound();
  const detail = getClientDetail(actor, decoded, period, page, new Date(), sort);
  if (!detail) notFound();
  const can = getCapabilities(actor);

  const { client: c, entries, days, periodMs, totalMs, projects, lastStartedAt } = detail;
  const team = accountsEnabled() && c.id ? getClientTeamView(actor, c.id) : undefined;
  // The Team tab is for those who may assign people to this client; for everyone else the link falls back to Overview.
  const tab = requested === "team" && !team ? "overview" : requested;
  const keep = { tab, ...periodKeep, ...sortParams };

  const path = `/clients/${slug}`;
  const [runningTimer] = getRunningTimers(actor);
  const periodMsByKey = new Map(projects.map((p) => [p.key, p.ms]));
  const reportClient = c.code ?? c.id ?? "";
  const reportMonth = parseReportMonth(reportZone, sp);
  const report =
    tab === "reports" && c.id ? getReport(actor, { client: reportClient, month: reportMonth }, reportZone) : undefined;
  const reportPeriod = resolvePeriod(reportZone, "month", `${reportMonth}-01`, new Date(), locale);
  const rawParams = firstValues(sp);
  const projectSort = parseSort(rawParams, ["project", "period", "progress", "last"], PROJECT_DEFAULT_SORT);
  const projectColumns: ColumnSpec[] = [
    { id: "project", label: t("columns.project"), icon: <BriefcaseIcon />, sortable: true, hideable: false },
    {
      id: "period",
      label: period.label,
      icon: <ClockIcon />,
      sortable: true,
      className: "text-right tabular-nums",
    },
    {
      id: "progress",
      label: t("columns.progress"),
      icon: <ChartBarHorizontalIcon />,
      sortable: true,
      className: "text-right",
    },
    { id: "last", label: t("columns.lastTracked"), icon: <CalendarBlankIcon />, sortable: true },
    {
      id: "timer",
      label: t("columns.timer"),
      hideable: false,
      hideHeader: true,
      className: "w-12",
    },
  ];
  const projectRows = sortRows(
    c.projects,
    {
      project: (p) => p.key,
      period: (p) => periodMsByKey.get(p.key) ?? 0,
      progress: (p) => p.usedShare,
      last: (p) => p.lastStartedAt,
    },
    projectSort,
  ).map((p) => ({
    id: p.id,
    className: p.archived ? "opacity-60" : undefined,
    cells: {
      project: (
        <Link href={`/projects/${p.key}`} className="flex items-center gap-2 hover:underline">
          <ProjectKey value={p.key} color={p.color} />
          {p.name}
          {p.running && <PingDot className="size-2" />}
        </Link>
      ),
      period: formatDuration(periodMsByKey.get(p.key) ?? 0, tag),
      progress: <TrackedOfPlanned trackedMs={p.totalMs} plannedMinutes={p.plannedMinutes} share={p.usedShare} />,
      last: p.lastStartedAt ? formatDay(zone, p.lastStartedAt, DATE, tag) : t("never"),
      timer: <ProjectTimerButton project={p} running={runningTimer} archived={p.archived} />,
    },
  }));
  const tabHref = (t: string) => `${path}?${new URLSearchParams({ ...periodKeep, tab: t })}`;

  const stats = [
    { label: t("stats.totalTracked"), value: formatDuration(totalMs, tag) },
    { label: period.label, value: formatDuration(periodMs, tag) },
    { label: t("stats.projects"), value: String(c.projects.length) },
    {
      label: t("stats.lastTracked"),
      value: lastStartedAt ? formatDay(zone, lastStartedAt, DATE, tag) : t("never"),
    },
  ];

  return (
    <>
      {c.id && <PageCommands page={{ kind: "client", client: { ...c, id: c.id } }} />}
      <PageHeader title={c.name} parents={[{ label: t("breadcrumb"), href: "/clients" }]} />

      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="space-y-2">
            {c.code && <ProjectKey value={c.code} color={c.color} />}
            <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">{c.name}</h1>
            <PropertiesList properties={c.properties} />
            <Notes markdown={c.notes} className="max-w-prose" />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm">
            {c.id && (
              <>
                {c.canManage && (
                  <ClientActions client={{ ...c, id: c.id }} redirectAfterDelete="/clients" size="icon-lg" />
                )}
                {c.canCreateProject && <AddProjectButton clientId={c.id} size="lg" />}
              </>
            )}
          </div>
        </div>

        <RouteTabs
          value={tab}
          tabs={[
            { value: "overview", label: t("tabs.overview"), href: tabHref("overview") },
            { value: "projects", label: t("tabs.projects"), href: tabHref("projects") },
            { value: "entries", label: t("tabs.entries"), href: tabHref("entries") },
            ...(c.id
              ? [
                  {
                    value: "reports",
                    label: t("tabs.reports"),
                    href: tabHref("reports"),
                  },
                ]
              : []),
            ...(team ? [{ value: "team", label: t("tabs.team"), href: tabHref("team") }] : []),
          ]}
        />

        {tab === "overview" && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PeriodNav period={period} path={path} extra={{ tab }} />
          </div>
        )}

        {tab === "overview" && (
          <>
            <StatStrip stats={stats} />

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>{t("trackedPerDay")}</CardTitle>
                  <CardDescription>{t("allProjectsPeriod", { period: period.label })}</CardDescription>
                </CardHeader>
                <CardContent>
                  <DayChart days={days} color={c.color} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>{t("byProject")}</CardTitle>
                  <CardDescription>{period.label}</CardDescription>
                </CardHeader>
                <CardContent>
                  {projects.length === 0 ? (
                    <EmptyState title={t("nothingTracked")} description={t("nothingTrackedDescription")} />
                  ) : (
                    <ProjectChart projects={projects} />
                  )}
                </CardContent>
              </Card>
            </div>
          </>
        )}

        {tab === "projects" && c.projects.length === 0 && (
          <EmptyState title={t("noProjectsTitle")} description={t("noProjectsDescription")}>
            {c.id && c.canCreateProject && <AddProjectButton clientId={c.id} />}
          </EmptyState>
        )}

        {tab === "projects" && c.projects.length > 0 && (
          <CellsTable
            tableId="client-projects"
            initialVisibility={await readColumnVisibility("client-projects")}
            columns={projectColumns}
            rows={projectRows}
            sort={projectSort}
            defaultSort={PROJECT_DEFAULT_SORT}
          />
        )}

        {tab === "team" && team && c.id && <ClientTeam clientId={c.id} {...team} />}

        {tab === "entries" && (
          <section className="space-y-3">
            <EntriesTable
              tableId="client-entries"
              zone={zone}
              entries={entries.rows}
              sort={sort}
              showProject
              editable
              empty={t("noEntries", { period: period.label })}
              toolbarStart={<PeriodNav period={period} path={path} extra={{ tab }} />}
              toolbarEnd={can.canTrack ? <AddEntryButton /> : undefined}
            />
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
              sort={parseReportSort(rawParams)}
            />
          ) : (
            <p className="text-muted-foreground text-sm">{t("noReport")}</p>
          ))}
      </div>
    </>
  );
}

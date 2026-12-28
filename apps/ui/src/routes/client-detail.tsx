import { BriefcaseIcon, CalendarBlankIcon, ChartBarHorizontalIcon, ClockIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { formatDay, formatDuration } from "@track/core/pure";
import { intlTag } from "@track/shared/locales";
import { resolvePeriod } from "@track/shared/period";
import { parseSort, type Sort, sortRows } from "@track/shared/sort";
import { parseClientTab, parsePeriodPage, parseReportMonth } from "@track/shared/view-params";
import { useLocale, useTranslations } from "use-intl";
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
import { api } from "@/lib/api";
import { downloadText } from "@/lib/download";
import { useSession } from "@/lib/session";
import { isWeb } from "@/lib/target";
import { useErrorToast } from "@/lib/use-notify";

const route = getRouteApi("/app/clients/$slug");

const PROJECT_DEFAULT_SORT: Sort = { id: "project", dir: "asc" };
const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" };

export function ClientDetailPage() {
  const t = useTranslations("clients.detail");
  const te = useTranslations("errors");
  const locale = useLocale();
  const tag = intlTag(locale);
  const { slug } = route.useParams();
  const search = route.useSearch();
  const zone = useSession().data?.zone ?? "UTC";
  const { period, page, sort, sortParams, params: periodKeep } = parsePeriodPage(zone, search, locale);
  const requested = parseClientTab(search);

  const detail = useQuery({
    queryKey: ["clients.detail", slug, period.range, periodKeep.date, page, sort],
    queryFn: () => api.clients.detail({ slug, range: period.range, date: periodKeep.date, page, sort }),
  });
  // The Team tab is for those who may assign people to this client, on a server with accounts.
  const clientId = detail.data?.client.id ?? null;
  const teamQuery = useQuery({
    queryKey: ["members.clientTeam", clientId],
    queryFn: () => api.members.clientTeam({ clientId: clientId as string }),
    enabled: isWeb && !!clientId,
    retry: false,
  });
  const team = teamQuery.data ?? undefined;
  const tab = requested === "team" && !team ? "overview" : requested;
  const runningQuery = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });
  const session = useSession().data;
  const failed = useErrorToast();
  const reportMonth = parseReportMonth(zone, search);
  const reportClient = detail.data?.client.code ?? detail.data?.client.id ?? "";
  const report = useQuery({
    queryKey: ["report.get", reportClient, reportMonth],
    queryFn: () => api.report.get({ client: reportClient, month: reportMonth }),
    enabled: tab === "reports" && !!detail.data?.client.id,
  });

  if (detail.data === null)
    return (
      <>
        <PageHeader title={t("breadcrumb")} />
        <div className="p-6">
          <EmptyState title={te("client.notFound")} />
        </div>
      </>
    );
  if (!detail.data) return <PageHeader title={t("breadcrumb")} />;

  const { client: c, entries, days, periodMs, totalMs, projects, lastStartedAt } = detail.data;
  const runningTimer = runningQuery.data?.[0];
  const keep: Record<string, string> = { tab, ...periodKeep, ...sortParams };
  const periodMsByKey = new Map(projects.map((p) => [p.key, p.ms]));
  const projectSort = parseSort(search, ["project", "period", "progress", "last"], PROJECT_DEFAULT_SORT);
  const projectColumns: ColumnSpec[] = [
    { id: "project", label: t("columns.project"), icon: <BriefcaseIcon />, sortable: true, hideable: false },
    { id: "period", label: period.label, icon: <ClockIcon />, sortable: true, className: "text-right tabular-nums" },
    {
      id: "progress",
      label: t("columns.progress"),
      icon: <ChartBarHorizontalIcon />,
      sortable: true,
      className: "text-right",
    },
    { id: "last", label: t("columns.lastTracked"), icon: <CalendarBlankIcon />, sortable: true },
    { id: "timer", label: t("columns.timer"), hideable: false, hideHeader: true, className: "w-12" },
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
        <Link to="/projects/$key" params={{ key: p.key }} className="flex items-center gap-2 hover:underline">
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
  const reportPeriod = resolvePeriod(zone, "month", `${reportMonth}-01`, new Date(), locale);
  async function download() {
    try {
      const file = await api.report.csv({ client: reportClient, month: reportMonth });
      if (file) downloadText(file.filename, file.csv);
    } catch (e) {
      failed(e);
    }
  }
  const tabSearch = (value: string) => ({ ...periodKeep, tab: value });

  const stats = [
    { label: t("stats.totalTracked"), value: formatDuration(totalMs, tag) },
    { label: period.label, value: formatDuration(periodMs, tag) },
    { label: t("stats.projects"), value: String(c.projects.length) },
    { label: t("stats.lastTracked"), value: lastStartedAt ? formatDay(zone, lastStartedAt, DATE, tag) : t("never") },
  ];

  return (
    <>
      {c.id && <PageCommands page={{ kind: "client", client: { ...c, id: c.id } }} />}
      <PageHeader title={c.name} parents={[{ label: t("breadcrumb"), to: "/clients" }]} />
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
            { value: "overview", label: t("tabs.overview"), search: tabSearch("overview") },
            { value: "projects", label: t("tabs.projects"), search: tabSearch("projects") },
            { value: "entries", label: t("tabs.entries"), search: tabSearch("entries") },
            ...(c.id ? [{ value: "reports", label: t("tabs.reports"), search: tabSearch("reports") }] : []),
            ...(team ? [{ value: "team", label: t("tabs.team"), search: tabSearch("team") }] : []),
          ]}
        />

        {tab === "overview" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PeriodNav period={period} extra={{ tab }} />
            </div>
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

        {tab === "team" && team && c.id && <ClientTeam clientId={c.id} {...team} />}

        {tab === "projects" && c.projects.length === 0 && (
          <EmptyState title={t("noProjectsTitle")} description={t("noProjectsDescription")}>
            {c.id && c.canCreateProject && <AddProjectButton clientId={c.id} />}
          </EmptyState>
        )}

        {tab === "projects" && c.projects.length > 0 && (
          <CellsTable
            tableId="client-projects"
            columns={projectColumns}
            rows={projectRows}
            sort={projectSort}
            defaultSort={PROJECT_DEFAULT_SORT}
          />
        )}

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
              toolbarStart={<PeriodNav period={period} extra={{ tab }} />}
              toolbarEnd={caps.data?.canTrack ? <AddEntryButton /> : undefined}
            />
            <Pagination params={keep} {...entries} />
          </section>
        )}

        {tab === "reports" &&
          (report.data ? (
            <ReportView
              report={report.data}
              period={reportPeriod}
              link={(month) => ({ tab: "reports", month })}
              onDownload={download}
              hoursPerDay={session?.hoursPerDay ?? 8}
              sort={parseReportSort(search)}
            />
          ) : (
            <p className="text-muted-foreground text-sm">{t("noReport")}</p>
          ))}
      </div>
    </>
  );
}

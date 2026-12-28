import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { formatDay, formatDuration } from "@track/core/pure";
import { intlTag } from "@track/shared/locales";
import { parsePeriodPage, parseProjectTab } from "@track/shared/view-params";
import { useLocale, useTranslations } from "use-intl";
import { TrackedOfPlanned } from "@/components/budget-usage";
import { ClientBadge } from "@/components/client-badge";
import { EmptyState } from "@/components/empty-state";
import { EntriesTable } from "@/components/entries-table";
import { AddEntryButton } from "@/components/entry-actions";
import { Notes } from "@/components/notes";
import { PageCommands } from "@/components/page-commands";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PeriodNav } from "@/components/period-nav";
import { PinButton } from "@/components/pin-button";
import { PingDot } from "@/components/ping-dot";
import { ProjectActions } from "@/components/project-actions";
import { ProjectKey } from "@/components/project-key";
import { ProjectTeam } from "@/components/project-team";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { PropertiesList } from "@/components/properties-list";
import { RouteTabs } from "@/components/route-tabs";
import { StatStrip } from "@/components/stat-strip";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DayChart } from "@/components/week-charts";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { isWeb } from "@/lib/target";

const route = getRouteApi("/app/projects/$key");

const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" };

export function ProjectDetailPage() {
  const t = useTranslations("projects.detail");
  const te = useTranslations("errors");
  const locale = useLocale();
  const tag = intlTag(locale);
  const { key } = route.useParams();
  const search = route.useSearch();
  const zone = useSession().data?.zone ?? "UTC";
  const { period, page, sort, sortParams, params: periodKeep } = parsePeriodPage(zone, search, locale);
  const requested = parseProjectTab(search);

  const detail = useQuery({
    queryKey: ["projects.detail", key, period.range, periodKeep.date, page, sort],
    queryFn: () => api.projects.detail({ key, range: period.range, date: periodKeep.date, page, sort }),
  });
  const runningQuery = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  // The Team tab is for those who may assign people to this project, on a server with accounts.
  const teamQuery = useQuery({
    queryKey: ["members.projectTeam", detail.data?.project.id],
    queryFn: () => api.members.projectTeam({ projectId: detail.data?.project.id as string }),
    enabled: isWeb && !!detail.data?.project.id,
    retry: false,
  });
  const team = teamQuery.data ?? undefined;
  const tab = requested === "team" && !team ? "overview" : requested;
  const prefs = useQuery({ queryKey: ["preferences.get"], queryFn: () => api.preferences.get() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });

  if (detail.data === null)
    return (
      <>
        <PageHeader title={t("breadcrumb")} />
        <div className="p-6">
          <EmptyState title={te("project.notFound")} />
        </div>
      </>
    );
  if (!detail.data) return <PageHeader title={t("breadcrumb")} />;

  const { project: p, entries, days, totalMs } = detail.data;
  const running = runningQuery.data?.[0];
  const keep: Record<string, string> = { tab, ...periodKeep, ...sortParams };
  const tabSearch = (value: string) => ({ ...periodKeep, tab: value });
  const stats = [
    {
      label: t("stats.totalTracked"),
      value: <TrackedOfPlanned trackedMs={p.totalMs} plannedMinutes={p.plannedMinutes} share={p.usedShare} size="lg" />,
    },
    { label: period.label, value: formatDuration(totalMs, tag) },
    {
      label: t("stats.lastTracked"),
      value: p.lastStartedAt ? formatDay(zone, p.lastStartedAt, DATE, tag) : t("never"),
    },
  ];

  return (
    <>
      <PageCommands page={{ kind: "project", project: { ...p, tracked: formatDuration(p.totalMs, tag) } }} />
      <PageHeader title={`${p.key} ${p.name}`} parents={[{ label: t("breadcrumb"), to: "/projects" }]} />
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <ProjectKey value={p.key} color={p.color} />
              {p.client && (
                <ClientBadge
                  name={p.client}
                  color={p.color}
                  to={p.clientSlug ? { to: "/clients/$slug", params: { slug: p.clientSlug } } : undefined}
                />
              )}
            </div>
            <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
              {p.name}
              {p.running && <PingDot className="size-4" />}
            </h1>
            {p.archived && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">{t("archived")}</Badge>
              </div>
            )}
            <PropertiesList properties={p.properties} />
            <Notes markdown={p.notes} className="max-w-prose" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(p.canEdit || p.canDelete) && (
              <ProjectActions
                project={{ ...p, tracked: formatDuration(p.totalMs, tag) }}
                redirectAfter="/projects"
                size="icon-lg"
              />
            )}
            <PinButton projectId={p.id} pinned={prefs.data?.pinned.includes(p.id) ?? false} />
            <ProjectTimerButton size="lg" project={p} running={running} archived={p.archived} />
          </div>
        </div>

        <RouteTabs
          value={tab}
          tabs={[
            { value: "overview", label: t("tabs.overview"), search: tabSearch("overview") },
            { value: "entries", label: t("tabs.entries"), search: tabSearch("entries") },
            ...(team ? [{ value: "team", label: t("tabs.team"), search: tabSearch("team") }] : []),
          ]}
        />

        {tab === "overview" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <PeriodNav period={period} extra={{ tab }} />
            </div>
            <StatStrip stats={stats} />
            <Card>
              <CardHeader>
                <CardTitle>{t("trackedPerDay")}</CardTitle>
                <CardDescription>{period.label}</CardDescription>
              </CardHeader>
              <CardContent>
                <DayChart days={days} color={p.color} />
              </CardContent>
            </Card>
          </>
        )}

        {tab === "team" && team && <ProjectTeam projectId={p.id} {...team} />}

        {tab === "entries" && (
          <section className="space-y-3">
            <EntriesTable
              tableId="project-entries"
              zone={zone}
              entries={entries.rows}
              sort={sort}
              editable
              empty={t("noEntries", { period: period.label })}
              toolbarStart={<PeriodNav period={period} extra={{ tab }} />}
              toolbarEnd={!p.archived && caps.data?.canTrack ? <AddEntryButton project={p.key} /> : undefined}
            />
            <Pagination params={keep} {...entries} />
          </section>
        )}
      </div>
    </>
  );
}

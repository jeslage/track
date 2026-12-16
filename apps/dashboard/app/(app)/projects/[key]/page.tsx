import { formatDuration } from "@track/core";
import { formatDay } from "@track/core/pure";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { TrackedOfPlanned } from "@/components/budget-usage";
import { ClientBadge } from "@/components/client-badge";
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
import { accountsEnabled } from "@/lib/auth-mode";
import { getCapabilities, getProjectDetail, getProjects, getRunningTimers } from "@/lib/data";
import { intlTag } from "@/lib/locales";
import { getProjectTeamView } from "@/lib/members";
import { decodeParam } from "@/lib/params";
import { requireSession } from "@/lib/session";
import { parsePeriodPage, parseProjectTab } from "@/lib/view-params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const { actor } = await requireSession();
  const t = await getTranslations("projects");
  const key = decodeParam((await params).key);
  const project = key === null ? undefined : getProjects(actor).find((p) => p.key.toLowerCase() === key.toLowerCase());
  return { title: project ? `${project.key} ${project.name}` : t("metaTitleFallback") };
}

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
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { actor, zone, pinned } = await requireSession();
  const t = await getTranslations("projects.detail");
  const locale = await getLocale();
  const tag = intlTag(locale);
  const { key } = await params;
  const sp = await searchParams;
  const { period, page, sort, sortParams, params: periodKeep } = parsePeriodPage(zone, sp, locale);
  const requested = parseProjectTab(sp);
  const decoded = decodeParam(key);
  if (decoded === null) notFound();
  const detail = getProjectDetail(actor, decoded, period, page, new Date(), sort);
  if (!detail) notFound();
  const { project: p, entries, days, totalMs } = detail;
  const path = `/projects/${p.key}`;
  const [running] = getRunningTimers(actor);
  const team = accountsEnabled() ? getProjectTeamView(actor, detail.project.id) : undefined;
  // The Team tab is for those who may assign people to this project; for everyone else the link falls back to Overview.
  const tab = requested === "team" && !team ? "overview" : requested;
  const keep = { tab, ...periodKeep, ...sortParams };
  const tabHref = (t: string) => `${path}?${new URLSearchParams({ ...periodKeep, tab: t })}`;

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
      <PageHeader title={`${p.key} ${p.name}`} parents={[{ label: t("breadcrumb"), href: "/projects" }]} />
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <ProjectKey value={p.key} color={p.color} />
              {p.client && (
                <ClientBadge name={p.client} color={p.color} href={p.clientSlug && `/clients/${p.clientSlug}`} />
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
            <PinButton projectId={p.id} pinned={pinned.includes(p.id)} />
            <ProjectTimerButton size="lg" project={p} running={running} archived={p.archived} />
          </div>
        </div>

        <RouteTabs
          value={tab}
          tabs={[
            { value: "overview", label: t("tabs.overview"), href: tabHref("overview") },
            { value: "entries", label: t("tabs.entries"), href: tabHref("entries") },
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
              toolbarStart={<PeriodNav period={period} path={path} extra={{ tab }} />}
              toolbarEnd={
                !p.archived && getCapabilities(actor).canTrack ? <AddEntryButton project={p.key} /> : undefined
              }
            />
            <Pagination path={path} params={keep} {...entries} />
          </section>
        )}
      </div>
    </>
  );
}

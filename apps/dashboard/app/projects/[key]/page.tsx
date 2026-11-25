import { formatDuration } from "@track/core";
import { notFound } from "next/navigation";
import { ClientBadge } from "@/components/client-badge";
import { EntriesTable } from "@/components/entries-table";
import { AddEntryButton } from "@/components/entry-actions";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PeriodNav } from "@/components/period-nav";
import { PingDot } from "@/components/ping-dot";
import { ProjectActions } from "@/components/project-actions";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { RouteTabs } from "@/components/route-tabs";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DayChart } from "@/components/week-charts";
import { getProjectDetail, getRunningTimers } from "@/lib/data";
import { parsePeriodPage, parseProjectTab } from "@/lib/view-params";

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
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { key } = await params;
  const sp = await searchParams;
  const { period, page, params: periodKeep } = parsePeriodPage(sp);
  const tab = parseProjectTab(sp);
  const keep = { tab, ...periodKeep };
  const detail = getProjectDetail(decodeURIComponent(key), period, page);
  if (!detail) notFound();
  const { project: p, entries, days, totalMs } = detail;
  const path = `/projects/${p.key}`;
  const [running] = getRunningTimers();
  const tabHref = (t: string) =>
    `${path}?${new URLSearchParams({ ...periodKeep, tab: t })}`;

  const stats = [
    { label: "Total tracked", value: formatDuration(p.totalMs) },
    { label: period.label, value: formatDuration(totalMs) },
    { label: "Entries in period", value: String(entries.total) },
    {
      label: "Last tracked",
      value: p.lastStartedAt
        ? new Date(p.lastStartedAt).toLocaleDateString("en-GB", DATE)
        : "never",
    },
  ];

  return (
    <>
      <PageHeader
        title={`${p.key} ${p.name}`}
        parents={[{ label: "Projects", href: "/projects" }]}
      />
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <ProjectKey value={p.key} color={p.color} />
              {p.client && (
                <ClientBadge
                  name={p.client}
                  color={p.color}
                  href={p.clientSlug && `/clients/${p.clientSlug}`}
                />
              )}
            </div>

            <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
              {p.name}
              {p.running && <PingDot className="size-4" />}
            </h1>

            {(p.archived || p.tags.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {p.archived && <Badge variant="secondary">archived</Badge>}
                {p.tags.map((tag) => (
                  <Badge key={tag} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <ProjectActions
              project={{ ...p, tracked: formatDuration(p.totalMs) }}
              redirectAfter="/projects"
            />
            <ProjectTimerButton
              size="lg"
              project={p}
              running={running}
              archived={p.archived}
            />
          </div>
        </div>

        <RouteTabs
          value={tab}
          tabs={[
            { value: "overview", label: "Overview", href: tabHref("overview") },
            { value: "timers", label: "Timers", href: tabHref("timers") },
          ]}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <PeriodNav period={period} path={path} extra={{ tab }} />
          {tab === "timers" && !p.archived && (
            <AddEntryButton project={p.key} />
          )}
        </div>

        {tab === "overview" && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {stats.map((s) => (
                <Card key={s.label}>
                  <CardHeader>
                    <CardDescription>{s.label}</CardDescription>
                    <CardTitle className="text-2xl tabular-nums">
                      {s.value}
                    </CardTitle>
                  </CardHeader>
                </Card>
              ))}
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Tracked per day</CardTitle>
                <CardDescription>{period.label}</CardDescription>
              </CardHeader>
              <CardContent>
                <DayChart days={days} color={p.color} />
              </CardContent>
            </Card>
          </>
        )}

        {tab === "timers" && (
          <section className="space-y-3">
            <EntriesTable
              entries={entries.rows}
              editable
              empty={`No timers in ${period.label}.`}
            />
            <Pagination path={path} params={keep} {...entries} />
          </section>
        )}
      </div>
    </>
  );
}

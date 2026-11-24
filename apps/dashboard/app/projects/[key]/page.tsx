import { formatDuration } from "@track/core";
import { notFound } from "next/navigation";
import { ClientBadge } from "@/components/client-badge";
import { EntriesTable } from "@/components/entries-table";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PeriodNav } from "@/components/period-nav";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { ProjectPlayButton } from "@/components/project-play-button";
import { StopTimerButton } from "@/components/stop-timer-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DayChart } from "@/components/week-charts";
import { getProjectDetail, getRunningTimers } from "@/lib/data";
import { parsePeriodPage } from "@/lib/view-params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { key } = await params;
  const { period, page, params: keep } = parsePeriodPage(await searchParams);
  const detail = getProjectDetail(decodeURIComponent(key), period, page);
  if (!detail) notFound();
  const { project: p, entries, days, totalMs } = detail;
  const path = `/projects/${p.key}`;
  const [running] = getRunningTimers();

  const stats = [
    { label: "Total tracked", value: formatDuration(p.totalMs) },
    { label: period.label, value: formatDuration(totalMs) },
    { label: "Entries in period", value: String(entries.total) },
    {
      label: "Last tracked",
      value: p.lastStartedAt ? new Date(p.lastStartedAt).toLocaleDateString("en-GB", DATE) : "never",
    },
  ];

  return (
    <>
      <PageHeader title={`${p.key} ${p.name}`} parents={[{ label: "Projects", href: "/projects" }]} />
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
            {p.running && <PingDot className="size-4" />}
            {p.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <ProjectKey value={p.key} color={p.color} />
              {p.client ? (
                <ClientBadge name={p.client} color={p.color} href={p.clientSlug && `/clients/${p.clientSlug}`} />
              ) : (
                <span className="text-muted-foreground">No client</span>
              )}
              {p.archived && <Badge variant="secondary">archived</Badge>}
              {p.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {p.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            {p.running && running ? (
              <StopTimerButton
                look="large"
                id={running.id}
                forgotten={running.forgotten}
                label={`${p.key} ${p.name}`}
              />
            ) : (
              !p.archived && (
                <ProjectPlayButton
                  large
                  projectKey={p.key}
                  label={`${p.key} ${p.name}`}
                  running={
                    running ? { forgotten: running.forgotten, label: `${running.key} ${running.project}` } : null
                  }
                />
              )
            )}
          </div>
        </div>

        <PeriodNav period={period} path={path} />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((s) => (
            <Card key={s.label}>
              <CardHeader>
                <CardDescription>{s.label}</CardDescription>
                <CardTitle className="text-2xl tabular-nums">{s.value}</CardTitle>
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

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Timers</h2>
          <EntriesTable entries={entries.rows} empty={`No timers in ${period.label}.`} />
          <Pagination path={path} params={keep} {...entries} />
        </section>
      </div>
    </>
  );
}

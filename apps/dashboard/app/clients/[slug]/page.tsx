import { formatDuration } from "@track/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClientActions } from "@/components/client-actions";
import { EntriesTable } from "@/components/entries-table";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { PeriodNav } from "@/components/period-nav";
import { PingDot } from "@/components/ping-dot";
import { AddProjectButton } from "@/components/project-actions";
import { ProjectKey } from "@/components/project-key";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DayChart, ProjectChart } from "@/components/week-charts";
import { formatDate } from "@/lib/buckets";
import { getClientDetail } from "@/lib/data";
import { parsePeriodPage } from "@/lib/view-params";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const DATE: Intl.DateTimeFormatOptions = { weekday: "short", day: "2-digit", month: "short", year: "numeric" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { slug } = await params;
  const { period, page, params: keep } = parsePeriodPage(await searchParams);
  const detail = getClientDetail(decodeURIComponent(slug), period, page);
  if (!detail) notFound();
  const { client: c, entries, entryCount, days, periodMs, totalMs, projects, lastStartedAt, running } = detail;
  const path = `/clients/${slug}`;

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
          <h1 className="flex items-center gap-3 text-3xl font-semibold tracking-tight">
            {running && <PingDot className="size-4" />}
            {c.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {c.code && <ProjectKey value={c.code} color={c.color} />}
            <Link
              href={`/reports?client=${c.code ?? c.id}&month=${formatDate(new Date()).slice(0, 7)}`}
              className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
            >
              Report
            </Link>
            {c.id && (
              <>
                <AddProjectButton clientId={c.id} />
                <ClientActions client={{ ...c, id: c.id }} redirectAfterDelete="/clients" />
              </>
            )}
          </div>
        </div>

        <PeriodNav period={period} path={path} />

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

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Timers</h2>
          <EntriesTable entries={entries.rows} showProject editable empty={`No timers in ${period.label}.`} />
          <Pagination path={path} params={keep} {...entries} />
        </section>
      </div>
    </>
  );
}

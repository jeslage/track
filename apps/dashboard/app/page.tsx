import { formatDuration } from "@track/core";
import { PageHeader } from "@/components/page-header";
import { PeriodNav } from "@/components/period-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientChart, DayChart, ProjectChart } from "@/components/week-charts";
import { parseDate } from "@/lib/buckets";
import { getPeriodStats } from "@/lib/data";
import { resolvePeriod } from "@/lib/period";
import { firstValues, periodParams } from "@/lib/schemas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  // Bad params fall back to the current week instead of failing.
  const parsed = periodParams.safeParse(firstValues(await searchParams));
  const { range, date } = parsed.success ? parsed.data : { range: "week" as const, date: undefined };
  const period = resolvePeriod(range, date ? parseDate(date) : undefined);
  const stats = getPeriodStats(period);

  const daysTracked = stats.days.filter((d) => d.ms > 0).length;
  const scope = period.includesToday ? `This ${range}` : range === "week" ? "Week" : "Month";
  const cards = [
    ...(period.includesToday ? [{ label: "Today", value: formatDuration(stats.todayMs) }] : []),
    { label: scope, value: formatDuration(stats.totalMs) },
    { label: "Avg per tracked day", value: daysTracked ? formatDuration(stats.totalMs / daysTracked) : "–" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="space-y-6 p-6">
        <PeriodNav period={period} />

        <div className={`grid gap-4 ${cards.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
          {cards.map((s) => (
            <Card key={s.label}>
              <CardHeader>
                <CardDescription>{s.label}</CardDescription>
                <CardTitle className="text-3xl tabular-nums">{s.value}</CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Tracked per day</CardTitle>
              <CardDescription>{period.label}</CardDescription>
            </CardHeader>
            <CardContent>
              <DayChart days={stats.days} clients={stats.clients} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>By client</CardTitle>
              <CardDescription>{period.label}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.clients.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nothing tracked in this {range}.</p>
              ) : (
                <ClientChart clients={stats.clients} />
              )}
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>By project</CardTitle>
              <CardDescription>{period.label}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.projects.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nothing tracked in this {range}.</p>
              ) : (
                <ProjectChart projects={stats.projects} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

import { formatDuration } from "@track/core";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DayChart, ProjectChart } from "@/components/week-charts";
import { getWeekStats } from "@/lib/data";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default function Page() {
  const week = getWeekStats();
  const daysWorked = week.days.filter((d) => d.ms > 0).length;

  const stats = [
    { label: "Today", value: formatDuration(week.todayMs) },
    { label: "This week", value: formatDuration(week.weekMs) },
    { label: "Avg per tracked day", value: daysWorked ? formatDuration(week.weekMs / daysWorked) : "–" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" />
      <div className="space-y-6 p-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {stats.map((s) => (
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
              <CardDescription>Current week, today highlighted</CardDescription>
            </CardHeader>
            <CardContent>
              <DayChart days={week.days} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>By project</CardTitle>
              <CardDescription>Current week</CardDescription>
            </CardHeader>
            <CardContent>
              {week.projects.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nothing tracked this week.</p>
              ) : (
                <ProjectChart projects={week.projects} />
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

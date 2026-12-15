import { formatDuration } from "@track/core";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { PeriodNav } from "@/components/period-nav";
import { StatStrip } from "@/components/stat-strip";
import { TimerCard } from "@/components/timer-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientChart, DayChart, ProjectChart } from "@/components/week-charts";
import { getPeriodStats } from "@/lib/data";
import { intlTag } from "@/lib/locales";
import { resolvePeriod } from "@/lib/period";
import { firstValues, periodParams } from "@/lib/schemas";
import { requireSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const t = await getTranslations("dashboard");
  const session = await requireSession();
  // Bad params fall back to the current week instead of failing.
  const parsed = periodParams.safeParse(firstValues(await searchParams));
  const { range, date } = parsed.success ? parsed.data : { range: "week" as const, date: undefined };
  const period = resolvePeriod(session.zone, range, date, new Date(), session.locale);
  const stats = getPeriodStats(period, session.actor);

  const daysTracked = stats.days.filter((d) => d.ms > 0).length;
  const scope = period.includesToday
    ? range === "week"
      ? t("cards.thisWeek")
      : t("cards.thisMonth")
    : range === "week"
      ? t("cards.week")
      : t("cards.month");
  const emptyDescription = t(range === "week" ? "empty.week" : "empty.month");
  const tag = intlTag(session.locale);
  const cards = [
    ...(period.includesToday ? [{ label: t("cards.today"), value: formatDuration(stats.todayMs, tag) }] : []),
    { label: scope, value: formatDuration(stats.totalMs, tag) },
    { label: t("cards.avgPerTrackedDay"), value: daysTracked ? formatDuration(stats.totalMs / daysTracked, tag) : "–" },
  ];

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="space-y-6 p-6">
        <TimerCard actor={session.actor} />

        <PeriodNav period={period} />

        <StatStrip stats={cards} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("charts.trackedPerDay")}</CardTitle>
              <CardDescription>{period.label}</CardDescription>
            </CardHeader>
            <CardContent>
              <DayChart days={stats.days} clients={stats.clients} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("charts.byClient")}</CardTitle>
              <CardDescription>{period.label}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.clients.length === 0 ? (
                <EmptyState title={t("empty.title")} description={emptyDescription} />
              ) : (
                <ClientChart clients={stats.clients} />
              )}
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{t("charts.byProject")}</CardTitle>
              <CardDescription>{period.label}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.projects.length === 0 ? (
                <EmptyState title={t("empty.title")} description={emptyDescription} />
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

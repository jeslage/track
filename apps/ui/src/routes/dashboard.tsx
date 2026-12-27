import { useQuery } from "@tanstack/react-query";
import { formatDuration } from "@track/core/pure";
import { useLocale, useTranslations } from "use-intl";
import { HoursChart } from "@/components/hours-chart";
import { TimerCard } from "@/components/timer-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

/** The first slice of the home page: the timer and the week. More widgets follow. */
export function DashboardPage() {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const week = useQuery({ queryKey: ["stats.period", "week"], queryFn: () => api.stats.period({ range: "week" }) });
  const stats = week.data;
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-6">
      <h1 className="font-semibold text-xl">{t("title")}</h1>
      <TimerCard />
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>{t("cards.today")}</CardDescription>
            <CardTitle className="font-mono tabular-nums">{formatDuration(stats?.todayMs ?? 0, locale)}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{t("cards.thisWeek")}</CardDescription>
            <CardTitle className="font-mono tabular-nums">{formatDuration(stats?.totalMs ?? 0, locale)}</CardTitle>
          </CardHeader>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("charts.trackedPerDay")}</CardTitle>
        </CardHeader>
        <CardContent>
          {stats && <HoursChart buckets={stats.days.map((d) => ({ label: d.label, ms: d.ms, highlight: d.today }))} />}
        </CardContent>
      </Card>
    </div>
  );
}

// How each widget looks, given its data. The dashboard feeds them the person's own numbers (`renderWidgets`), the "Add
// widget" drawer feeds the same views made-up ones (`renderPreviews`), so a preview is always what you would get.

import {
  BriefcaseIcon,
  BuildingsIcon,
  CalendarDotsIcon,
  ChartBarIcon,
  ClockCounterClockwiseIcon,
  GaugeIcon,
  ListChecksIcon,
  PlayIcon,
  PushPinIcon,
  SquaresFourIcon,
  SunIcon,
  TrophyIcon,
} from "@phosphor-icons/react/dist/ssr";
import { formatDuration, formatHours } from "@track/core";
import { formatClock, formatDay } from "@track/core/pure";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BudgetUsage } from "@/components/budget-usage";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { Dot } from "@/components/dot";
import { EmptyState } from "@/components/empty-state";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ClientChart, DayChart, ProjectChart } from "@/components/week-charts";
import type { PeriodStats, RecentProject, RunningTimer } from "@/lib/data";
import { usageLevel } from "@/lib/hours";
import { intlTag } from "@/lib/locales";
import type { Period } from "@/lib/period";
import { groupByDay } from "@/lib/timeline";
import { cn } from "@/lib/utils";
import { type DailyTotal, heatLevel, heatWeeks, type ViewEntry, weekdayAverages } from "@/lib/widget-stats";

/** What a view needs to know about the page it is on (not the person: that is the data). */
export type ViewContext = {
  period: Period;
  range: "week" | "month";
  /** The zone this person's days are cut in. */
  zone: string;
  locale: string;
};

export type BudgetView = {
  key: string;
  name: string;
  color: string | null;
  totalMs: number;
  plannedMinutes: number | null;
  usedShare: number | null;
};

const HEAT = ["bg-muted", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"] as const;
const BAR = { ok: "bg-primary", warn: "bg-amber-500", over: "bg-destructive" } as const;

/** A thin horizontal bar, `share` of the width (0 to 1). */
function Bar({ share, className }: { share: number; className?: string }) {
  return (
    <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
      <div
        className={cn("bg-primary h-full rounded-full", className)}
        style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }}
      />
    </div>
  );
}

const emptyText = (t: Awaited<ReturnType<typeof getTranslations<"dashboard">>>, range: "week" | "month") =>
  t(range === "week" ? "empty.week" : "empty.month");

/** The timer card as it looks when idle, without a person behind it (the real one is `TimerCard`). */
export async function timerPreview() {
  const t = await getTranslations("timer");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("card.idleTitle")}</CardTitle>
        <CardDescription>{t("card.idleHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Button>
          <PlayIcon data-icon="inline-start" />
          {t("start")}
        </Button>
      </CardContent>
    </Card>
  );
}

export async function statsView(ctx: ViewContext, stats: PeriodStats) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  const { period, range } = ctx;
  const daysTracked = stats.days.filter((d) => d.ms > 0).length;
  const scope = period.includesToday
    ? range === "week"
      ? t("cards.thisWeek")
      : t("cards.thisMonth")
    : range === "week"
      ? t("cards.week")
      : t("cards.month");
  return (
    <StatStrip
      stats={[
        ...(period.includesToday ? [{ label: t("cards.today"), value: formatDuration(stats.todayMs, tag) }] : []),
        { label: scope, value: formatDuration(stats.totalMs, tag) },
        {
          label: t("cards.avgPerTrackedDay"),
          value: daysTracked ? formatDuration(stats.totalMs / daysTracked, tag) : "–",
        },
      ]}
    />
  );
}

export async function perDayView(ctx: ViewContext, stats: PeriodStats) {
  const t = await getTranslations("dashboard");
  return (
    <WidgetCard title={t("charts.trackedPerDay")} icon={<ChartBarIcon />} description={ctx.period.label}>
      <DayChart days={stats.days} clients={stats.clients} />
    </WidgetCard>
  );
}

export async function byClientView(ctx: ViewContext, stats: PeriodStats) {
  const t = await getTranslations("dashboard");
  return (
    <WidgetCard title={t("charts.byClient")} icon={<BuildingsIcon />} description={ctx.period.label}>
      {stats.clients.length === 0 ? (
        <EmptyState title={t("empty.title")} description={emptyText(t, ctx.range)} />
      ) : (
        <ClientChart clients={stats.clients} />
      )}
    </WidgetCard>
  );
}

export async function byProjectView(ctx: ViewContext, stats: PeriodStats) {
  const t = await getTranslations("dashboard");
  return (
    <WidgetCard title={t("charts.byProject")} icon={<BriefcaseIcon />} description={ctx.period.label}>
      {stats.projects.length === 0 ? (
        <EmptyState title={t("empty.title")} description={emptyText(t, ctx.range)} />
      ) : (
        <ProjectChart projects={stats.projects} />
      )}
    </WidgetCard>
  );
}

export async function topProjectsView(ctx: ViewContext, stats: PeriodStats) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  const top = stats.projects.slice(0, 5);
  const max = top[0]?.ms ?? 0;
  return (
    <WidgetCard title={t("widgets.topProjects.title")} icon={<TrophyIcon />} description={ctx.period.label}>
      {top.length === 0 ? (
        <EmptyState title={t("empty.title")} description={emptyText(t, ctx.range)} />
      ) : (
        <ol className="space-y-3">
          {top.map((p) => (
            <li key={p.key} className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm">
                <ProjectKey value={p.key} color={p.color} className="shrink-0" />
                <Link href={`/projects/${p.key}`} className="min-w-0 flex-1 truncate hover:underline">
                  {p.name}
                </Link>
                <span className="tabular-nums">{formatDuration(p.ms, tag)}</span>
              </div>
              <Bar share={max ? p.ms / max : 0} />
            </li>
          ))}
        </ol>
      )}
    </WidgetCard>
  );
}

export async function recentView(projects: RecentProject[], running: RunningTimer | undefined, canTrack: boolean) {
  const t = await getTranslations("dashboard");
  return (
    <WidgetCard title={t("widgets.recent.title")} icon={<ClockCounterClockwiseIcon />}>
      {projects.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("w.noRecent")}</p>
      ) : (
        <ul className="space-y-2">
          {projects.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <Link
                href={`/projects/${p.key}`}
                title={p.name}
                className="group/recent flex min-w-0 flex-1 items-center gap-2"
              >
                <ProjectKey value={p.key} color={p.color} className="w-14 shrink-0 text-center whitespace-nowrap" />
                <span className="min-w-0 flex-1 truncate text-sm group-hover/recent:underline">{p.name}</span>
              </Link>
              {canTrack && <ProjectTimerButton size="icon-xs" project={p} running={running} />}
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

export async function pinnedView(projects: RecentProject[], running: RunningTimer | undefined, canTrack: boolean) {
  const t = await getTranslations("dashboard");
  return (
    <WidgetCard title={t("widgets.pinned.title")} icon={<PushPinIcon />}>
      {projects.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("w.noPinned")}</p>
      ) : (
        <ul className="space-y-2">
          {projects.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <Link
                href={`/projects/${p.key}`}
                title={p.client ? `${p.client}: ${p.name}` : p.name}
                className="group/pinned flex min-w-0 flex-1 items-center gap-2"
              >
                <ProjectKey value={p.key} color={p.color} className="w-14 shrink-0 text-center whitespace-nowrap" />
                <span className="min-w-0 flex-1 truncate text-sm group-hover/pinned:underline">{p.name}</span>
                {p.client && (
                  <span className="text-muted-foreground hidden truncate text-xs @md:inline">{p.client}</span>
                )}
              </Link>
              {canTrack && <ProjectTimerButton size="icon-xs" project={p} running={running} />}
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

export async function heatmapView(ctx: ViewContext, daily: DailyTotal[]) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  const max = Math.max(0, ...daily.map((d) => d.ms));
  const date = new Intl.DateTimeFormat(tag, { timeZone: "UTC", dateStyle: "medium" });
  return (
    <WidgetCard
      title={t("widgets.heatmap.title")}
      icon={<SquaresFourIcon />}
      description={t("widgets.heatmap.description")}
    >
      {/* One column per week, cells filling the card's width (a square each), so nothing has to scroll. */}
      <div className="grid auto-cols-fr grid-flow-col grid-rows-7 gap-px @md:gap-0.5 @xl:gap-[3px]">
        {heatWeeks(daily).flatMap((week, w) =>
          week.map((day, i) =>
            day ? (
              <div
                key={day.key}
                className={cn("aspect-square rounded-[2px]", HEAT[heatLevel(day.ms, max)])}
                title={t("w.heatCell", {
                  date: date.format(new Date(`${day.key}T00:00:00Z`)),
                  duration: formatDuration(day.ms, tag),
                })}
              />
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: padding cells have no identity
              <div key={`pad${w}-${i}`} className="aspect-square" />
            ),
          ),
        )}
      </div>
      <div className="text-muted-foreground mt-3 flex items-center justify-end gap-1.5 text-xs">
        {t("w.less")}
        {HEAT.map((c) => (
          <span key={c} className={cn("size-2.5 rounded-[3px]", c)} />
        ))}
        {t("w.more")}
      </div>
    </WidgetCard>
  );
}

export async function weekdaysView(ctx: ViewContext, daily: DailyTotal[]) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  const avg = weekdayAverages(daily);
  const max = Math.max(...avg);
  // 2024-01-01 was a Monday.
  const names = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(tag, { timeZone: "UTC", weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + i))),
  );
  return (
    <WidgetCard title={t("widgets.weekdays.title")} icon={<CalendarDotsIcon />}>
      <div className="grid h-40 grid-cols-7 items-end gap-2">
        {avg.map((ms, i) => (
          <div
            key={names[i]}
            className="flex h-full flex-col items-center justify-end gap-1"
            title={t("w.weekdayCell", { day: names[i], duration: formatDuration(ms, tag) })}
          >
            <span className="text-muted-foreground hidden h-4 text-xs tabular-nums @lg:block">
              {ms ? formatDuration(ms, tag) : ""}
            </span>
            <div
              className="bg-primary w-full max-w-8 rounded-t-md"
              style={{ height: `${max ? Math.max(2, (ms / max) * 100) : 2}%`, opacity: ms ? 1 : 0.2 }}
            />
            <span className="text-muted-foreground text-xs">{names[i]}</span>
          </div>
        ))}
      </div>
    </WidgetCard>
  );
}

export async function budgetsView(ctx: ViewContext, rows: BudgetView[]) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  return (
    <WidgetCard title={t("widgets.budgets.title")} icon={<GaugeIcon />}>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("w.noBudgets")}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((p) => (
            <li key={p.key} className="space-y-1.5">
              <div className="flex items-center gap-2 text-sm">
                <ProjectKey value={p.key} color={p.color} className="shrink-0" />
                <Link href={`/projects/${p.key}`} className="min-w-0 flex-1 truncate hover:underline">
                  {p.name}
                </Link>
                <span className="text-muted-foreground hidden text-xs tabular-nums @sm:inline">
                  {formatDuration(p.totalMs, tag)} / {formatHours(p.plannedMinutes ?? 0, tag)}
                </span>
                <BudgetUsage share={p.usedShare} />
              </div>
              <Bar share={p.usedShare ?? 0} className={BAR[usageLevel(p.usedShare ?? 0)]} />
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

export async function todayView(ctx: ViewContext, entries: ViewEntry[]) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  const [group] = groupByDay(entries, ctx.zone);
  return (
    <WidgetCard
      title={t("widgets.today.title")}
      icon={<SunIcon />}
      description={group ? formatDuration(group.totalMs, tag) : undefined}
    >
      {!group ? (
        <p className="text-muted-foreground text-sm">{t("w.noEntriesToday")}</p>
      ) : (
        <ul className="space-y-2">
          {group.items.map((item) =>
            item.kind === "gap" ? (
              <li key={`gap-${item.until}`} className="text-muted-foreground border-l border-dashed pl-3 text-xs">
                {t("w.idle", { duration: formatDuration(item.ms, tag) })}
              </li>
            ) : (
              <li key={item.entry.id} className="flex items-center gap-2 text-sm">
                <Dot color={item.entry.clientColor} />
                <span className="text-muted-foreground w-24 shrink-0 text-xs tabular-nums">
                  {formatClock(ctx.zone, item.entry.startedAt)}–
                  {item.entry.endedAt ? formatClock(ctx.zone, item.entry.endedAt) : t("w.now")}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.entry.description || item.entry.project}</span>
                <span className="tabular-nums">{formatDuration(item.entry.durationMs, tag)}</span>
              </li>
            ),
          )}
        </ul>
      )}
    </WidgetCard>
  );
}

export async function latestView(ctx: ViewContext, entries: ViewEntry[]) {
  const t = await getTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  return (
    <WidgetCard
      title={t("widgets.latest.title")}
      icon={<ListChecksIcon />}
      action={
        <Link href="/entries" className="text-muted-foreground text-xs hover:underline">
          {t("w.viewAll")}
        </Link>
      }
    >
      {entries.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("w.noLatest")}</p>
      ) : (
        <ul className="space-y-2">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center gap-2 text-sm">
              <Dot color={e.clientColor} />
              <span className="min-w-0 flex-1 truncate">{e.description || e.project}</span>
              <span className="text-muted-foreground text-xs">
                {formatDay(ctx.zone, e.startedAt, { year: undefined, weekday: "short" }, tag)}
              </span>
              <span className="tabular-nums">{formatDuration(e.durationMs, tag)}</span>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  );
}

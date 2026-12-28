// How each widget looks, given its data. The dashboard feeds them the person's own numbers (`renderWidgets`), the "Add
// widget" drawer feeds the same views made-up ones (`renderPreviews`), so a preview is always what you would get.

import {
  BriefcaseIcon,
  BuildingsIcon,
  CalendarDotsIcon,
  ChartBarIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  GaugeIcon,
  ListChecksIcon,
  PlayIcon,
  PushPinIcon,
  SquaresFourIcon,
  SunIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { PeriodStats, RecentProject, RunningTimer } from "@track/api/queries";
import { formatClock, formatDay, formatDuration, formatHours } from "@track/core/pure";
import { usageLevel } from "@track/shared/hours";
import { intlTag } from "@track/shared/locales";
import type { Period } from "@track/shared/period";
import { groupByDay } from "@track/shared/timeline";
import {
  type DailyTotal,
  heatLevel,
  heatWeeks,
  type Schedule,
  type ViewEntry,
  weekdayAverages,
} from "@track/shared/widget-stats";
import { useTranslations } from "use-intl";
import { BudgetUsage } from "@/components/budget-usage";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { Dot } from "@/components/dot";
import { EmptyState } from "@/components/empty-state";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { StatStrip } from "@/components/stat-strip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClientChart, DayChart, ProjectChart } from "@/components/week-charts";
import { cn } from "@/lib/utils";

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

const emptyText = (t: ReturnType<typeof useTranslations<"dashboard">>, range: "week" | "month") =>
  t(range === "week" ? "empty.week" : "empty.month");

/** The timer card as it looks when idle, without a person behind it (the real one is `TimerCard`). */
export function TimerPreview() {
  const t = useTranslations("timer");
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

export function StatsView({ ctx, stats }: { ctx: ViewContext; stats: PeriodStats }) {
  const t = useTranslations("dashboard");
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

export function PerDayView({ ctx, stats }: { ctx: ViewContext; stats: PeriodStats }) {
  const t = useTranslations("dashboard");
  return (
    <WidgetCard title={t("charts.trackedPerDay")} icon={<ChartBarIcon />} description={ctx.period.label}>
      <DayChart days={stats.days} clients={stats.clients} />
    </WidgetCard>
  );
}

const CHART_FILLS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** A project's colour in the schedule: its client's, lighter for each further project of the same client; grey for "other". */
function seriesFills(series: Schedule["series"]): string[] {
  const seen = new Map<string, number>();
  return series.map((p, i) => {
    if (p.other) return "color-mix(in oklab, var(--muted-foreground) 60%, var(--background))";
    if (!p.color) return CHART_FILLS[i % CHART_FILLS.length];
    const n = seen.get(p.color) ?? 0;
    seen.set(p.color, n + 1);
    return `color-mix(in oklab, ${p.color} ${Math.max(35, 100 - n * 20)}%, var(--background))`;
  });
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** Minutes on a day's clock as `HH:mm`. */
const clockText = (min: number) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`; // 1440 reads "24:00"

/**
 * When the work happened: a column per day of the period under calendar-week headers, the day's clock on the y-axis
 * and a block from the start to the end of each stretch of work, in the colour of its project.
 */
export function ScheduleView({ ctx, schedule }: { ctx: ViewContext; schedule: Schedule }) {
  const t = useTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  const { axis, days, weeks, series } = schedule;
  const fills = seriesFills(series);
  const startMin = axis.from * 60;
  const spanMin = (axis.to - axis.from) * 60;
  const pct = (min: number) => `${((min - startMin) / spanMin) * 100}%`;
  const ticks = Array.from(
    { length: Math.floor((axis.to - axis.from) / axis.step) + 1 },
    (_, i) => axis.from + i * axis.step,
  );
  const date = new Intl.DateTimeFormat(tag, { timeZone: "UTC", dateStyle: "medium" });
  const dayDate = (key: string) => date.format(new Date(`${key}T12:00:00Z`));
  const seriesName = (i: number) => (series[i].other ? t("w.other") : series[i].name);
  const group = (count: number) => ({ flex: `${count} 1 0`, minWidth: 0 });
  const labelCls = ctx.range === "week" ? "" : "hidden @md:block";
  const hasWork = days.some((d) => d.blocks.length > 0);
  const averages = schedule.average
    ? [
        {
          at: schedule.average.start,
          label: t("w.avg", { time: clockText(schedule.average.start) }),
          title: t("w.avgStart"),
        },
        {
          at: schedule.average.end,
          label: t("w.avg", { time: clockText(schedule.average.end) }),
          title: t("w.avgEnd"),
        },
      ]
    : [];

  return (
    <WidgetCard title={t("widgets.schedule.title")} icon={<ClockIcon />} description={ctx.period.label}>
      {!hasWork ? (
        <EmptyState title={t("empty.title")} description={emptyText(t, ctx.range)} />
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2">
            <div className="text-muted-foreground w-14 shrink-0 text-[11px] tabular-nums">
              <div className="h-5" />
              <div className="relative h-56 @xl:h-72">
                {ticks
                  .filter((h) => !averages.some((m) => Math.abs(h * 60 - m.at) < spanMin * 0.07))
                  .map((h) => (
                    <span
                      key={h}
                      className="absolute right-0 -translate-y-1/2 leading-none"
                      style={{ top: pct(h * 60) }}
                    >
                      {pad2(h)}:00
                    </span>
                  ))}
                {averages.map((m) => (
                  <span
                    key={m.title}
                    title={m.title}
                    className="text-foreground absolute right-0 -translate-y-1/2 leading-none font-medium"
                    style={{ top: pct(m.at) }}
                  >
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex h-5">
                {weeks.map((w) => (
                  <div
                    key={w.start}
                    style={group(w.count)}
                    className="text-muted-foreground border-l border-dashed pl-1 text-[11px] leading-5 whitespace-nowrap"
                  >
                    {t("w.week", { week: w.week })}
                  </div>
                ))}
              </div>
              <div className="relative h-56 @xl:h-72">
                {ticks.map((h) => (
                  <div key={h} className="border-border/70 absolute inset-x-0 border-t" style={{ top: pct(h * 60) }} />
                ))}
                {averages.map((m) => (
                  <div
                    key={m.title}
                    className="border-foreground/50 pointer-events-none absolute inset-x-0 z-10 border-t border-dashed"
                    style={{ top: pct(m.at) }}
                  />
                ))}
                <div className="absolute inset-0 flex">
                  {weeks.map((w) => (
                    <div key={w.start} style={group(w.count)} className="flex border-l border-dashed">
                      {days.slice(w.start, w.start + w.count).map((d) => (
                        <div key={d.key} className={cn("relative min-w-0 flex-1 px-px", d.today && "bg-muted/50")}>
                          {d.blocks.map((b, i) => {
                            const range = t("w.range", { from: clockText(b.from), to: clockText(b.to) });
                            const perProject = series
                              .map((p, si) => ({
                                si,
                                p,
                                ms: d.blocks
                                  .filter((x) => x.series === si)
                                  .reduce((a, x) => a + (x.to - x.from) * 60_000, 0),
                              }))
                              .filter((x) => x.ms > 0);
                            return (
                              <Popover
                                // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no id; the list never reorders
                                key={i}
                              >
                                <PopoverTrigger
                                  openOnHover
                                  delay={60}
                                  closeDelay={0}
                                  aria-label={`${dayDate(d.key)}: ${seriesName(b.series)}, ${range}`}
                                  className="absolute inset-x-px min-h-0.5 cursor-default rounded-[3px] border border-[var(--card)]"
                                  style={{
                                    top: pct(Math.max(b.from, startMin)),
                                    height: `${((Math.min(b.to, axis.to * 60) - Math.max(b.from, startMin)) / spanMin) * 100}%`,
                                    backgroundColor: fills[b.series],
                                  }}
                                />
                                <PopoverContent side="right" className="w-60 gap-2 rounded-2xl p-3 text-xs">
                                  <div className="flex items-baseline justify-between gap-3">
                                    <span className="font-medium">{dayDate(d.key)}</span>
                                    <span className="text-muted-foreground tabular-nums">
                                      {t("w.dayTotal", { duration: formatDuration(d.ms, tag) })}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="size-2.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: fills[b.series] }}
                                    />
                                    <span className="min-w-0 flex-1 truncate font-medium">{seriesName(b.series)}</span>
                                    <span className="tabular-nums">{range}</span>
                                    <span className="text-muted-foreground tabular-nums">
                                      {formatDuration((b.to - b.from) * 60_000, tag)}
                                    </span>
                                  </div>
                                  {perProject.length > 1 && (
                                    <ul className="border-border space-y-1 border-t pt-2">
                                      {perProject.map((x) => (
                                        <li key={x.p.id} className="flex items-center gap-2">
                                          <span
                                            className="size-2 shrink-0 rounded-full"
                                            style={{ backgroundColor: fills[x.si] }}
                                          />
                                          <span className="min-w-0 flex-1 truncate">{seriesName(x.si)}</span>
                                          <span className="text-muted-foreground tabular-nums">
                                            {formatDuration(x.ms, tag)}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </PopoverContent>
                              </Popover>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex">
                {weeks.map((w) => (
                  <div key={w.start} style={group(w.count)} className="flex border-l border-transparent">
                    {days.slice(w.start, w.start + w.count).map((d) => {
                      const weekend = (new Date(`${d.key}T12:00:00Z`).getUTCDay() + 6) % 7 >= 5;
                      return (
                        <div
                          key={d.key}
                          className={cn(
                            "min-w-0 flex-1 pt-1.5 text-center text-[11px] tabular-nums",
                            labelCls,
                            d.today ? "text-foreground font-medium" : "text-muted-foreground",
                            weekend && !d.today && "opacity-60",
                          )}
                        >
                          {d.label}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </WidgetCard>
  );
}

export function ByClientView({ ctx, stats }: { ctx: ViewContext; stats: PeriodStats }) {
  const t = useTranslations("dashboard");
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

export function ByProjectView({ ctx, stats }: { ctx: ViewContext; stats: PeriodStats }) {
  const t = useTranslations("dashboard");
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

export function TopProjectsView({ ctx, stats }: { ctx: ViewContext; stats: PeriodStats }) {
  const t = useTranslations("dashboard");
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
                <Link to="/projects/$key" params={{ key: p.key }} className="min-w-0 flex-1 truncate hover:underline">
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

export function RecentView({
  projects,
  running,
  canTrack,
}: {
  projects: RecentProject[];
  running: RunningTimer | undefined;
  canTrack: boolean;
}) {
  const t = useTranslations("dashboard");
  return (
    <WidgetCard title={t("widgets.recent.title")} icon={<ClockCounterClockwiseIcon />}>
      {projects.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("w.noRecent")}</p>
      ) : (
        <ul className="space-y-2">
          {projects.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <Link
                to="/projects/$key"
                params={{ key: p.key }}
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

export function PinnedView({
  projects,
  running,
  canTrack,
}: {
  projects: RecentProject[];
  running: RunningTimer | undefined;
  canTrack: boolean;
}) {
  const t = useTranslations("dashboard");
  return (
    <WidgetCard title={t("widgets.pinned.title")} icon={<PushPinIcon />}>
      {projects.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("w.noPinned")}</p>
      ) : (
        <ul className="space-y-2">
          {projects.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <Link
                to="/projects/$key"
                params={{ key: p.key }}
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

export function HeatmapView({ ctx, daily }: { ctx: ViewContext; daily: DailyTotal[] }) {
  const t = useTranslations("dashboard");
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

export function WeekdaysView({ ctx, daily }: { ctx: ViewContext; daily: DailyTotal[] }) {
  const t = useTranslations("dashboard");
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

export function BudgetsView({ ctx, rows }: { ctx: ViewContext; rows: BudgetView[] }) {
  const t = useTranslations("dashboard");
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
                <Link to="/projects/$key" params={{ key: p.key }} className="min-w-0 flex-1 truncate hover:underline">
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

export function TodayView({ ctx, entries }: { ctx: ViewContext; entries: ViewEntry[] }) {
  const t = useTranslations("dashboard");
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

export function LatestView({ ctx, entries }: { ctx: ViewContext; entries: ViewEntry[] }) {
  const t = useTranslations("dashboard");
  const tag = intlTag(ctx.locale);
  return (
    <WidgetCard
      title={t("widgets.latest.title")}
      icon={<ListChecksIcon />}
      action={
        <Link to="/entries" className="text-muted-foreground text-xs hover:underline">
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

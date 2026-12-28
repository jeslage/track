import { useQuery } from "@tanstack/react-query";
import { formatDate } from "@track/shared/buckets";
import { type Layout, WIDGET_IDS, type WidgetId } from "@track/shared/dashboard-layout";
import {
  SAMPLE_BUDGETS,
  SAMPLE_RECENT,
  type SampleNames,
  sampleDaily,
  sampleLatest,
  sampleSchedule,
  sampleStats,
  sampleToday,
} from "@track/shared/widget-samples";
import { type ReactNode, useMemo } from "react";
import { useTranslations } from "use-intl";
import {
  BudgetsView,
  ByClientView,
  ByProjectView,
  HeatmapView,
  LatestView,
  PerDayView,
  PinnedView,
  RecentView,
  ScheduleView,
  StatsView,
  TimerPreview,
  TodayView,
  TopProjectsView,
  type ViewContext,
  WeekdaysView,
} from "@/components/dashboard/widget-views";
import { TimerCard } from "@/components/timer-card";
import { api } from "@/lib/api";

export type WidgetNodes = Partial<Record<WidgetId, ReactNode>>;

const STATS: WidgetId[] = ["stats", "perDay", "byClient", "byProject", "topProjects"];
const RANGE = (ctx: ViewContext) => ({ range: ctx.range, date: formatDate(ctx.period.zone, ctx.period.from) });

/**
 * The widgets that are placed, drawn with the person's own data. Only a placed widget asks for its data (a query that
 * is not enabled costs nothing), and a widget placed several times is built once.
 */
export function useWidgets(ids: readonly WidgetId[], ctx: ViewContext, pinned: readonly string[]): WidgetNodes {
  const on = (...want: WidgetId[]) => want.some((w) => ids.includes(w));
  const period = RANGE(ctx);
  const stats = useQuery({
    queryKey: ["stats.period", period],
    queryFn: () => api.stats.period(period),
    enabled: ids.some((i) => STATS.includes(i)),
  });
  const schedule = useQuery({
    queryKey: ["schedule.get", period],
    queryFn: () => api.schedule.get(period),
    enabled: on("schedule"),
  });
  const heat = useQuery({
    queryKey: ["stats.daily", 53],
    queryFn: () => api.stats.daily({ weeks: 53 }),
    enabled: on("heatmap"),
  });
  const weeks = useQuery({
    queryKey: ["stats.daily", 12],
    queryFn: () => api.stats.daily({ weeks: 12 }),
    enabled: on("weekdays"),
  });
  const recent = useQuery({
    queryKey: ["projects.recent", 5],
    queryFn: () => api.projects.recent({ limit: 5 }),
    enabled: on("recent"),
  });
  const pins = useQuery({
    queryKey: ["projects.pinned", pinned],
    queryFn: () => api.projects.pinned({ ids: [...pinned] }),
    enabled: on("pinned"),
  });
  const running = useQuery({
    queryKey: ["timers.running"],
    queryFn: () => api.timers.running(),
    enabled: on("recent", "pinned"),
  });
  const caps = useQuery({
    queryKey: ["capabilities.get"],
    queryFn: () => api.capabilities.get(),
    enabled: on("recent", "pinned"),
  });
  const budgets = useQuery({
    queryKey: ["projects.budgets"],
    queryFn: () => api.projects.budgets(),
    enabled: on("budgets"),
  });
  const today = useQuery({ queryKey: ["entries.today"], queryFn: () => api.entries.today(), enabled: on("today") });
  const latest = useQuery({
    queryKey: ["entries.latest"],
    queryFn: () => api.entries.latest(),
    enabled: on("latest"),
  });

  const out: WidgetNodes = {};
  const canTrack = caps.data?.canTrack ?? false;
  const first = running.data?.[0];
  if (ids.includes("timer")) out.timer = <TimerCard />;
  if (stats.data) {
    if (ids.includes("stats")) out.stats = <StatsView ctx={ctx} stats={stats.data} />;
    if (ids.includes("perDay")) out.perDay = <PerDayView ctx={ctx} stats={stats.data} />;
    if (ids.includes("byClient")) out.byClient = <ByClientView ctx={ctx} stats={stats.data} />;
    if (ids.includes("byProject")) out.byProject = <ByProjectView ctx={ctx} stats={stats.data} />;
    if (ids.includes("topProjects")) out.topProjects = <TopProjectsView ctx={ctx} stats={stats.data} />;
  }
  if (schedule.data) out.schedule = <ScheduleView ctx={ctx} schedule={schedule.data} />;
  if (recent.data && running.data && caps.data)
    out.recent = <RecentView projects={recent.data} running={first} canTrack={canTrack} />;
  if (pins.data && running.data && caps.data)
    out.pinned = <PinnedView projects={pins.data} running={first} canTrack={canTrack} />;
  if (heat.data) out.heatmap = <HeatmapView ctx={ctx} daily={heat.data} />;
  if (weeks.data) out.weekdays = <WeekdaysView ctx={ctx} daily={weeks.data} />;
  if (budgets.data) out.budgets = <BudgetsView ctx={ctx} rows={budgets.data} />;
  if (today.data) out.today = <TodayView ctx={ctx} entries={today.data} />;
  if (latest.data) out.latest = <LatestView ctx={ctx} entries={latest.data} />;
  return out;
}

/** Every widget as it would look with made-up data, for the "Add widget" drawer. */
export function usePreviews(ctx: ViewContext): WidgetNodes {
  const t = useTranslations("dashboard.w.sample");
  return useMemo(() => {
    const now = new Date();
    const names: SampleNames = {
      design: t("design"),
      standup: t("standup"),
      build: t("build"),
      review: t("review"),
      docs: t("docs"),
    };
    const stats = sampleStats(ctx.period.days);
    return {
      timer: <TimerPreview />,
      stats: <StatsView ctx={ctx} stats={stats} />,
      perDay: <PerDayView ctx={ctx} stats={stats} />,
      schedule: <ScheduleView ctx={ctx} schedule={sampleSchedule(ctx.period.days)} />,
      byClient: <ByClientView ctx={ctx} stats={stats} />,
      byProject: <ByProjectView ctx={ctx} stats={stats} />,
      topProjects: <TopProjectsView ctx={ctx} stats={stats} />,
      recent: <RecentView projects={SAMPLE_RECENT} running={undefined} canTrack={false} />,
      pinned: <PinnedView projects={SAMPLE_RECENT} running={undefined} canTrack={false} />,
      heatmap: <HeatmapView ctx={ctx} daily={sampleDaily(ctx.zone, 53, now)} />,
      weekdays: <WeekdaysView ctx={ctx} daily={sampleDaily(ctx.zone, 12, now)} />,
      budgets: <BudgetsView ctx={ctx} rows={SAMPLE_BUDGETS} />,
      today: <TodayView ctx={ctx} entries={sampleToday(ctx.zone, now, names)} />,
      latest: <LatestView ctx={ctx} entries={sampleLatest(ctx.zone, now, names)} />,
    } satisfies Record<WidgetId, ReactNode>;
  }, [ctx, t]);
}

/** The titles and descriptions the widget picker lists. */
export function useWidgetInfos() {
  const t = useTranslations("dashboard");
  return WIDGET_IDS.map((id) => ({ id, title: t(`widgets.${id}.title`), description: t(`widgets.${id}.description`) }));
}

export type { Layout };

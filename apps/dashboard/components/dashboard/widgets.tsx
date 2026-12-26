import type { Actor } from "@track/core";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import {
  budgetsView,
  byClientView,
  byProjectView,
  heatmapView,
  latestView,
  perDayView,
  pinnedView,
  recentView,
  scheduleView,
  statsView,
  timerPreview,
  todayView,
  topProjectsView,
  type ViewContext,
  weekdaysView,
} from "@/components/dashboard/widget-views";
import { TimerCard } from "@/components/timer-card";
import { WIDGET_IDS, type WidgetId } from "@/lib/dashboard-layout";
import {
  getBudgetProjects,
  getCapabilities,
  getDailyTotals,
  getLatestEntries,
  getPeriodStats,
  getPinnedProjects,
  getRecentProjects,
  getRunningTimers,
  getSchedule,
  getTodayEntries,
} from "@/lib/data";
import {
  SAMPLE_BUDGETS,
  SAMPLE_RECENT,
  type SampleNames,
  sampleDaily,
  sampleLatest,
  sampleSchedule,
  sampleStats,
  sampleToday,
} from "@/lib/widget-samples";

export type WidgetContext = ViewContext & { actor: Actor; pinned: readonly string[] };

type Nodes = Partial<Record<WidgetId, ReactNode>>;

/** What the widget picker shows for a widget. */
export type WidgetInfo = { id: WidgetId; title: string; description: string };

const STATS: WidgetId[] = ["stats", "perDay", "byClient", "byProject", "topProjects"];

export async function widgetInfos(ids: readonly WidgetId[]): Promise<WidgetInfo[]> {
  const t = await getTranslations("dashboard");
  return ids.map((id) => ({ id, title: t(`widgets.${id}.title`), description: t(`widgets.${id}.description`) }));
}

/**
 * Renders the widgets that are placed (and only those, so a widget nobody placed costs no query) into nodes the page
 * hands to the layout. Server side: formatting and data stay out of the client bundle.
 */
export async function renderWidgets(ids: readonly WidgetId[], ctx: WidgetContext): Promise<Nodes> {
  const stats = ids.some((id) => STATS.includes(id)) ? getPeriodStats(ctx.period, ctx.actor) : undefined;
  const out: Nodes = {};
  // A widget placed several times is rendered once; the page shows the same node in each slot.
  for (const id of new Set(ids)) {
    switch (id) {
      case "timer":
        out.timer = <TimerCard actor={ctx.actor} />;
        break;
      case "stats":
        if (stats) out.stats = await statsView(ctx, stats);
        break;
      case "perDay":
        if (stats) out.perDay = await perDayView(ctx, stats);
        break;
      case "schedule":
        out.schedule = await scheduleView(ctx, getSchedule(ctx.period, ctx.actor));
        break;
      case "byClient":
        if (stats) out.byClient = await byClientView(ctx, stats);
        break;
      case "byProject":
        if (stats) out.byProject = await byProjectView(ctx, stats);
        break;
      case "topProjects":
        if (stats) out.topProjects = await topProjectsView(ctx, stats);
        break;
      case "recent":
        out.recent = await recentView(
          getRecentProjects(ctx.actor, 5),
          getRunningTimers(ctx.actor)[0],
          getCapabilities(ctx.actor).canTrack,
        );
        break;
      case "pinned":
        out.pinned = await pinnedView(
          getPinnedProjects(ctx.actor, ctx.pinned),
          getRunningTimers(ctx.actor)[0],
          getCapabilities(ctx.actor).canTrack,
        );
        break;
      case "heatmap":
        out.heatmap = await heatmapView(ctx, getDailyTotals(ctx.actor, ctx.zone, 53));
        break;
      case "weekdays":
        out.weekdays = await weekdaysView(ctx, getDailyTotals(ctx.actor, ctx.zone, 12));
        break;
      case "budgets":
        out.budgets = await budgetsView(ctx, getBudgetProjects(ctx.actor));
        break;
      case "today":
        out.today = await todayView(ctx, getTodayEntries(ctx.actor, ctx.zone));
        break;
      case "latest":
        out.latest = await latestView(ctx, getLatestEntries(ctx.actor));
        break;
    }
  }
  return out;
}

/**
 * Every widget, as it would look with made-up data (for the "Add widget" drawer). Nobody's own time is read, so it is
 * the same for everyone and cheap to build.
 */
export async function renderPreviews(ctx: ViewContext, now = new Date()): Promise<Nodes> {
  const t = await getTranslations("dashboard.w.sample");
  const names: SampleNames = {
    design: t("design"),
    standup: t("standup"),
    build: t("build"),
    review: t("review"),
    docs: t("docs"),
  };
  const stats = sampleStats(ctx.period.days);
  const out: Nodes = {};
  for (const id of WIDGET_IDS) {
    switch (id) {
      case "timer":
        out.timer = await timerPreview();
        break;
      case "stats":
        out.stats = await statsView(ctx, stats);
        break;
      case "perDay":
        out.perDay = await perDayView(ctx, stats);
        break;
      case "schedule":
        out.schedule = await scheduleView(ctx, sampleSchedule(ctx.period.days));
        break;
      case "byClient":
        out.byClient = await byClientView(ctx, stats);
        break;
      case "byProject":
        out.byProject = await byProjectView(ctx, stats);
        break;
      case "topProjects":
        out.topProjects = await topProjectsView(ctx, stats);
        break;
      case "recent":
        out.recent = await recentView(SAMPLE_RECENT, undefined, false);
        break;
      case "pinned":
        out.pinned = await pinnedView(SAMPLE_RECENT, undefined, false);
        break;
      case "heatmap":
        out.heatmap = await heatmapView(ctx, sampleDaily(ctx.zone, 53, now));
        break;
      case "weekdays":
        out.weekdays = await weekdaysView(ctx, sampleDaily(ctx.zone, 12, now));
        break;
      case "budgets":
        out.budgets = await budgetsView(ctx, SAMPLE_BUDGETS);
        break;
      case "today":
        out.today = await todayView(ctx, sampleToday(ctx.zone, now, names));
        break;
      case "latest":
        out.latest = await latestView(ctx, sampleLatest(ctx.zone, now, names));
        break;
    }
  }
  return out;
}

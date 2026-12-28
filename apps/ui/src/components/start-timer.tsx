import { ArrowsLeftRightIcon, ClockCounterClockwiseIcon, PlayIcon, PushPinIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { StopTimerButton } from "@/components/stop-timer-button";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription } from "@/components/ui/card";
import { api } from "@/lib/api";

/**
 * Sidebar card with the last few projects for one-click timers, plus a large "Start timer" button, or "Stop" while one runs.
 * The running project shows Stop; the others start (or switch to) their timer.
 */
/** Recent projects shown (pinned ones are listed separately, so they are not counted or repeated). */
const RECENT = 3;
/** Pinned projects shown; the rest are on the dashboard widget. */
const PINNED = 3;

type Row = { key: string; name: string; color: string | null };

export function StartTimer() {
  const t = useTranslations("timer");
  const prefs = useQuery({ queryKey: ["preferences.get"], queryFn: () => api.preferences.get() });
  const runningQuery = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  const trackable = useQuery({ queryKey: ["projects.trackable"], queryFn: () => api.projects.trackable() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });
  const pinnedIds = prefs.data?.pinned ?? [];
  const pinnedQuery = useQuery({
    queryKey: ["projects.pinned", pinnedIds],
    queryFn: () => api.projects.pinned({ ids: pinnedIds }),
    enabled: !!prefs.data,
  });
  const recentQuery = useQuery({
    queryKey: ["projects.recent", RECENT + pinnedIds.length],
    queryFn: () => api.projects.recent({ limit: RECENT + pinnedIds.length }),
    enabled: !!prefs.data,
  });
  if (!runningQuery.data || !caps.data) return null;
  if (!caps.data.canTrack && !runningQuery.data[0]) return null;
  const running = runningQuery.data[0];
  const allPinned = pinnedQuery.data ?? [];
  const pinned = allPinned.slice(0, PINNED);
  const recent = (recentQuery.data ?? []).filter((r) => !allPinned.some((p) => p.key === r.key)).slice(0, RECENT);

  const list = (title: string, icon: ReactNode, rows: Row[]) =>
    rows.length > 0 && (
      <div className="space-y-2">
        <CardDescription className="flex items-center gap-1.5 text-xs [&>svg]:size-3.5 [&>svg]:shrink-0">
          {icon}
          {title}
        </CardDescription>
        <ul className="space-y-2">
          {rows.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <Link
                to="/projects/$key"
                params={{ key: p.key }}
                title={p.name}
                className="group/recent flex min-w-0 flex-1 items-center gap-2"
              >
                <ProjectKey value={p.key} color={p.color} className="w-14 shrink-0 whitespace-nowrap text-center" />
                <span className="min-w-0 flex-1 truncate text-xs underline-offset-2 group-hover/recent:underline">
                  {p.name}
                </span>
              </Link>
              <ProjectTimerButton
                size="icon-xs"
                variant={running?.key === p.key ? "destructive" : "default"}
                project={p}
                running={running}
              />
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <Card size="sm" className="gap-2">
      <CardContent className="space-y-3">
        {list(t("pinned"), <PushPinIcon />, pinned)}
        {list(t("recent"), <ClockCounterClockwiseIcon />, recent)}
        {running ? (
          <div className="flex gap-2">
            <TimerDialog
              mode="switch"
              projects={trackable.data ?? []}
              forgotten={running.forgotten ? { label: `${running.key} ${running.project}` } : undefined}
              trigger={
                <Button variant="secondary" size="icon" title={t("switch")}>
                  <ArrowsLeftRightIcon />
                  <span className="sr-only">{t("switch")}</span>
                </Button>
              }
            />
            <StopTimerButton
              id={running.id}
              forgotten={running.forgotten}
              label={`${running.key} ${running.project}`}
              size="default"
              className="min-w-0 flex-1"
            />
          </div>
        ) : (
          <TimerDialog
            mode="start"
            projects={trackable.data ?? []}
            trigger={
              <Button className="w-full">
                <PlayIcon data-icon="inline-start" /> {t("start")}
              </Button>
            }
          />
        )}
      </CardContent>
    </Card>
  );
}

import { ArrowsLeftRightIcon, ClockCounterClockwiseIcon, PlayIcon, PushPinIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { StopTimerButton } from "@/components/stop-timer-button";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription } from "@/components/ui/card";
import { getPinnedProjects, getRecentProjects, getRunningTimers, getTrackableProjects } from "@/lib/data";
import { currentSession } from "@/lib/session";

/**
 * Sidebar card with the last few projects for one-click timers, plus a large "Start timer" button, or "Stop" while one runs.
 * The running project shows Stop; the others start (or switch to) their timer.
 */
/** Recent projects shown (pinned ones are listed separately, so they are not counted or repeated). */
const RECENT = 3;
/** Pinned projects shown; the rest are on the dashboard widget. */
const PINNED = 3;

type Row = { key: string; name: string; color: string | null };

export async function StartTimer() {
  const t = await getTranslations("timer");
  const session = await currentSession();
  if (!session) return null;
  const { actor } = session;
  const running = getRunningTimers(actor)[0];
  const allPinned = getPinnedProjects(actor, session.pinned);
  const pinned = allPinned.slice(0, PINNED);
  const recent = getRecentProjects(actor, RECENT + allPinned.length)
    .filter((r) => !allPinned.some((p) => p.key === r.key))
    .slice(0, RECENT);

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
                href={`/projects/${p.key}`}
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
          <div className="flex flex-wrap gap-2">
            <TimerDialog
              mode="switch"
              projects={getTrackableProjects(actor)}
              forgotten={running.forgotten ? { label: `${running.key} ${running.project}` } : undefined}
              trigger={
                <Button variant="secondary" className="flex-1 basis-auto">
                  <ArrowsLeftRightIcon data-icon="inline-start" />
                  {t("switch")}
                </Button>
              }
            />
            <StopTimerButton
              id={running.id}
              forgotten={running.forgotten}
              label={`${running.key} ${running.project}`}
              size="default"
              className="flex-1 basis-auto"
            />
          </div>
        ) : (
          <TimerDialog
            mode="start"
            projects={getTrackableProjects(actor)}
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

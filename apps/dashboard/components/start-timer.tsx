import { ArrowsLeftRightIcon, PlayIcon } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { StopTimerButton } from "@/components/stop-timer-button";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { getRecentProjects, getRunningTimers, getTrackableProjects } from "@/lib/data";
import { currentSession } from "@/lib/session";

/**
 * Sidebar card with the last few projects for one-click timers, plus a large "Start timer" button, or "Stop" while one runs.
 * The running project shows Stop; the others start (or switch to) their timer.
 */
export async function StartTimer() {
  const t = await getTranslations("timer");
  const session = await currentSession();
  if (!session) return null;
  const { actor } = session;
  const running = getRunningTimers(actor)[0];
  const recent = getRecentProjects(actor, 3);

  return (
    <Card size="sm" className="gap-2">
      {recent.length > 0 && (
        <CardHeader>
          <CardDescription className="text-xs">{t("recent")}</CardDescription>
        </CardHeader>
      )}
      <CardContent className="space-y-3">
        {recent.length > 0 && (
          <ul className="space-y-2">
            {recent.map((p) => (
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
        )}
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

import { PlayIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { ProjectKey } from "@/components/project-key";
import { ProjectTimerButton } from "@/components/project-timer-button";
import { RunningTimerRow } from "@/components/running-timer-row";
import { ResumeLastButton } from "@/components/timer-card-buttons";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";

/** Two columns with a divider between them when the card is wide (stacked, with a line, when it is narrow). */
function Split({ children, aside }: { children: ReactNode; aside: ReactNode }) {
  return (
    <Card className="gap-0 py-0">
      <div className="@container">
        <div className={aside ? "relative grid @2xl:grid-cols-2" : undefined}>
          <div className="flex flex-col gap-4 py-6">{children}</div>
          {aside && (
            <>
              {/* a soft, inset divider: horizontal when stacked, vertical (not full height) side by side */}
              <div className="border-border/40 mx-6 border-t @2xl:hidden" aria-hidden />
              <div aria-hidden className="bg-border/40 absolute inset-y-8 left-1/2 hidden w-px @2xl:block" />
              {aside}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

/**
 * The dashboard's control surface for the timer. Left, running: the project, a live clock, the note (edit in place),
 * what today and the budget look like, and Stop / Switch / Stop at… / Started earlier / Discard; idle: Resume last
 * and Start. Right, like the sidebar: the last used projects, one click to start (or stop the running one).
 * Renders nothing for someone who can't track time.
 */
export function TimerCard() {
  const t = useTranslations("timer");
  const running = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  const caps = useQuery({ queryKey: ["capabilities.get"], queryFn: () => api.capabilities.get() });
  const recentQuery = useQuery({ queryKey: ["projects.recent", 5], queryFn: () => api.projects.recent({ limit: 5 }) });
  const trackable = useQuery({ queryKey: ["projects.trackable"], queryFn: () => api.projects.trackable() });
  const lastQuery = useQuery({ queryKey: ["timers.last"], queryFn: () => api.timers.last() });
  if (!running.data || !caps.data) return null;
  const [timer] = running.data;
  if (!timer && !caps.data.canTrack) return null;

  const recent = timer ? [] : (recentQuery.data ?? []);
  const aside = recent.length > 0 && (
    <div className="flex flex-col gap-3 py-6">
      <CardHeader>
        <CardDescription>{t("recent")}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="space-y-2">
          {recent.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <Link
                to="/projects/$key"
                params={{ key: p.key }}
                title={p.name}
                className="group/recent flex min-w-0 flex-1 items-center gap-2"
              >
                <ProjectKey value={p.key} color={p.color} className="w-14 shrink-0 whitespace-nowrap text-center" />
                <span className="min-w-0 flex-1 truncate text-sm underline-offset-2 group-hover/recent:underline">
                  {p.name}
                </span>
              </Link>
              <ProjectTimerButton size="icon-xs" project={p} />
            </li>
          ))}
        </ul>
      </CardContent>
    </div>
  );

  if (timer) {
    return (
      <Card>
        <CardContent>
          <RunningTimerRow timer={timer} />
        </CardContent>
      </Card>
    );
  }

  const last = lastQuery.data ?? null;
  return (
    <Split aside={aside}>
      <CardHeader>
        <CardTitle>{t("card.idleTitle")}</CardTitle>
        <CardDescription>{t("card.idleHint")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2">
        {last && (
          <ResumeLastButton
            label={last.description ? `${last.key} · ${last.description}` : `${last.key} ${last.name}`}
          />
        )}
        <TimerDialog
          mode="start"
          projects={trackable.data ?? []}
          trigger={
            <Button variant={last ? "secondary" : "default"}>
              <PlayIcon data-icon="inline-start" />
              {t("start")}
            </Button>
          }
        />
      </CardContent>
    </Split>
  );
}

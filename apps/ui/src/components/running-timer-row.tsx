import { ArrowsLeftRightIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import type { RunningTimer } from "@track/api/queries";
import { useTranslations } from "use-intl";
import { BudgetUsage } from "@/components/budget-usage";
import { Elapsed } from "@/components/elapsed";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { StopTimerButton } from "@/components/stop-timer-button";
import { TimerCardMenu } from "@/components/timer-card-buttons";
import { TimerCardDescription } from "@/components/timer-card-description";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

/**
 * The running timer as one row: what runs (and its note) | `⋯`, Switch, Stop | the clock. It wraps on narrow screens.
 * Shared by the dashboard's timer card and the sticky bar on the other pages.
 */
export function RunningTimerRow({ timer }: { timer: RunningTimer }) {
  const t = useTranslations("timer");
  const usage = useQuery({ queryKey: ["timers.usage"], queryFn: () => api.timers.usage() }).data ?? null;
  const projects = useQuery({ queryKey: ["projects.trackable"], queryFn: () => api.projects.trackable() });
  const label = `${timer.key} ${timer.project}`;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-4">
      <div className="min-w-64 flex-1 space-y-1">
        <div className="flex min-w-0 items-center gap-3 font-medium">
          <PingDot className="shrink-0" />
          <span title={timer.client ?? undefined}>
            <ProjectKey value={timer.key} color={timer.clientColor} />
          </span>
          <span className="truncate">{timer.project}</span>
        </div>
        <TimerCardDescription id={timer.id} description={timer.description ?? ""} />
      </div>
      <div className="flex items-center gap-2">
        <TimerCardMenu id={timer.id} label={label} startedAt={timer.startedAt} />
        <TimerDialog
          mode="switch"
          projects={projects.data ?? []}
          forgotten={timer.forgotten ? { label } : undefined}
          trigger={
            <Button variant="secondary" size="icon-lg">
              <ArrowsLeftRightIcon />
              <span className="sr-only">{t("switch")}</span>
            </Button>
          }
        />
        <StopTimerButton id={timer.id} forgotten={timer.forgotten} label={label} size="icon-lg" />
      </div>
      <div className="flex flex-col items-end leading-tight">
        <span className="text-3xl font-semibold">
          <Elapsed startedAt={timer.startedAt} />
        </span>
        <span className="text-muted-foreground flex flex-wrap items-center justify-end gap-x-3 text-sm">
          {timer.forgotten && <span className="text-destructive">{t("forgotten")}</span>}
          {usage !== null && usage >= 0.8 && <BudgetUsage share={usage} />}
        </span>
      </div>
    </div>
  );
}

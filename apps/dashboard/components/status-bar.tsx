import { ArrowsLeftRight } from "@phosphor-icons/react/dist/ssr";

import { ClientBadge } from "@/components/client-badge";
import { Elapsed } from "@/components/elapsed";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { StopTimerButton } from "@/components/stop-timer-button";
import { TimerDialog } from "@/components/timer-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getRunningTimers, getTrackableProjects } from "@/lib/data";

/** Bottom bar on every page while a timer is running; renders nothing when idle. */
export function StatusBar() {
  const [timer, ...others] = getRunningTimers();

  if (!timer) return null;

  return (
    <footer className="bg-background/95 sticky bottom-0 z-10 flex w-full h-16 items-center gap-3 border-t px-4 text-sm backdrop-blur">
      <div className="flex items-center gap-2 shrink-0">
        <PingDot />

        <span className="font-semibold text-xl">
          <Elapsed startedAt={timer.startedAt} />
        </span>
      </div>

      <div className="grow flex items-center gap-2">
        <ProjectKey value={timer.key} color={timer.clientColor} />
        <span className="truncate font-medium">{timer.project}</span>
        {timer.client && (
          <span className="hidden text-xs sm:inline">
            <ClientBadge
              name={timer.client}
              color={timer.clientColor}
              href={timer.clientSlug && `/clients/${timer.clientSlug}`}
            />
          </span>
        )}
        {timer.description && (
          <span className="text-muted-foreground hidden truncate sm:inline">{timer.description}</span>
        )}
        {timer.forgotten && <Badge variant="destructive">forgotten?</Badge>}

        {others.length > 0 && <Badge variant="secondary">+{others.length}</Badge>}
      </div>

      <div className="justify-self-end shrink-0 space-x-2">
        <TimerDialog
          mode="switch"
          projects={getTrackableProjects()}
          forgotten={timer.forgotten ? { label: `${timer.key} ${timer.project}` } : undefined}
          trigger={
            <Button variant="secondary" size="lg">
              <ArrowsLeftRight data-icon="inline-start" /> Switch
            </Button>
          }
        />

        <StopTimerButton size="lg" id={timer.id} forgotten={timer.forgotten} label={`${timer.key} ${timer.project}`} />
      </div>
    </footer>
  );
}

import { ArrowsLeftRightIcon } from "@phosphor-icons/react/dist/ssr";

import { getTranslations } from "next-intl/server";
import { Elapsed } from "@/components/elapsed";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { StopTimerButton } from "@/components/stop-timer-button";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { getRunningTimers, getTrackableProjects } from "@/lib/data";
import { currentSession } from "@/lib/session";

/** Bottom bar on every page while a timer is running; renders nothing when idle. */
export async function StatusBar() {
  const t = await getTranslations("timer");
  const session = await currentSession();
  if (!session) return null;
  const { actor } = session;
  const [timer, ...others] = getRunningTimers(actor);

  if (!timer) return null;

  return (
    <footer className="bg-background/95 sticky bottom-4 mx-6 z-10 flex h-16 items-center gap-4 border rounded-md px-4 text-sm backdrop-blur shadow-md">
      <div className="flex min-w-0 grow items-center gap-2">
        <ProjectKey value={timer.key} color={timer.clientColor} />
        <span className="truncate">
          <span className="font-medium">{timer.project}</span>

          {timer.description && <span className="text-muted-foreground"> · {timer.description}</span>}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <PingDot />

        <div className="flex flex-col leading-tight">
          <span className="text-xl font-semibold">
            <Elapsed startedAt={timer.startedAt} />
          </span>
          <span className="text-muted-foreground text-xs">
            {timer.forgotten && <span className="text-destructive">{t("forgotten")}</span>}

            {others.length > 0 && ` · ${t("more", { count: others.length })}`}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <TimerDialog
          mode="switch"
          projects={getTrackableProjects(actor)}
          forgotten={timer.forgotten ? { label: `${timer.key} ${timer.project}` } : undefined}
          trigger={
            <Button variant="secondary" size="icon-lg">
              <ArrowsLeftRightIcon data-icon="inline-start" />
              <span className="sr-only">{t("switch")}</span>
            </Button>
          }
        />

        <StopTimerButton
          size="icon-lg"
          id={timer.id}
          forgotten={timer.forgotten}
          label={`${timer.key} ${timer.project}`}
        />
      </div>
    </footer>
  );
}

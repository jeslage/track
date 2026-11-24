import { AutoRefresh } from "@/components/auto-refresh";
import { ClientBadge } from "@/components/client-badge";
import { Elapsed } from "@/components/elapsed";
import { PingDot } from "@/components/ping-dot";
import { ProjectKey } from "@/components/project-key";
import { Badge } from "@/components/ui/badge";
import { getRunningTimers } from "@/lib/data";

/** Bottom bar on every page: the running timer, or an idle hint. */
export function StatusBar() {
  const [timer, ...others] = getRunningTimers();
  return (
    <footer className="bg-background/95 sticky bottom-0 z-10 flex h-10 items-center gap-3 border-t px-4 text-sm backdrop-blur">
      <AutoRefresh />
      {timer ? (
        <>
          <PingDot />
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
          <span className="ml-auto font-semibold">
            <Elapsed startedAt={timer.startedAt} />
          </span>
        </>
      ) : (
        <>
          <span className="bg-muted-foreground/40 inline-block size-2.5 rounded-full" />
          <span className="text-muted-foreground">No timer running</span>
        </>
      )}
    </footer>
  );
}

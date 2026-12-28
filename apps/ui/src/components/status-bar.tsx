import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { RunningTimerRow } from "@/components/running-timer-row";
import { api } from "@/lib/api";

/** Sticky bar at the bottom of every page but the dashboard while a timer runs: the dashboard's timer row. Nothing when idle. */
export function StatusBar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const running = useQuery({ queryKey: ["timers.running"], queryFn: () => api.timers.running() });
  const timer = running.data?.[0];
  // The dashboard has its own timer card.
  if (!timer || path === "/") return null;
  return (
    <footer className="bg-background/95 sticky bottom-4 z-10 mx-6 rounded-md border px-4 py-3 shadow-md backdrop-blur">
      <RunningTimerRow timer={timer} />
    </footer>
  );
}

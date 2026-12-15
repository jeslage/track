import { RunningTimerRow } from "@/components/running-timer-row";
import { getRunningTimers } from "@/lib/data";
import { currentSession } from "@/lib/session";

/** Sticky bar at the bottom of every page but the dashboard while a timer runs: the dashboard's timer row. Nothing when idle. */
export async function StatusBar() {
  const session = await currentSession();
  if (!session) return null;
  const [timer] = getRunningTimers(session.actor);
  if (!timer) return null;

  return (
    <footer className="bg-background/95 sticky bottom-4 z-10 mx-6 rounded-md border px-4 py-3 shadow-md backdrop-blur">
      <RunningTimerRow actor={session.actor} timer={timer} />
    </footer>
  );
}

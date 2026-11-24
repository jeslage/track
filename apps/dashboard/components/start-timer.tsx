import { Play } from "@phosphor-icons/react/dist/ssr";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { getRunningTimers, getTrackableProjects } from "@/lib/data";

/** "Start timer" button for the sidebar; renders nothing while a timer runs (the status bar has Switch and Stop). */
export function StartTimer() {
  if (getRunningTimers().length > 0) return null;
  return (
    <TimerDialog
      mode="start"
      projects={getTrackableProjects()}
      trigger={
        <Button className="w-full">
          <Play data-icon="inline-start" weight="fill" /> Start timer
        </Button>
      }
    />
  );
}

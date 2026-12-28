import type { RunningTimer } from "@track/api/queries";
import { StartTimerButton } from "@/components/start-timer-button";
import { StopTimerButton } from "@/components/stop-timer-button";
import type { TimerButtonStyle } from "@/components/timer-button-style";

/**
 * One button for a project's timer: Stop while this project is the one running, otherwise Start
 * (hidden for an archived project). `size` and `variant` are any `Button` ones; icon sizes show just the icon.
 * Defaults: icon size, blue to start and red to stop.
 */
export function ProjectTimerButton({
  project,
  running,
  archived = false,
  ...style
}: TimerButtonStyle & {
  project: { key: string; name: string };
  running?: RunningTimer;
  archived?: boolean;
}) {
  const label = `${project.key} ${project.name}`;

  if (running?.key === project.key) {
    return <StopTimerButton id={running.id} forgotten={running.forgotten} label={label} {...style} />;
  }

  if (archived) return null;

  return (
    <StartTimerButton
      projectKey={project.key}
      label={label}
      running={
        running
          ? {
              forgotten: running.forgotten,
              label: `${running.key} ${running.project}`,
            }
          : null
      }
      {...style}
    />
  );
}

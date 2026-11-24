"use client";

import { Play } from "@phosphor-icons/react";
import { useTransition } from "react";
import { toast } from "sonner";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { startTimer } from "@/lib/actions/timer";

/**
 * Play button for a project: an icon in a table row, or with `large` a labelled button for a page header.
 * Nothing running: one click starts a timer on the project.
 * Something running: opens the Switch dialog with the project fixed (it also asks when a forgotten timer ended).
 */
export function ProjectPlayButton({
  projectKey,
  label,
  running,
  large = false,
}: {
  projectKey: string;
  label: string;
  running: { forgotten: boolean; label: string } | null;
  large?: boolean;
}) {
  const [pending, startTransition] = useTransition();

  const button = (
    <Button
      variant="default"
      size={large ? "lg" : "icon-sm"}
      aria-label={`Start timer on ${label}`}
      title={`Start timer on ${label}`}
      disabled={pending}
      onClick={
        running
          ? undefined
          : () =>
              startTransition(async () => {
                const result = await startTimer({
                  project: projectKey,
                  description: "",
                });
                if (result.ok) toast.success(result.data.message);
                else toast.error(result.error);
              })
      }
    >
      <Play data-icon={large ? "inline-start" : undefined} />
      {large && "Start timer"}
    </Button>
  );

  if (!running) return button;

  return (
    <TimerDialog
      mode="switch"
      fixed={{ key: projectKey, label }}
      forgotten={running.forgotten ? { label: running.label } : undefined}
      trigger={button}
    />
  );
}

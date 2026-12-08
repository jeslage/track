"use client";

import { PlayIcon } from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { isIconSize, type TimerButtonStyle } from "@/components/timer-button-style";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { startTimer } from "@/lib/actions/timer";

/**
 * Starts a timer on a project. Nothing running: one click. Something running: opens the Switch dialog
 * with the project fixed (it also asks when a forgotten timer ended). Use `ProjectTimerButton`, not this directly.
 */
export function StartTimerButton({
  projectKey,
  label,
  running,
  size = "icon-sm",
  variant = "default",
}: TimerButtonStyle & {
  projectKey: string;
  label: string;
  running: { forgotten: boolean; label: string } | null;
}) {
  const t = useTranslations("timer");
  const [pending, startTransition] = useTransition();
  const icon = isIconSize(size);

  const button = (
    <Button
      variant={variant}
      size={size}
      aria-label={t("startOn", { label })}
      title={t("startOn", { label })}
      disabled={pending}
      onClick={
        running
          ? undefined
          : () =>
              startTransition(async () => {
                const result = await startTimer({ project: projectKey, description: "" });
                if (result.ok) toast.success(result.data.message);
                else toast.error(result.error);
              })
      }
    >
      <PlayIcon data-icon={icon ? undefined : "inline-start"} />
      {!icon && t("start")}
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

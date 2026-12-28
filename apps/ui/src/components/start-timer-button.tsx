import { PlayIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { isIconSize, type TimerButtonStyle } from "@/components/timer-button-style";
import { TimerDialog } from "@/components/timer-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useTimerMessages } from "@/lib/timer-messages";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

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
  const msg = useTimerMessages();
  const refresh = useRefresh();
  const failed = useErrorToast();
  const start = useMutation({
    mutationFn: () => api.timer.start({ project: projectKey, description: "" }),
    onSuccess: (r) => {
      toast.success(msg.tracking(r.project));
      refresh();
    },
    onError: failed,
  });
  const pending = start.isPending;
  const icon = isIconSize(size);

  const button = (
    <Button
      variant={variant}
      size={size}
      aria-label={t("startOn", { label })}
      title={t("startOn", { label })}
      disabled={pending}
      onClick={running ? undefined : () => start.mutate()}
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

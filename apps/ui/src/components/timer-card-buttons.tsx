import {
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  DotsThreeIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { formatDuration } from "@track/core/pure";
import { intlTag } from "@track/shared/locales";
import { useState } from "react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "use-intl";
import { StopTimerDialog } from "@/components/stop-timer-button";
import { TimerStartDialog } from "@/components/timer-card-start";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

/**
 * The rare corrections of a running timer in one menu: stop at a chosen time, move the start, discard (with Undo).
 * The two dialogs are controlled here, so the menu items can open them.
 */
export function TimerCardMenu({ id, label, startedAt }: { id: string; label: string; startedAt: string }) {
  const t = useTranslations("timer.card");
  const [stopAt, setStopAt] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const ta = useTranslations("actions");
  const tag = intlTag(useLocale());
  const refresh = useRefresh();
  const failed = useErrorToast();
  const discarding = useMutation({
    mutationFn: () => api.entries.delete({ id }),
    onSuccess: () => {
      toast.success(t("discarded", { label }), {
        duration: 8000,
        action: {
          label: t("undo"),
          onClick: async () => {
            try {
              const r = await api.entries.restore({ id });
              toast.success(ta("entries.restored", { duration: formatDuration(r.durationMs, tag) }));
              refresh();
            } catch (e) {
              failed(e);
            }
          },
        },
      });
      refresh();
    },
    onError: failed,
  });
  const pending = discarding.isPending;
  const discard = () => discarding.mutate();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-lg" aria-label={t("more")} disabled={pending} />}
        >
          <DotsThreeIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setStopAt(true)}>
            <ClockIcon /> {t("stopAt")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setEarlier(true)}>
            <ClockCounterClockwiseIcon /> {t("earlier")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={discard}>
            <TrashIcon /> {t("discard")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <StopTimerDialog id={id} label={label} forgotten={false} open={stopAt} onOpenChange={setStopAt} />
      <TimerStartDialog id={id} startedAt={startedAt} open={earlier} onOpenChange={setEarlier} />
    </>
  );
}

/** Starts again on the last finished entry's project and note. */
export function ResumeLastButton({ label }: { label: string }) {
  const t = useTranslations("timer.card");
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const failed = useErrorToast();
  const resume = useMutation({
    mutationFn: () => api.timer.resume({}),
    onSuccess: (r) => {
      toast.success(ta("timer.tracking", { project: r.project }));
      refresh();
    },
    onError: failed,
  });
  return (
    <Button disabled={resume.isPending} onClick={() => resume.mutate()}>
      <ArrowCounterClockwiseIcon data-icon="inline-start" />
      {t("resume", { label })}
    </Button>
  );
}

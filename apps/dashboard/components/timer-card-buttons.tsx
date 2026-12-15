"use client";

import {
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  ClockIcon,
  DotsThreeIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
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
import { deleteEntryAction, restoreEntryAction } from "@/lib/actions/entries";
import { resumeLastTimer } from "@/lib/actions/timer";

/**
 * The rare corrections of a running timer in one menu: stop at a chosen time, move the start, discard (with Undo).
 * The two dialogs are controlled here, so the menu items can open them.
 */
export function TimerCardMenu({ id, label, startedAt }: { id: string; label: string; startedAt: string }) {
  const t = useTranslations("timer.card");
  const [stopAt, setStopAt] = useState(false);
  const [earlier, setEarlier] = useState(false);
  const [pending, startTransition] = useTransition();

  function discard() {
    startTransition(async () => {
      const result = await deleteEntryAction({ id });
      if (!result.ok) return void toast.error(result.error);
      toast.success(t("discarded", { label }), {
        duration: 8000,
        action: {
          label: t("undo"),
          onClick: async () => {
            const undone = await restoreEntryAction({ id });
            if (undone.ok) toast.success(undone.data.message);
            else toast.error(undone.error);
          },
        },
      });
    });
  }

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
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await resumeLastTimer({});
          if (result.ok) toast.success(result.data.message);
          else toast.error(result.error);
        })
      }
    >
      <ArrowCounterClockwiseIcon data-icon="inline-start" />
      {t("resume", { label })}
    </Button>
  );
}

"use client";

import { toZonedInput } from "@track/core/pure";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { DateTimePicker } from "@/components/date-time-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useZone } from "@/components/zone-context";
import { shiftTimerStart } from "@/lib/actions/timer";

const QUICK_MINUTES = [5, 10, 15, 30];

/** "I actually started earlier": quick picks (so many minutes ago) or an exact time. Opened from the card's menu. */
export function TimerStartDialog({
  id,
  startedAt,
  open,
  onOpenChange,
}: {
  id: string;
  startedAt: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("timer.card");
  const zone = useZone();
  const [custom, setCustom] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (open) setCustom(toZonedInput(zone, startedAt));
  }, [open, zone, startedAt]);

  function move(start: string) {
    startTransition(async () => {
      const result = await shiftTimerStart({ id, start });
      if (result.ok) {
        toast.success(result.data.message);
        onOpenChange(false);
      } else toast.error(result.fieldErrors?.start ?? result.error);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("earlierTitle")}</DialogTitle>
          <DialogDescription>{t("earlierDescription")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {QUICK_MINUTES.map((minutes) => (
            <Button
              key={minutes}
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => move(toZonedInput(zone, Date.now() - minutes * 60_000))}
            >
              {t("minutesAgo", { minutes })}
            </Button>
          ))}
        </div>
        <DateTimePicker value={custom} onChange={setCustom} />
        <Button disabled={pending || !custom} onClick={() => move(custom)}>
          {t("apply")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

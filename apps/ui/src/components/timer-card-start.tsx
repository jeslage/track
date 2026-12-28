import { useMutation } from "@tanstack/react-query";
import { toZonedInput } from "@track/core/pure";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { DateTimePicker } from "@/components/date-time-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useZone } from "@/components/zone-context";
import { api } from "@/lib/api";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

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
  const ta = useTranslations("actions");
  const refresh = useRefresh();
  const failed = useErrorToast();
  const mutation = useMutation({
    mutationFn: (start: string) => api.timer.shiftStart({ id, start }),
    onSuccess: (r) => {
      toast.success(ta("timer.startMoved", { project: r.project }));
      refresh();
      onOpenChange(false);
    },
    onError: failed,
  });
  const pending = mutation.isPending;

  useEffect(() => {
    if (open) setCustom(toZonedInput(zone, startedAt));
  }, [open, zone, startedAt]);

  const move = (start: string) => mutation.mutate(start);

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

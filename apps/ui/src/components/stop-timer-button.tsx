import { StopIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { ApiError } from "@track/shared/api-error";
import { type ReactElement, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { DateTimePicker } from "@/components/date-time-picker";
import { isIconSize, type TimerButtonStyle } from "@/components/timer-button-style";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { api } from "@/lib/api";
import { errorText, fieldErrorText } from "@/lib/error-text";
import { useTimerMessages } from "@/lib/timer-messages";
import { useErrorToast, useRefresh } from "@/lib/use-notify";

/**
 * Asks when work on a forgotten timer actually ended, then stops it. Controlled (`open`), so a button or the
 * command menu can open it.
 */
export function StopTimerDialog({
  id,
  label,
  open,
  onOpenChange,
  trigger,
  forgotten = true,
}: {
  /** Whether the timer counts as forgotten (changes the wording of the dialog). */
  forgotten?: boolean;
  id: string;
  label: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
}) {
  const t = useTranslations("timer");
  const tc = useTranslations("common");
  const msg = useTimerMessages();
  const refresh = useRefresh();
  const te = useTranslations("errors");
  const tv = useTranslations("validation");
  const [inner, setInner] = useState(false);
  const [at, setAt] = useState("");
  const [error, setError] = useState<string>();
  const isOpen = open ?? inner;
  const setOpen = onOpenChange ?? setInner;

  const run = useMutation({
    mutationFn: () => api.timer.stop({ id, at }),
    onSuccess: (r) => {
      toast.success(msg.stopped(r));
      refresh();
      setOpen(false);
      setAt("");
      setError(undefined);
    },
    onError: (e) => {
      if (!(e instanceof ApiError)) throw e;
      setError(fieldErrorText(tv, e.fieldErrors ?? {}).at ?? errorText(te, e));
    },
  });
  const pending = run.isPending;
  const stop = () => run.mutate();

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("stopDialog.title", { label })}</DialogTitle>
          <DialogDescription>{t(forgotten ? "stopDialog.description" : "stopDialog.descriptionAt")}</DialogDescription>
        </DialogHeader>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="stop-at">{t("stopDialog.when")}</FieldLabel>
          <DateTimePicker
            id="stop-at"
            optional
            placeholder={tc("now")}
            value={at}
            invalid={!!error}
            onChange={(v) => {
              setAt(v);
              setError(undefined);
            }}
          />
          <FieldDescription>{t("stopDialog.leaveEmpty")}</FieldDescription>
          {error && <FieldError errors={[{ message: error }]} />}
        </Field>
        <DialogFooter>
          <Button disabled={pending} onClick={stop}>
            {t("stop")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Stops the running timer. A forgotten one first asks when work actually ended.
 * `size` and `variant` are any `Button` ones (icon sizes show just the icon); default: icon size, red.
 */
export function StopTimerButton({
  id,
  forgotten,
  label,
  size = "icon-sm",
  variant = "destructive",
  className,
}: TimerButtonStyle & {
  className?: string;
  id: string;
  forgotten: boolean;
  label: string;
}) {
  const t = useTranslations("timer");
  const icon = isIconSize(size);
  const msg = useTimerMessages();
  const refresh = useRefresh();
  const failed = useErrorToast();
  const stopNow = useMutation({
    mutationFn: () => api.timer.stop({ id, at: "" }),
    onSuccess: (r) => {
      toast.success(msg.stopped(r));
      refresh();
    },
    onError: failed,
  });
  const pending = stopNow.isPending;

  const button = (
    <Button
      variant={variant}
      size={size}
      className={className}
      aria-label={t("stopLabel", { label })}
      title={t("stopLabel", { label })}
      disabled={pending}
      onClick={forgotten ? undefined : () => stopNow.mutate()}
    >
      <StopIcon data-icon={icon ? undefined : "inline-start"} />
      {!icon && t("stop")}
    </Button>
  );
  if (!forgotten) return button;
  return <StopTimerDialog id={id} label={label} trigger={button} />;
}

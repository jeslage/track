"use client";

import { StopIcon } from "@phosphor-icons/react";
import { type ReactElement, useState, useTransition } from "react";
import { toast } from "sonner";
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
import { stopTimer } from "@/lib/actions/timer";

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
}: {
  id: string;
  label: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
}) {
  const [pending, startTransition] = useTransition();
  const [inner, setInner] = useState(false);
  const [at, setAt] = useState("");
  const [error, setError] = useState<string>();
  const isOpen = open ?? inner;
  const setOpen = onOpenChange ?? setInner;

  function stop() {
    startTransition(async () => {
      const result = await stopTimer({ id, at });
      if (result.ok) {
        toast.success(result.data.message);
        setOpen(false);
        setAt("");
        setError(undefined);
      } else setError(result.fieldErrors?.at ?? result.error);
    });
  }

  return (
    <Dialog open={isOpen} onOpenChange={setOpen}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop {label}</DialogTitle>
          <DialogDescription>This timer has been running a long time. Forgot to stop it?</DialogDescription>
        </DialogHeader>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="stop-at">When did you stop working?</FieldLabel>
          <DateTimePicker
            id="stop-at"
            optional
            placeholder="Now"
            value={at}
            invalid={!!error}
            onChange={(v) => {
              setAt(v);
              setError(undefined);
            }}
          />
          <FieldDescription>Leave empty for now.</FieldDescription>
          {error && <FieldError errors={[{ message: error }]} />}
        </Field>
        <DialogFooter>
          <Button disabled={pending} onClick={stop}>
            Stop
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
  const icon = isIconSize(size);
  const [pending, startTransition] = useTransition();

  const button = (
    <Button
      variant={variant}
      size={size}
      className={className}
      aria-label={`Stop ${label}`}
      title={`Stop ${label}`}
      disabled={pending}
      onClick={
        forgotten
          ? undefined
          : () =>
              startTransition(async () => {
                const result = await stopTimer({ id, at: "" });
                if (result.ok) toast.success(result.data.message);
                else toast.error(result.error);
              })
      }
    >
      <StopIcon data-icon={icon ? undefined : "inline-start"} />
      {!icon && "Stop"}
    </Button>
  );
  if (!forgotten) return button;
  return <StopTimerDialog id={id} label={label} trigger={button} />;
}

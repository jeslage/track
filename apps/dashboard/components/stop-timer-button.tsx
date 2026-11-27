"use client";

import { StopIcon } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { useNowInput } from "@/components/zone-context";
import { stopTimer } from "@/lib/actions/timer";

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
  const nowInput = useNowInput();
  const icon = isIconSize(size);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState("");
  const [error, setError] = useState<string>();

  function stop(when: string) {
    startTransition(async () => {
      const result = await stopTimer({ id, at: when });
      if (result.ok) {
        toast.success(result.data.message);
        setOpen(false);
        setAt("");
        setError(undefined);
      } else if (forgotten) setError(result.fieldErrors?.at ?? result.error);
      else toast.error(result.error);
    });
  }

  const button = (
    <Button
      variant={variant}
      size={size}
      className={className}
      aria-label={`Stop ${label}`}
      title={`Stop ${label}`}
      disabled={pending}
      onClick={forgotten ? undefined : () => stop("")}
    >
      <StopIcon data-icon={icon ? undefined : "inline-start"} />
      {!icon && "Stop"}
    </Button>
  );
  if (!forgotten) return button;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={button} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>StopIcon {label}</DialogTitle>
          <DialogDescription>This timer has been running a long time. Forgot to stop it?</DialogDescription>
        </DialogHeader>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="stop-at">When did you stop working?</FieldLabel>
          <Input
            id="stop-at"
            type="datetime-local"
            value={at}
            max={nowInput}
            aria-invalid={!!error}
            onChange={(e) => {
              setAt(e.target.value);
              setError(undefined);
            }}
          />
          <FieldDescription>Leave empty for now.</FieldDescription>
          {error && <FieldError errors={[{ message: error }]} />}
        </Field>
        <DialogFooter>
          <Button disabled={pending} onClick={() => stop(at)}>
            StopIcon
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { Stop } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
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
import { stopTimer } from "@/lib/actions/timer";

const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/**
 * Stops the running timer. A forgotten one first asks when work actually ended.
 * `look`: "bar" a small labelled button (status bar), "icon" just the icon (table row), "large" a big labelled one.
 */
export function StopTimerButton({
  id,
  forgotten,
  label,
  look = "bar",
}: {
  id: string;
  forgotten: boolean;
  label: string;
  look?: "bar" | "icon" | "large";
}) {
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
      variant={look === "bar" ? "outline" : look === "large" ? "destructive" : "ghost"}
      size={look === "bar" ? "sm" : look === "large" ? "lg" : "icon-sm"}
      aria-label={`Stop ${label}`}
      title={`Stop ${label}`}
      disabled={pending}
      onClick={forgotten ? undefined : () => stop("")}
    >
      <Stop data-icon={look === "icon" ? undefined : "inline-start"} />
      {look !== "icon" && "Stop"}
    </Button>
  );
  if (!forgotten) return button;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={button} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop {label}</DialogTitle>
          <DialogDescription>This timer has been running a long time. Forgot to stop it?</DialogDescription>
        </DialogHeader>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="stop-at">When did you stop working?</FieldLabel>
          <Input
            id="stop-at"
            type="datetime-local"
            value={at}
            max={localNow()}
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
            Stop
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

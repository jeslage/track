"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { type ReactElement, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { startTimer, switchTimer } from "@/lib/actions/timer";
import type { TrackableProject } from "@/lib/data";
import { type SwitchTimerInput, switchTimerInput } from "@/lib/schemas";

/** `YYYY-MM-DDTHH:mm` in local time, for a `datetime-local` input's `max`. */
const localNow = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

/**
 * Dialog to start a timer (`mode="start"`, nothing is running) or to replace the running one (`mode="switch"`).
 * With `forgotten`, a switch also asks when work on the running timer actually ended.
 * `fixed` pins the project (no picker), e.g. from a row in the projects table. `trigger` opens the dialog.
 */
export function TimerDialog({
  mode,
  projects = [],
  fixed,
  trigger,
  forgotten,
}: {
  mode: "start" | "switch";
  projects?: TrackableProject[];
  fixed?: { key: string; label: string };
  trigger: ReactElement;
  forgotten?: { label: string };
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const form = useForm<SwitchTimerInput>({
    resolver: zodResolver(switchTimerInput),
    defaultValues: { project: fixed?.key ?? "", description: "", at: "" },
  });

  const items = projects.map((p) => ({ value: p.key, label: `${p.key} ${p.name}${p.client ? ` · ${p.client}` : ""}` }));

  function onSubmit(values: SwitchTimerInput) {
    startTransition(async () => {
      const result = await (mode === "start"
        ? startTimer({ project: values.project, description: values.description })
        : switchTimer(values));
      if (result.ok) {
        toast.success(result.data.message);
        setOpen(false);
        form.reset();
        return;
      }
      for (const [name, message] of Object.entries(result.fieldErrors ?? {}))
        form.setError(name as keyof SwitchTimerInput, { message });
      if (!result.fieldErrors) form.setError("root", { message: result.error });
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "start" ? "Start timer" : "Switch timer"}</DialogTitle>
          <DialogDescription>
            {fixed
              ? `${mode === "start" ? "Track time on" : "Stop the running timer and start"} ${fixed.label}.`
              : mode === "start"
                ? "Track time on a project."
                : "Stop the running timer and start another."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {!fixed && (
            <Controller
              control={form.control}
              name="project"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="timer-project">Project</FieldLabel>
                  <Select items={items} value={field.value} onValueChange={(v) => field.onChange(v ?? "")}>
                    <SelectTrigger id="timer-project" className="w-full" aria-invalid={fieldState.invalid}>
                      <SelectValue placeholder="Choose a project" />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((i) => (
                        <SelectItem key={i.value} value={i.value}>
                          {i.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          )}
          <Controller
            control={form.control}
            name="description"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="timer-description">Description</FieldLabel>
                <Input id="timer-description" placeholder="Optional" aria-invalid={fieldState.invalid} {...field} />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          {mode === "switch" && forgotten && (
            <Controller
              control={form.control}
              name="at"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="timer-at">{forgotten.label} ended at</FieldLabel>
                  <Input
                    id="timer-at"
                    type="datetime-local"
                    max={localNow()}
                    aria-invalid={fieldState.invalid}
                    {...field}
                  />
                  <FieldDescription>It has been running a long time. Leave empty for now.</FieldDescription>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          )}
          {form.formState.errors.root && <FieldError errors={[form.formState.errors.root]} />}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {mode === "start" ? "Start" : "Switch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

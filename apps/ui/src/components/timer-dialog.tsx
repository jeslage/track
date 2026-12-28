import { useMutation } from "@tanstack/react-query";
import type { TrackableProject } from "@track/api/queries";
import { ApiError } from "@track/shared/api-error";
import { type SwitchTimerInput, switchTimerInput } from "@track/shared/schemas";
import { type ReactElement, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { ProjectChoiceLabel } from "@/components/choice-label";
import { DateTimePicker } from "@/components/date-time-picker";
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
import { api } from "@/lib/api";
import { errorText, fieldErrorText } from "@/lib/error-text";
import { useTimerMessages } from "@/lib/timer-messages";
import { useRefresh } from "@/lib/use-notify";
import { useZodResolver } from "@/lib/use-zod-resolver";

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
  open: controlledOpen,
  onOpenChange,
}: {
  mode: "start" | "switch";
  projects?: TrackableProject[];
  fixed?: { key: string; label: string };
  /** Left out when `open` is controlled (the command menu opens it). */
  trigger?: ReactElement;
  forgotten?: { label: string };
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("timer");
  const tc = useTranslations("common");
  const [inner, setInner] = useState(false);
  const open = controlledOpen ?? inner;
  const setOpen = onOpenChange ?? setInner;
  const msg = useTimerMessages();
  const refresh = useRefresh();
  const te = useTranslations("errors");
  const tv = useTranslations("validation");
  const form = useForm<SwitchTimerInput>({
    resolver: useZodResolver(switchTimerInput),
    defaultValues: { project: fixed?.key ?? "", description: "", at: "" },
  });

  const items = projects.map((p) => ({
    value: p.key,
    label: <ProjectChoiceLabel projectKey={p.key} name={p.name} client={p.client} color={p.color} />,
  }));

  const run = useMutation({
    mutationFn: async (values: SwitchTimerInput) =>
      mode === "start"
        ? msg.tracking((await api.timer.start({ project: values.project, description: values.description })).project)
        : msg.switched(await api.timer.switch(values)),
    onSuccess: (message) => {
      toast.success(message);
      refresh();
      setOpen(false);
      form.reset();
    },
    onError: (e) => {
      if (!(e instanceof ApiError)) throw e;
      const fields = e.fieldErrors ? fieldErrorText(tv, e.fieldErrors) : undefined;
      for (const [name, message] of Object.entries(fields ?? {}))
        form.setError(name as keyof SwitchTimerInput, { message });
      if (!fields) form.setError("root", { message: errorText(te, e) });
    },
  });
  const pending = run.isPending;
  const onSubmit = (values: SwitchTimerInput) => run.mutate(values);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "start" ? t("start") : t("switchTimer")}</DialogTitle>
          <DialogDescription>
            {fixed
              ? t(mode === "start" ? "dialog.startFixed" : "dialog.switchFixed", { label: fixed.label })
              : mode === "start"
                ? t("dialog.startDescription")
                : t("dialog.switchDescription")}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {!fixed && (
            <Controller
              control={form.control}
              name="project"
              render={({ field, fieldState }) => (
                <Field data-invalid={fieldState.invalid}>
                  <FieldLabel htmlFor="timer-project">{tc("project")}</FieldLabel>
                  <Select items={items} value={field.value} onValueChange={(v) => field.onChange(v ?? "")}>
                    <SelectTrigger id="timer-project" className="w-full" aria-invalid={fieldState.invalid}>
                      <SelectValue placeholder={t("dialog.chooseProject")} />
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
                <FieldLabel htmlFor="timer-description">{tc("description")}</FieldLabel>
                <Input
                  id="timer-description"
                  placeholder={tc("optional")}
                  aria-invalid={fieldState.invalid}
                  {...field}
                />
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
                  <FieldLabel htmlFor="timer-at">{t("dialog.endedAt", { label: forgotten.label })}</FieldLabel>
                  <DateTimePicker
                    id="timer-at"
                    optional
                    placeholder={tc("now")}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    invalid={fieldState.invalid}
                  />
                  <FieldDescription>{t("dialog.forgottenHint")}</FieldDescription>
                  {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                </Field>
              )}
            />
          )}
          {form.formState.errors.root && <FieldError errors={[form.formState.errors.root]} />}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {mode === "start" ? t("startShort") : t("switch")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

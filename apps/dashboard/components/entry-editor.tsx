"use client";

import { addDays, dayKey, formatDuration, parseZonedInput, toZonedInput, type Zone } from "@track/core/pure";
import { useLocale, useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { ProjectChoiceLabel } from "@/components/choice-label";
import { DatePicker } from "@/components/date-picker";
import { TimePicker } from "@/components/time-picker";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useZone } from "@/components/zone-context";
import { addEntryAction, editEntryAction } from "@/lib/actions/entries";
import type { TimerEntry, TrackableProject } from "@/lib/data";
import { dayGap, dayToDate, splitInput, withDay, withTime } from "@/lib/day-picker";
import { intlTag } from "@/lib/locales";
import { addEntryInput, type EntryForm, entryForm } from "@/lib/schemas";
import { useZodResolver } from "@/lib/use-zod-resolver";

type Target = { mode: "add"; project?: string } | { mode: "edit"; entry: TimerEntry };

type Editor = {
  /** Open the "add entry" dialog, optionally with a project preselected (key). */
  add: (project?: string) => void;
  edit: (entry: TimerEntry) => void;
};

const EditorContext = createContext<Editor | null>(null);

export function useEntryEditor(): Editor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("useEntryEditor needs <EntryEditorProvider>");
  return editor;
}

/** One add/edit dialog for the whole app (in the layout); rows and buttons open it through `useEntryEditor()`. */
export function EntryEditorProvider({ projects, children }: { projects: TrackableProject[]; children: ReactNode }) {
  const [target, setTarget] = useState<(Target & { n: number }) | null>(null);
  const open = useCallback((t: Target) => setTarget((prev) => ({ ...t, n: (prev?.n ?? 0) + 1 })), []);
  const editor = useMemo<Editor>(
    () => ({ add: (project) => open({ mode: "add", project }), edit: (entry) => open({ mode: "edit", entry }) }),
    [open],
  );
  return (
    <EditorContext.Provider value={editor}>
      {children}
      {target && <EntryDialog key={target.n} target={target} projects={projects} onClose={() => setTarget(null)} />}
    </EditorContext.Provider>
  );
}

function defaults(target: Target, zone: Zone): EntryForm {
  if (target.mode === "edit") {
    const e = target.entry;
    return {
      project: e.key,
      description: e.description ?? "",
      start: toZonedInput(zone, e.startedAt),
      end: e.endedAt ? toZonedInput(zone, e.endedAt) : "",
    };
  }
  const now = new Date();
  return {
    project: target.project ?? "",
    description: "",
    start: toZonedInput(zone, new Date(now.getTime() - 3_600_000)),
    end: toZonedInput(zone, now),
  };
}

function EntryDialog({
  target,
  projects,
  onClose,
}: {
  target: Target;
  projects: TrackableProject[];
  onClose: () => void;
}) {
  const t = useTranslations("entries.editor");
  const locale = useLocale();
  const zone = useZone();
  const edit = target.mode === "edit";
  const running = edit && target.entry.running;
  const [pending, startTransition] = useTransition();
  const form = useForm<EntryForm>({
    // Adding needs an end; editing a running entry has none.
    resolver: useZodResolver(edit ? entryForm : addEntryInput),
    defaultValues: defaults(target, zone),
  });

  const start = form.watch("start");
  const end = form.watch("end");
  const today = dayKey(zone, new Date());
  const multiDay = dayGap(start, end) > 0;
  const duration = useMemo(() => {
    const a = parseZonedInput(zone, start);
    const b = parseZonedInput(zone, end);
    return a && b && b >= a ? formatDuration(b.getTime() - a.getTime(), intlTag(locale)) : null;
  }, [zone, start, end, locale]);

  // A form-level error (from the server) is about the last submit: drop it as soon as the user edits.
  useEffect(() => {
    const sub = form.watch(() => form.clearErrors("root"));
    return () => sub.unsubscribe();
  }, [form]);
  // The entry's own project may be archived (not in the list), keep it selectable.
  const items = useMemo(() => {
    // The key chip, then the name: [MA-1] Website · Client
    const label = (key: string, name: string, client?: string | null, color?: string | null) => (
      <ProjectChoiceLabel projectKey={key} name={name} client={client} color={color ?? null} />
    );
    const list = projects.map((p) => ({ value: p.key, label: label(p.key, p.name, p.client, p.color) }));
    if (edit && !list.some((i) => i.value === target.entry.key))
      list.push({ value: target.entry.key, label: label(target.entry.key, target.entry.project) });
    return list;
  }, [projects, edit, target]);

  function onSubmit(values: EntryForm) {
    startTransition(async () => {
      const result = await (edit ? editEntryAction({ ...values, id: target.entry.id }) : addEntryAction(values));
      if (result.ok) {
        toast.success(result.data.message);
        onClose();
        return;
      }
      for (const [name, message] of Object.entries(result.fieldErrors ?? {}))
        if (name !== "id") form.setError(name as keyof EntryForm, { message });
      if (!result.fieldErrors) form.setError("root", { message: result.error });
    });
  }

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()} swipeDirection="right">
      <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:30rem]">
        <DrawerHeader className="border-b pb-4">
          <DrawerTitle>{edit ? t("editTitle") : t("addTitle")}</DrawerTitle>
          <DrawerDescription>{edit ? t("editDescription") : t("addDescription")}</DrawerDescription>
        </DrawerHeader>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col" noValidate>
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-4 p-4">
              <Controller
                control={form.control}
                name="project"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="entry-project">{t("project")}</FieldLabel>
                    <Select items={items} value={field.value} onValueChange={(v) => field.onChange(v ?? "")}>
                      <SelectTrigger id="entry-project" className="w-full" aria-invalid={fieldState.invalid}>
                        <SelectValue placeholder={t("chooseProject")} />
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
              <Controller
                control={form.control}
                name="description"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="entry-description">{t("description")}</FieldLabel>
                    <Input
                      id="entry-description"
                      placeholder={t("optional")}
                      aria-invalid={fieldState.invalid}
                      {...field}
                    />
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="start"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel htmlFor="entry-day">{t("day")}</FieldLabel>
                    <DatePicker
                      id="entry-day"
                      value={splitInput(field.value)?.day ?? ""}
                      onBlur={field.onBlur}
                      invalid={fieldState.invalid}
                      onChange={(day) => {
                        // Moving the day moves both times; a multi-day entry keeps its length in days.
                        const gap = dayGap(field.value, end);
                        field.onChange(withDay(field.value, day));
                        if (end) form.setValue("end", withDay(end, addDays(day, gap)), { shouldDirty: true });
                      }}
                    />
                  </Field>
                )}
              />
              <div className="grid grid-cols-2 gap-4">
                <Controller
                  control={form.control}
                  name="start"
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="entry-start">{t("start")}</FieldLabel>
                      <TimePicker
                        id="entry-start"
                        label={t("start")}
                        value={splitInput(field.value)}
                        invalid={fieldState.invalid}
                        onChange={(h, m) => field.onChange(withTime(field.value, h, m, today))}
                      />
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                {!running && (
                  <Controller
                    control={form.control}
                    name="end"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="entry-end">{t("end")}</FieldLabel>
                        <TimePicker
                          id="entry-end"
                          label={t("end")}
                          value={splitInput(field.value)}
                          invalid={fieldState.invalid}
                          onChange={(h, m) =>
                            field.onChange(withTime(field.value, h, m, splitInput(start)?.day ?? today))
                          }
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}
              </div>
              {multiDay && (
                <p className="text-muted-foreground text-sm">
                  {t("endsOn", {
                    date: dayToDate(splitInput(end)!.day).toLocaleDateString(intlTag(locale), {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                    }),
                  })}
                </p>
              )}
              {!running && (
                <p className="text-sm" aria-live="polite">
                  <span className="text-muted-foreground">{t("duration")} </span>
                  <span className="font-medium">{duration ?? "–"}</span>
                </p>
              )}
              {form.formState.errors.root && <FieldError errors={[form.formState.errors.root]} />}
            </div>
          </ScrollArea>
          <DrawerFooter className="border-t pt-4">
            <Button type="submit" disabled={pending}>
              {edit ? t("save") : t("add")}
            </Button>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { ClientChoiceLabel, ProjectChoiceLabel } from "@/components/choice-label";
import { DateRangePicker } from "@/components/date-range-picker";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FilterOptions } from "@/lib/data";
import { type HistoryFilters, type HistoryFiltersInput, historyFilters } from "@/lib/schemas";
import { useZodResolver } from "@/lib/use-zod-resolver";

const ALL = "all"; // a select item needs a non-empty value; "" in the form means "no filter"

/** Filters for the timer history. Submitting navigates to the same page with the filters in the URL. */
export function FilterForm({
  path,
  defaults,
  options,
}: {
  path: string;
  defaults: HistoryFilters;
  options: FilterOptions;
}) {
  const t = useTranslations("entries.filter");
  const router = useRouter();
  const search = useSearchParams();
  const form = useForm<HistoryFiltersInput, unknown, HistoryFilters>({
    resolver: useZodResolver(historyFilters),
    defaultValues: defaults,
  });

  // Keep the form in step with the URL (back/forward, reset links).
  useEffect(() => form.reset(defaults), [defaults, form]);

  const rangeError = form.formState.errors.from?.message ?? form.formState.errors.to?.message;
  const client = form.watch("client");
  const projects = options.projects.filter((p) => !client || p.clientSlug === client);

  function onSubmit(values: HistoryFilters) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(values)) if (v) qs.set(k, v);
    // The table's sort order survives a filter change.
    for (const k of ["sort", "dir"]) if (search.get(k)) qs.set(k, search.get(k) as string);
    const s = qs.toString();
    router.push(s ? `${path}?${s}` : path);
  }

  const select = (name: "client" | "project", label: string, choices: { value: string; label: ReactNode }[]) => {
    const items = [{ value: ALL, label: t("all") }, ...choices];
    return (
      <Controller
        control={form.control}
        name={name}
        render={({ field, fieldState }) => (
          <Field className="w-56" data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={name}>{label}</FieldLabel>
            <Select
              items={items}
              value={field.value || ALL}
              onValueChange={(v) => {
                field.onChange(!v || v === ALL ? "" : v);
                if (name === "client") form.setValue("project", "");
              }}
            >
              <SelectTrigger id={name} className="w-full" aria-invalid={fieldState.invalid}>
                <SelectValue />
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
    );
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-wrap items-start gap-4" noValidate>
      <Field className="w-auto" data-invalid={Boolean(rangeError)}>
        <FieldLabel htmlFor="date-range">{t("dateRange")}</FieldLabel>
        <DateRangePicker
          id="date-range"
          from={form.watch("from") ?? ""}
          to={form.watch("to") ?? ""}
          invalid={Boolean(rangeError)}
          onChange={(from, to) => {
            const opts = { shouldDirty: true, shouldValidate: true };
            form.setValue("from", from, opts);
            form.setValue("to", to, opts);
          }}
        />
        {rangeError && <FieldError>{rangeError}</FieldError>}
      </Field>
      {select(
        "client",
        t("client"),
        options.clients.map((c) => ({ value: c.slug, label: <ClientChoiceLabel name={c.name} color={c.color} /> })),
      )}
      {select(
        "project",
        t("project"),
        projects.map((p) => ({
          value: p.key,
          label: <ProjectChoiceLabel projectKey={p.key} name={p.name} color={p.color} />,
        })),
      )}
      <div className="flex gap-2 self-end">
        <Button type="submit">{t("apply")}</Button>
        <Button type="button" variant="ghost" onClick={() => router.push(path)}>
          {t("reset")}
        </Button>
      </div>
    </form>
  );
}

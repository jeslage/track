"use client";

import { FunnelIcon } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { ClientChoiceLabel, ProjectChoiceLabel } from "@/components/choice-label";
import { DateRangePicker } from "@/components/date-range-picker";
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
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FilterOptions } from "@/lib/data";
import { type HistoryFilters, type HistoryFiltersInput, historyFilters } from "@/lib/schemas";
import { useZodResolver } from "@/lib/use-zod-resolver";

const ALL = "all"; // a select item needs a non-empty value; "" in the form means "no filter"

/**
 * The bar above the history: the date range (applied as soon as it is picked), `children` next to it (the view
 * switch), and on the right a Filters button (client and project, in a drawer) plus `actions`. Everything navigates
 * to the same page with the filters in the URL.
 */
export function FilterForm({
  path,
  defaults,
  options,
  children,
  actions,
}: {
  path: string;
  defaults: HistoryFilters;
  options: FilterOptions;
  children?: ReactNode;
  actions?: ReactNode;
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

  const [open, setOpen] = useState(false);
  const activeCount = (defaults.client ? 1 : 0) + (defaults.project ? 1 : 0);

  const rangeError = form.formState.errors.from?.message ?? form.formState.errors.to?.message;
  const client = form.watch("client");
  const projects = options.projects.filter((p) => !client || p.clientSlug === client);

  function onSubmit(values: HistoryFilters) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(values)) if (v) qs.set(k, v);
    // The table's sort order survives a filter change.
    for (const k of ["sort", "dir", "view"]) if (search.get(k)) qs.set(k, search.get(k) as string);
    const s = qs.toString();
    router.push(s ? `${path}?${s}` : path);
    setOpen(false);
  }

  function resetDrawerFilters() {
    form.setValue("client", "");
    form.setValue("project", "");
    form.handleSubmit(onSubmit)();
  }

  const select = (name: "client" | "project", label: string, choices: { value: string; label: ReactNode }[]) => {
    const items = [{ value: ALL, label: t("all") }, ...choices];
    return (
      <Controller
        control={form.control}
        name={name}
        render={({ field, fieldState }) => (
          <Field className="w-full" data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor={name}>{label}</FieldLabel>
            <Select
              items={items}
              value={field.value || ALL}
              onValueChange={(v) => {
                field.onChange(!v || v === ALL ? "" : v);
                if (name === "client") form.setValue("project", "");
              }}
            >
              <SelectTrigger id={name} className="w-full rounded-full" aria-invalid={fieldState.invalid}>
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
    <form
      onSubmit={form.handleSubmit(onSubmit)}
      className="flex max-w-5xl flex-wrap items-start gap-x-4 gap-y-2"
      noValidate
    >
      <div className="flex flex-wrap items-start gap-3">
        {children}
        <Field className="w-auto" data-invalid={Boolean(rangeError)}>
          <FieldLabel htmlFor="date-range" className="sr-only">
            {t("dateRange")}
          </FieldLabel>
          <DateRangePicker
            id="date-range"
            className="rounded-full"
            from={form.watch("from") ?? ""}
            to={form.watch("to") ?? ""}
            invalid={Boolean(rangeError)}
            onChange={(from, to) => {
              const opts = { shouldDirty: true, shouldValidate: true };
              form.setValue("from", from, opts);
              form.setValue("to", to, opts);
            }}
            onClose={() => form.handleSubmit(onSubmit)()}
          />
          {rangeError && <FieldError>{rangeError}</FieldError>}
        </Field>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <FunnelIcon data-icon="inline-start" />
          {t("filters")}
          {activeCount > 0 && (
            <span className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs tabular-nums">
              {activeCount}
            </span>
          )}
        </Button>
        {actions}
      </div>
      <Drawer open={open} onOpenChange={setOpen} swipeDirection="right">
        <DrawerContent className="data-[swipe-axis=x]:sm:[--drawer-content-width:24rem]">
          <DrawerHeader className="border-b pb-4">
            <DrawerTitle>{t("filters")}</DrawerTitle>
            <DrawerDescription>{t("filtersDescription")}</DrawerDescription>
          </DrawerHeader>
          <ScrollArea className="min-h-0 flex-1">
            <div className="space-y-4 p-4">
              {select(
                "client",
                t("client"),
                options.clients.map((c) => ({
                  value: c.slug,
                  label: <ClientChoiceLabel name={c.name} color={c.color} />,
                })),
              )}
              {select(
                "project",
                t("project"),
                projects.map((p) => ({
                  value: p.key,
                  label: <ProjectChoiceLabel projectKey={p.key} name={p.name} color={p.color} />,
                })),
              )}
            </div>
          </ScrollArea>
          <DrawerFooter className="border-t pt-4">
            {/* The drawer is portaled out of the <form>, so a submit button there would not submit it. */}
            <Button type="button" onClick={() => form.handleSubmit(onSubmit)()}>
              {t("apply")}
            </Button>
            <Button type="button" variant="ghost" onClick={resetDrawerFilters}>
              {t("reset")}
            </Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </form>
  );
}

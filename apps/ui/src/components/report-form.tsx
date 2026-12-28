import { useNavigate } from "@tanstack/react-router";
import type { FilterOptions } from "@track/api/queries";
import { type ReportParams, reportParams } from "@track/shared/schemas";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslations } from "use-intl";
import { ClientChoiceLabel } from "@/components/choice-label";
import { MonthPicker } from "@/components/month-picker";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useZodResolver } from "@/lib/use-zod-resolver";

/** Client and month picker for /reports. Submitting navigates with `?client=&month=` in the URL. */
export function ReportForm({ defaults, clients }: { defaults: ReportParams; clients: FilterOptions["clients"] }) {
  const t = useTranslations("reports.form");
  const navigate = useNavigate();
  const form = useForm<ReportParams>({ resolver: useZodResolver(reportParams), defaultValues: defaults });

  useEffect(() => form.reset(defaults), [defaults, form]);

  const items = [
    { value: "all", label: t("allClients") },
    ...clients.map((c) => ({ value: c.slug, label: <ClientChoiceLabel name={c.name} color={c.color} /> })),
  ];

  function onSubmit(values: ReportParams) {
    navigate({ to: "/reports", search: values });
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-wrap items-start gap-4" noValidate>
      <Controller
        control={form.control}
        name="client"
        render={({ field, fieldState }) => (
          <Field className="w-56" data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="client">{t("client")}</FieldLabel>
            <Select items={items} value={field.value} onValueChange={(v) => field.onChange(v ?? "")}>
              <SelectTrigger id="client" className="w-full" aria-invalid={fieldState.invalid}>
                <SelectValue placeholder={t("chooseClient")} />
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
        name="month"
        render={({ field, fieldState }) => (
          <Field className="w-auto" data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="month">{t("month")}</FieldLabel>
            <MonthPicker
              id="month"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              invalid={fieldState.invalid}
            />
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      <div className="flex gap-2 self-end">
        <Button type="submit">{t("apply")}</Button>
        <Button type="button" variant="ghost" onClick={() => navigate({ to: "/reports", search: {} })}>
          {t("reset")}
        </Button>
      </div>
    </form>
  );
}

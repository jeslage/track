"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setLocaleAction } from "@/lib/actions/preferences";
import { LOCALES } from "@/lib/locales";

const AUTO = "__auto__";

/** Picks the dashboard language. `current` is what is stored ("" = automatic). */
export function LocaleForm({ current, automaticLabel }: { current: string; automaticLabel: string }) {
  const t = useTranslations("settings.language");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(current === "" ? AUTO : current);
  const [error, setError] = useState<string | null>(null);
  const items = useMemo(
    () => [{ value: AUTO, label: automaticLabel }, ...LOCALES.map((l) => ({ value: l.code, label: l.name }))],
    [automaticLabel],
  );
  const dirty = (value === AUTO ? "" : value) !== current;

  function save() {
    setError(null);
    start(async () => {
      const result = await setLocaleAction({ locale: value === AUTO ? "" : value });
      if (!result.ok) {
        setError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(result.data.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-start gap-3">
      <Field data-invalid={!!error} className="min-w-64 flex-1">
        <FieldLabel htmlFor="locale">{t("label")}</FieldLabel>
        <div className="flex items-center gap-3">
          <Select items={items} value={value} onValueChange={(v) => v && setValue(v)}>
            <SelectTrigger id="locale" className="min-w-0 flex-1" aria-invalid={!!error}>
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
          <Button type="button" onClick={save} disabled={!dirty || pending}>
            {t("save")}
          </Button>
        </div>
        {error && <FieldError>{error}</FieldError>}
      </Field>
    </div>
  );
}

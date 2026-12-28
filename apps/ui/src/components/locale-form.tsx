import { useMutation } from "@tanstack/react-query";
import { ApiError } from "@track/shared/api-error";
import { LOCALES } from "@track/shared/locales";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { errorText } from "@/lib/error-text";
import { useRefresh } from "@/lib/use-notify";

const AUTO = "__auto__";

/** Picks the dashboard language. `current` is what is stored ("" = automatic). */
export function LocaleForm({ current, automaticLabel }: { current: string; automaticLabel: string }) {
  const t = useTranslations("settings.language");
  const ta = useTranslations("actions");
  const te = useTranslations("errors");
  const refresh = useRefresh();
  const [value, setValue] = useState(current === "" ? AUTO : current);
  const [error, setError] = useState<string | null>(null);
  const items = useMemo(
    () => [{ value: AUTO, label: automaticLabel }, ...LOCALES.map((l) => ({ value: l.code, label: l.name }))],
    [automaticLabel],
  );
  const dirty = (value === AUTO ? "" : value) !== current;

  const mutation = useMutation({
    mutationFn: () => api.preferences.setLocale({ locale: value === AUTO ? "" : value }),
    onSuccess: ({ locale }) => {
      const name = LOCALES.find((l) => l.code === locale)?.name;
      toast.success(name ? ta("preferences.language", { name }) : ta("preferences.languageAuto"));
      refresh();
    },
    onError: (e) => {
      const message = e instanceof ApiError ? errorText(te, e) : String(e);
      setError(message);
      toast.error(message);
    },
  });
  const pending = mutation.isPending;
  const save = () => {
    setError(null);
    mutation.mutate();
  };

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

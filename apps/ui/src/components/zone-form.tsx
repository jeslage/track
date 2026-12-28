import { useMutation } from "@tanstack/react-query";
import { ApiError } from "@track/shared/api-error";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { errorText } from "@/lib/error-text";
import { useRefresh } from "@/lib/use-notify";

/** Every zone this browser knows, sorted, with UTC first. */
function allZones(): string[] {
  const names = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return ["UTC", ...names.filter((n) => n !== "UTC")];
}

const AUTO = "__auto__";

/**
 * Pick the time zone times are shown and typed in, with an "automatic" choice (this computer).
 * `current` is what is stored ("" = automatic), `effective` the zone actually in use.
 */
export function ZoneForm({
  current,
  effective,
  automaticLabel,
  kind = "display",
}: {
  current: string;
  effective: string;
  /** What "automatic" means here, e.g. "Follow my browser". */
  automaticLabel?: string;
  /** `organization` is the zone reports are cut in: it has no automatic choice. */
  kind?: "display" | "organization";
}) {
  const t = useTranslations("settings.timeZone");
  const tc = useTranslations("common");
  const ta = useTranslations("actions");
  const te = useTranslations("errors");
  const refresh = useRefresh();
  const [value, setValue] = useState(current === "" ? AUTO : current);
  const [error, setError] = useState<string | null>(null);
  const zones = useMemo(() => allZones(), []);
  const items = useMemo(
    () => [
      ...(kind === "display" ? [{ value: AUTO, label: automaticLabel ?? t("automatic") }] : []),
      ...zones.map((z) => ({ value: z, label: z.replaceAll("_", " ") })),
    ],
    [kind, automaticLabel, zones, t],
  );
  const dirty = (value === AUTO ? "" : value) !== current;

  const mutation = useMutation({
    mutationFn: () =>
      kind === "display"
        ? api.preferences.setZone({ zone: value === AUTO ? "" : value })
        : api.account.setOrgZone({ zone: value }),
    onSuccess: ({ zone }) => {
      toast.success(
        kind === "organization"
          ? ta("preferences.orgZoneSet", { zone })
          : zone
            ? ta("preferences.zoneSet", { zone })
            : ta("preferences.zoneAuto"),
      );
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
        <FieldLabel htmlFor={`zone-${kind}`}>{t("label")}</FieldLabel>
        <div className="flex items-center gap-3">
          <Select items={items} value={value} onValueChange={(v) => v && setValue(v)}>
            <SelectTrigger id={`zone-${kind}`} className="min-w-0 flex-1" aria-invalid={!!error}>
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
          <Button type="button" onClick={save} disabled={pending || !dirty}>
            {pending ? tc("saving") : tc("save")}
          </Button>
        </div>
        <FieldDescription>{t("current", { zone: effective })}</FieldDescription>
        {error && <FieldError>{error}</FieldError>}
      </Field>
    </div>
  );
}

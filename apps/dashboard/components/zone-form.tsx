"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { setDisplayZoneAction, setOrganizationZoneAction } from "@/lib/actions/preferences";

/** Every zone this browser knows, sorted, with UTC first. */
function allZones(): string[] {
  const names = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return ["UTC", ...names.filter((n) => n !== "UTC")];
}

const AUTO = "__auto__";

/**
 * Pick a time zone. `kind="display"` is the person's own zone, with an "automatic" choice (their browser, or the
 * device without accounts); `kind="organization"` is the one reports are cut in, which has no automatic choice.
 * `current` is what is stored ("" = automatic), `effective` the zone actually in use.
 */
export function ZoneForm({
  kind,
  current,
  effective,
  automaticLabel,
}: {
  kind: "display" | "organization";
  current: string;
  effective: string;
  /** What "automatic" means here, e.g. "Follow my browser". */
  automaticLabel?: string;
}) {
  const t = useTranslations("settings.timeZone");
  const tc = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();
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

  function save() {
    setError(null);
    start(async () => {
      const zone = value === AUTO ? "" : value;
      const result = await (kind === "display" ? setDisplayZoneAction({ zone }) : setOrganizationZoneAction({ zone }));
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

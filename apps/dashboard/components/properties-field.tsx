"use client";

import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { MAX_PROPERTIES, MAX_PROPERTY_KEY, MAX_PROPERTY_VALUE } from "@track/core/pure";
import { useTranslations } from "next-intl";
import { type Control, Controller, useFieldArray } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

type WithProperties = { properties: { key: string; value: string }[] };

/** Rows of name + value for free key/value pairs (ticket number, link, ...). Used by the client and project forms. */
export function PropertiesField<T extends WithProperties>({
  control,
  error,
  idPrefix,
}: {
  control: Control<T>;
  /** The list-level problem from the schema (duplicate name, ...). */
  error?: string;
  idPrefix: string;
}) {
  const t = useTranslations("clients.properties");
  // The generics of react-hook-form can't see that every T has this one field; the schema guarantees it.
  const typed = control as unknown as Control<WithProperties>;
  const { fields, append, remove } = useFieldArray({ control: typed, name: "properties" });
  return (
    <Field data-invalid={!!error}>
      <FieldLabel>{t("label")}</FieldLabel>
      {fields.length > 0 && (
        <div className="space-y-2">
          {fields.map((row, i) => (
            <div key={row.id} className="grid grid-cols-[10rem_1fr_auto] items-start gap-2">
              <Controller
                control={typed}
                name={`properties.${i}.key`}
                render={({ field }) => (
                  <Input
                    aria-label={t("propertyName", { n: i + 1 })}
                    placeholder={t("namePlaceholder")}
                    maxLength={MAX_PROPERTY_KEY}
                    {...field}
                  />
                )}
              />
              <Controller
                control={typed}
                name={`properties.${i}.value`}
                render={({ field }) => (
                  <Input
                    aria-label={t("propertyValue", { n: i + 1 })}
                    placeholder={t("valuePlaceholder")}
                    maxLength={MAX_PROPERTY_VALUE}
                    {...field}
                  />
                )}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("remove", { n: i + 1 })}
                onClick={() => remove(i)}
              >
                <XIcon />
              </Button>
            </div>
          ))}
        </div>
      )}
      <div>
        <Button
          id={`${idPrefix}-add-property`}
          type="button"
          variant="outline"
          size="sm"
          disabled={fields.length >= MAX_PROPERTIES}
          onClick={() => append({ key: "", value: "" })}
        >
          <PlusIcon /> {t("add")}
        </Button>
      </div>
      <FieldDescription>{t("hint")}</FieldDescription>
      {error && <FieldError errors={[{ message: error }]} />}
    </Field>
  );
}

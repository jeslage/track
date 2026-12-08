"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ClientChoiceLabel } from "@/components/choice-label";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NO_CLIENT } from "@/lib/schemas";

const ALL = "all"; // a select item needs a non-empty value; no `client` param means "all"

/** Narrows the project list to one client by rewriting `?client=`; sorting stays, `page` resets. */
export function ProjectClientFilter({
  value,
  clients,
  hasUnassigned,
}: {
  value: string;
  clients: { slug: string; name: string; color: string | null }[];
  hasUnassigned: boolean;
}) {
  const t = useTranslations("projects.filter");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const items = [
    { value: ALL, label: t("all") },
    ...clients.map((c) => ({ value: c.slug, label: <ClientChoiceLabel name={c.name} color={c.color} /> })),
    ...(hasUnassigned ? [{ value: NO_CLIENT, label: t("noClient") }] : []),
  ];

  function onChange(next: string | null) {
    const params = new URLSearchParams(search.toString());
    params.delete("page");
    if (!next || next === ALL) params.delete("client");
    else params.set("client", next);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <Field className="w-56">
      <FieldLabel htmlFor="client-filter">{t("client")}</FieldLabel>
      <Select items={items} value={value || ALL} onValueChange={onChange}>
        <SelectTrigger id="client-filter" className="w-full">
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
    </Field>
  );
}

import { useNavigate, useSearch } from "@tanstack/react-router";
import { NO_CLIENT } from "@track/shared/schemas";
import { useTranslations } from "use-intl";
import { ClientChoiceLabel } from "@/components/choice-label";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as Record<string, string>;
  const items = [
    { value: ALL, label: t("all") },
    ...clients.map((c) => ({ value: c.slug, label: <ClientChoiceLabel name={c.name} color={c.color} /> })),
    ...(hasUnassigned ? [{ value: NO_CLIENT, label: t("noClient") }] : []),
  ];

  function onChange(next: string | null) {
    const params: Record<string, string> = { ...search };
    delete params.page;
    if (!next || next === ALL) delete params.client;
    else params.client = next;
    navigate({ to: ".", search: params as never });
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

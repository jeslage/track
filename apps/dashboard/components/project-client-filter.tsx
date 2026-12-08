"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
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
  clients: { slug: string; name: string }[];
  hasUnassigned: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const items = [
    { value: ALL, label: "All clients" },
    ...clients.map((c) => ({ value: c.slug, label: c.name })),
    ...(hasUnassigned ? [{ value: NO_CLIENT, label: "No client" }] : []),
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
    <Select items={items} value={value || ALL} onValueChange={onChange}>
      <SelectTrigger aria-label="Filter by client" className="w-48">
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
  );
}

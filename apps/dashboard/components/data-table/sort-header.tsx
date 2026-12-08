"use client";

import { ArrowDownIcon, ArrowsDownUpIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { nextSort, type Sort } from "@/lib/sort";
import { cn } from "@/lib/utils";

/** Column title that cycles asc → desc → default by rewriting `?sort=&dir=`; other params stay, `page` resets. */
export function SortHeader({
  id,
  title,
  icon,
  sort,
  defaultSort,
  align = "left",
}: {
  id: string;
  title: string;
  icon?: ReactNode;
  sort: Sort;
  defaultSort: Sort;
  align?: "left" | "right";
}) {
  const t = useTranslations("entries.dataTable");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const active = sort.id === id;

  function onClick() {
    const next = nextSort(sort, id, defaultSort);
    const params = new URLSearchParams(search.toString());
    params.delete("page");
    if (next.id === defaultSort.id && next.dir === defaultSort.dir) {
      params.delete("sort");
      params.delete("dir");
    } else {
      params.set("sort", next.id);
      params.set("dir", next.dir);
    }
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const Icon = !active ? ArrowsDownUpIcon : sort.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn("group -mx-2 h-7 px-2 font-medium", align === "right" && "flex-row-reverse")}
      onClick={onClick}
      aria-label={t("sortBy", { title })}
    >
      <HeaderLabel icon={icon}>{title}</HeaderLabel>
      <Icon className={cn("size-3.5", !active && "opacity-0 group-hover:opacity-40 group-focus-visible:opacity-40")} />
    </Button>
  );
}

/** A header's label with its optional icon in front. */
export function HeaderLabel({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {icon && <span className="text-muted-foreground [&_svg]:size-3.5">{icon}</span>}
      {children}
    </span>
  );
}

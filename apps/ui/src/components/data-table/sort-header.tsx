import { ArrowDownIcon, ArrowsDownUpIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { nextSort, type Sort } from "@track/shared/sort";
import type { ReactNode } from "react";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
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
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as Record<string, string>;
  const active = sort.id === id;

  function onClick() {
    const next = nextSort(sort, id, defaultSort);
    const params: Record<string, string> = { ...search };
    delete params.page;
    if (next.id === defaultSort.id && next.dir === defaultSort.dir) {
      delete params.sort;
      delete params.dir;
    } else {
      params.sort = next.id;
      params.dir = next.dir;
    }
    navigate({ to: ".", search: params as never });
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

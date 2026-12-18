"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** Fully rounded ends: the larger size is taller than the radius the shared item style rounds with. */
const ITEM =
  "group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-full group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-full";

type View = "timeline" | "daily";

/** Timeline / per-project switch of /entries; picking one navigates to `hrefs[view]` (the state lives in the URL). */
export function ViewToggle({ value, hrefs }: { value: View; hrefs: Record<View, string> }) {
  const t = useTranslations("entries.views");
  const router = useRouter();
  return (
    <ToggleGroup
      variant="outline"
      spacing={0}
      className="rounded-full"
      value={[value]}
      onValueChange={(next) => {
        const view = next[0] as View | undefined;
        if (view && view !== value) router.push(hrefs[view]);
      }}
      aria-label={t("label")}
    >
      <ToggleGroupItem value="timeline" className={ITEM}>
        {t("timeline")}
      </ToggleGroupItem>
      <ToggleGroupItem value="daily" className={ITEM}>
        {t("daily")}
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

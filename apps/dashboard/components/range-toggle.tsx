"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Range = "week" | "month";

/** Week/Month switch; picking one navigates to `hrefs[range]` (the state lives in the URL). */
export function RangeToggle({ value, hrefs }: { value: Range; hrefs: Record<Range, string> }) {
  const t = useTranslations("dashboard.periodNav");
  const router = useRouter();
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      value={[value]}
      onValueChange={(next) => {
        const range = next[0] as Range | undefined;
        if (range && range !== value) router.push(hrefs[range]);
      }}
      aria-label={t("range")}
    >
      <ToggleGroupItem value="week">{t("week")}</ToggleGroupItem>
      <ToggleGroupItem value="month">{t("month")}</ToggleGroupItem>
    </ToggleGroup>
  );
}

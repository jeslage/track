import { useTranslations } from "use-intl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Range = "week" | "month";

/** Week/Month switch; picking one calls `onChange` (the state lives in the URL). */
export function RangeToggle({ value, onChange }: { value: Range; onChange: (range: Range) => void }) {
  const t = useTranslations("dashboard.periodNav");
  return (
    <ToggleGroup
      variant="outline"
      size="sm"
      spacing={0}
      value={[value]}
      onValueChange={(next) => {
        const range = next[0] as Range | undefined;
        if (range && range !== value) onChange(range);
      }}
      aria-label={t("range")}
    >
      <ToggleGroupItem value="week">{t("week")}</ToggleGroupItem>
      <ToggleGroupItem value="month">{t("month")}</ToggleGroupItem>
    </ToggleGroup>
  );
}

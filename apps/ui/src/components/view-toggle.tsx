import { useTranslations } from "use-intl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

/** Fully rounded ends: the larger size is taller than the radius the shared item style rounds with. */
const ITEM =
  "group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-full group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-full";

type View = "timeline" | "daily";

/** Timeline / per-project switch of /entries; the state lives in the URL, so picking one calls `onChange` to navigate. */
export function ViewToggle({ value, onChange }: { value: View; onChange: (view: View) => void }) {
  const t = useTranslations("entries.views");
  return (
    <ToggleGroup
      variant="outline"
      spacing={0}
      className="rounded-full"
      value={[value]}
      onValueChange={(next) => {
        const view = next[0] as View | undefined;
        if (view && view !== value) onChange(view);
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

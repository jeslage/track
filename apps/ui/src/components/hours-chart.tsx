import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";
import { useTranslations } from "use-intl";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { formatHoursShort } from "@/lib/format";

type Bucket = { label: string; ms: number; highlight?: boolean };

/** Bar chart of tracked hours per bucket; the highlighted one (today) stands out. */
export function HoursChart({ buckets }: { buckets: Bucket[] }) {
  const t = useTranslations("dashboard.charts");
  const config = { hours: { label: t("tracked"), color: "var(--chart-1)" } } satisfies ChartConfig;
  const anyHighlight = buckets.some((b) => b.highlight);
  const data = buckets.map((b) => ({
    label: b.label,
    hours: Math.round((b.ms / 3_600_000) * 100) / 100,
    faded: anyHighlight && !b.highlight,
  }));
  return (
    <ChartContainer config={config} className="h-64 w-full">
      <BarChart data={data}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} width={32} tickFormatter={(v) => `${v}h`} />
        <ChartTooltip
          content={
            <ChartTooltipContent formatter={(v) => <span className="font-mono">{formatHoursShort(Number(v))}</span>} />
          }
        />
        <Bar dataKey="hours" fill="var(--color-hours)" radius={6}>
          {data.map((d) => (
            <Cell key={d.label} fillOpacity={d.faded ? 0.45 : 1} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

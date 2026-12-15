"use client";

import { useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { DayTotal, PeriodStats } from "@/lib/data";

const hours = (ms: number) => Math.round((ms / 3_600_000) * 100) / 100;
const fmt = (h: number) => {
  const m = Math.round(h * 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};

type Bucket = { label: string; ms: number; highlight?: boolean; segments?: number[] };
type Series = { name: string; color: string };

/**
 * Bar chart of tracked hours per bucket; non-highlighted bars are faded when any bucket is highlighted.
 * With `series`, each bar is stacked from `segments` (one entry per series).
 */
export function HoursChart({
  buckets,
  color = "var(--chart-1)",
  series,
}: {
  buckets: Bucket[];
  color?: string;
  series?: Series[];
}) {
  const t = useTranslations("dashboard.charts");
  const dayConfig = { hours: { label: t("tracked"), color: "var(--chart-1)" } } satisfies ChartConfig;
  const anyHighlight = buckets.some((b) => b.highlight);
  const data = buckets.map((b) => ({
    label: b.label,
    hours: hours(b.ms),
    faded: anyHighlight && !b.highlight,
    ...Object.fromEntries((b.segments ?? []).map((ms, i) => [`s${i}`, hours(ms)])),
  }));

  if (series?.length) {
    const config = Object.fromEntries(
      series.map((s, i) => [`s${i}`, { label: s.name, color: s.color }]),
    ) satisfies ChartConfig;
    return (
      <ChartContainer config={config} className="h-64 w-full">
        <BarChart data={data}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} width={32} tickFormatter={(v) => `${v}h`} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                formatter={(v, name, item) =>
                  Number(v) > 0 ? (
                    <span className="flex w-full items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                      <span className="ml-auto font-mono tabular-nums">{fmt(Number(v))}</span>
                    </span>
                  ) : null
                }
              />
            }
          />
          {series.map((s, i) => (
            <Bar
              key={s.name}
              dataKey={`s${i}`}
              stackId="day"
              fill={s.color}
              radius={6}
              stroke="var(--card)"
              strokeWidth={2}
            >
              {data.map((d) => (
                <Cell key={d.label} fillOpacity={d.faded ? 0.45 : 1} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ChartContainer>
    );
  }

  return (
    <ChartContainer config={dayConfig} className="h-64 w-full">
      <BarChart data={data}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} width={32} tickFormatter={(v) => `${v}h`} />
        <ChartTooltip content={<ChartTooltipContent formatter={(v) => fmt(Number(v))} />} />
        <Bar dataKey="hours" radius={6}>
          {data.map((d) => (
            <Cell key={d.label} fill={color} fillOpacity={d.faded ? 0.45 : 1} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

/** A client's color; grey for "No client", else a default chart color by position. */
const clientFill = (c: { name: string; color: string | null }, i: number) =>
  c.color ?? (c.name === "No client" ? "var(--muted-foreground)" : COLORS[i % COLORS.length]);

/** Tracked hours per day. Pass `clients` (the period's clients) to stack each day's bar by client. */
export function DayChart({
  days,
  color,
  clients,
}: {
  days: DayTotal[];
  color?: string | null;
  clients?: PeriodStats["clients"];
}) {
  return (
    <HoursChart
      buckets={days.map((d) => ({ label: d.label, ms: d.ms, highlight: d.today, segments: d.clientMs }))}
      color={color ?? undefined}
      series={clients?.map((c, i) => ({ name: c.name, color: clientFill(c, i) }))}
    />
  );
}

export function ClientChart({ clients }: { clients: PeriodStats["clients"] }) {
  const data = clients.map((c, i) => ({
    name: c.name,
    hours: hours(c.ms),
    fill: clientFill(c, i),
  }));
  return <Breakdown data={data} />;
}

export function ProjectChart({ projects }: { projects: PeriodStats["projects"] }) {
  // Projects take their client's color; several of one client get progressively lighter shades of it.
  const seen = new Map<string, number>();
  const data = projects.map((p, i) => {
    const n = p.color ? (seen.get(p.color) ?? 0) : 0;
    if (p.color) seen.set(p.color, n + 1);
    const fill = p.color
      ? `color-mix(in oklab, ${p.color} ${Math.max(35, 100 - n * 20)}%, var(--background))`
      : COLORS[i % COLORS.length];
    return { name: `${p.key} ${p.name}`, hours: hours(p.ms), fill };
  });
  return <Breakdown data={data} />;
}

type Slice = { name: string; hours: number; fill: string };

/** Donut with a legend, one slice per row. */
function Breakdown({ data }: { data: Slice[] }) {
  const config = Object.fromEntries(data.map((d) => [d.name, { label: d.name, color: d.fill }])) satisfies ChartConfig;
  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-4 @md:flex-row">
        <ChartContainer config={config} className="h-56 w-56 shrink-0">
          <PieChart>
            <ChartTooltip
              content={
                <ChartTooltipContent
                  hideLabel
                  hideIndicator
                  formatter={(v, _name, item) => (
                    <span className="flex w-full items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.payload?.fill }}
                      />
                      <span className="text-muted-foreground">{item.payload?.name}</span>
                      <span className="ml-auto font-mono tabular-nums">{fmt(Number(v))}</span>
                    </span>
                  )}
                />
              }
            />
            <Pie
              data={data}
              dataKey="hours"
              nameKey="name"
              innerRadius={55}
              paddingAngle={3}
              cornerRadius={4}
              strokeWidth={2}
            />
          </PieChart>
        </ChartContainer>
        <ul className="w-full space-y-1.5 text-sm">
          {data.map((d) => (
            <li key={d.name} className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.fill }} />
              <span className="truncate">{d.name}</span>
              <span className="text-muted-foreground ml-auto tabular-nums">{fmt(d.hours)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

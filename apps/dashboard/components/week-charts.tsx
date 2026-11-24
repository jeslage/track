"use client";

import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { WeekStats } from "@/lib/data";

const hours = (ms: number) => Math.round((ms / 3_600_000) * 100) / 100;
const fmt = (h: number) => {
  const m = Math.round(h * 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};

const dayConfig = { hours: { label: "Tracked", color: "var(--chart-1)" } } satisfies ChartConfig;

export function DayChart({ days }: { days: WeekStats["days"] }) {
  const data = days.map((d) => ({ label: d.label, hours: hours(d.ms), today: d.today }));
  return (
    <ChartContainer config={dayConfig} className="h-64 w-full">
      <BarChart data={data}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} width={32} tickFormatter={(v) => `${v}h`} />
        <ChartTooltip content={<ChartTooltipContent hideLabel formatter={(v) => fmt(Number(v))} />} />
        <Bar dataKey="hours" radius={4}>
          {data.map((d) => (
            <Cell key={d.label} fill="var(--chart-1)" fillOpacity={d.today ? 1 : 0.45} />
          ))}
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

export function ProjectChart({ projects }: { projects: WeekStats["projects"] }) {
  const data = projects.map((p, i) => ({
    name: `${p.key} ${p.name}`,
    hours: hours(p.ms),
    fill: COLORS[i % COLORS.length],
  }));
  const config = Object.fromEntries(data.map((d) => [d.name, { label: d.name, color: d.fill }])) satisfies ChartConfig;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <ChartContainer config={config} className="h-56 w-56 shrink-0">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="name" formatter={(v) => fmt(Number(v))} />} />
          <Pie data={data} dataKey="hours" nameKey="name" innerRadius={55} strokeWidth={2} />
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
  );
}

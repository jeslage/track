import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

/** Small statistics in one card, split by vertical dividers (horizontal ones when stacked on narrow screens). */
export function StatStrip({ stats }: { stats: { label: string; value: ReactNode }[] }) {
  return (
    <Card className="gap-0 py-0">
      {/* Sized by its own width (a container query), not the window's: it can sit in a third of the page. */}
      <div className="@container">
        <div className="divide-border grid divide-y @lg:auto-cols-fr @lg:grid-flow-col @lg:divide-x @lg:divide-y-0">
          {stats.map((s) => (
            <div key={s.label} className="flex flex-col gap-1.5 px-6 py-4">
              <span className="text-muted-foreground text-sm">{s.label}</span>
              <span className="flex min-h-8 items-center text-2xl font-semibold tabular-nums">{s.value}</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

import { formatDuration } from "@track/core";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

/** Weekday × hour grid; the cell's opacity follows its share of the busiest cell. */
export function HourHeatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(0, ...grid.flat());
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[36rem] grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-1 text-xs">
        <span />
        {HOURS.map((h) => (
          <span key={h} className="text-muted-foreground text-center tabular-nums">
            {h % 3 === 0 ? h : ""}
          </span>
        ))}
        {grid.map((row, d) => (
          <div key={WEEKDAYS[d]} className="contents">
            <span className="text-muted-foreground flex items-center">{WEEKDAYS[d]}</span>
            {HOURS.map((h) => {
              const ms = row[h];
              return (
                <div
                  key={h}
                  title={`${WEEKDAYS[d]} ${hourLabel(h)}: ${formatDuration(ms)}`}
                  className="bg-muted aspect-square rounded-[3px]"
                  style={ms > 0 ? { backgroundColor: "var(--chart-1)", opacity: 0.15 + 0.85 * (ms / max) } : undefined}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

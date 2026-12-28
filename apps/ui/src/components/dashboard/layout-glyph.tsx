import { columnsOf, type RowKind } from "@track/shared/dashboard-layout";
import { cn } from "@/lib/utils";

const BLOCKS = [0, 1, 2];

/** A tiny drawing of a row: one, two or three blocks side by side. */
export function LayoutGlyph({ kind, className }: { kind: RowKind; className?: string }) {
  const n = columnsOf(kind);
  const gap = 2;
  const width = (20 - gap * (n - 1)) / n;
  return (
    <svg viewBox="0 0 20 12" className={cn("h-3 w-5 shrink-0", className)} fill="currentColor" aria-hidden>
      {BLOCKS.slice(0, n).map((id) => (
        <rect key={id} x={id * (width + gap)} y="0" width={width} height="12" rx="2" />
      ))}
    </svg>
  );
}

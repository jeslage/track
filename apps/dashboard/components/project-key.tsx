import { cn } from "@/lib/utils";

/** A project key (e.g. MA-2) as a mono chip tinted with the client's color (grey without a color). */
export function ProjectKey({ value, color, className }: { value: string; color: string | null; className?: string }) {
  const c = color ?? "var(--muted-foreground)";
  return (
    <span
      className={cn("inline-block rounded-md px-1.5 py-0.5 font-mono text-xs leading-none font-medium", className)}
      style={{
        backgroundColor: `color-mix(in oklab, ${c} 15%, transparent)`,
        // mixed toward the foreground so it stays readable on light and dark backgrounds
        color: `color-mix(in oklab, ${c} 70%, var(--foreground))`,
      }}
    >
      {value}
    </span>
  );
}

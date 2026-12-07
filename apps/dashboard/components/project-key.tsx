import { cn } from "@/lib/utils";

/** A project key (e.g. MA-2) as a chip tinted with the client's color (grey without a color). */
export function ProjectKey({ value, color, className }: { value: string; color: string | null; className?: string }) {
  const c = color ?? "var(--muted-foreground)";
  return (
    <span
      className={cn(
        "inline-block rounded-md px-1 py-1 font-sans text-xs leading-none font-medium min-w-13 text-center",
        className,
      )}
      style={{
        backgroundColor: `color-mix(in oklab, ${c} 15%, transparent)`,
        // mixed toward the foreground so it stays readable on light and dark backgrounds
        color: `color-mix(in oklab, ${c} 70%, var(--foreground))`,
      }}
    >
      <CodePart value={value} />
    </span>
  );
}

/** The client code sits in a fixed-width slot, so keys line up whether the code has 2 or 3 characters. */
function CodePart({ value }: { value: string }) {
  const dash = value.lastIndexOf("-");
  if (dash < 1) return value;
  return (
    <>
      <span className="inline-block">{value.slice(0, dash)}</span>
      {value.slice(dash)}
    </>
  );
}

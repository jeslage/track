import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/**
 * Client name as a fully rounded chip tinted with the client's color (grey without a color), like `ProjectKey`
 * but with a round dot before the name. The whole chip is a link when `to` is given.
 */
export function ClientBadge({
  name,
  color,
  to,
  className,
}: {
  name: string;
  color: string | null;
  to?: Pick<LinkProps, "to" | "params">;
  className?: string;
}) {
  const c = color ?? "var(--muted-foreground)";
  const classes = cn(
    "inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2 text-xs leading-none font-medium",
    to && "transition-opacity hover:opacity-80",
    className,
  );
  const style = {
    backgroundColor: `color-mix(in oklab, ${c} 15%, transparent)`,
    // mixed toward the foreground so it stays readable on light and dark backgrounds
    color: `color-mix(in oklab, ${c} 70%, var(--foreground))`,
  };
  const content = (
    <>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: c }} />
      {name}
    </>
  );
  return to ? (
    <Link {...(to as { to: "/" })} className={classes} style={style}>
      {content}
    </Link>
  ) : (
    <span className={classes} style={style}>
      {content}
    </span>
  );
}

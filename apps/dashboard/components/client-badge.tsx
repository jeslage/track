import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * Client name as a fully rounded chip tinted with the client's color (grey without a color), like `ProjectKey`
 * but with a round dot before the name. The whole chip is a link when `href` is given.
 */
export function ClientBadge({
  name,
  color,
  href,
  className,
}: {
  name: string;
  color: string | null;
  href?: string | null;
  className?: string;
}) {
  const c = color ?? "var(--muted-foreground)";
  const classes = cn(
    "inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2 text-xs leading-none font-medium",
    href && "transition-opacity hover:opacity-80",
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
  return href ? (
    <Link href={href} className={classes} style={style}>
      {content}
    </Link>
  ) : (
    <span className={classes} style={style}>
      {content}
    </span>
  );
}

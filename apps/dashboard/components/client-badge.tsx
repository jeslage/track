import Link from "next/link";

/** Client name with a round dot in the client's color (grey without a color); a link when `href` is given. */
export function ClientBadge({ name, color, href }: { name: string; color: string | null; href?: string | null }) {
  const label = href ? (
    <Link href={href} className="underline-offset-4 hover:underline">
      {name}
    </Link>
  ) : (
    <span>{name}</span>
  );
  return (
    <span className="inline-flex items-center gap-2 leading-none">
      <span
        className={`size-2.5 shrink-0 rounded-full ${color ? "" : "bg-muted-foreground/40"}`}
        style={color ? { backgroundColor: color } : undefined}
      />
      {label}
    </span>
  );
}

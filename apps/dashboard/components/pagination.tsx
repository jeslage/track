import Link from "next/link";
import { Button } from "@/components/ui/button";
import { linkButton } from "@/lib/link-button";

/** Prev/next links that keep the other search params. Renders nothing for a single page. */
export function Pagination({
  path,
  params,
  page,
  pageCount,
  total,
}: {
  path: string;
  /** The current search params (without `page`). */
  params: Record<string, string>;
  page: number;
  pageCount: number;
  total: number;
}) {
  if (pageCount <= 1) return null;
  const href = (n: number) => {
    const qs = new URLSearchParams(params);
    if (n > 1) qs.set("page", String(n));
    const s = qs.toString();
    return s ? `${path}?${s}` : path;
  };
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between pt-2 text-sm">
      <span className="text-muted-foreground">
        Page {page} of {pageCount} · {total} entries
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={linkButton({ variant: "outline", size: "sm" })}>
            Previous
          </Link>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Previous
          </Button>
        )}
        {page < pageCount ? (
          <Link href={href(page + 1)} className={linkButton({ variant: "outline", size: "sm" })}>
            Next
          </Link>
        ) : (
          <Button variant="outline" size="sm" disabled>
            Next
          </Button>
        )}
      </div>
    </nav>
  );
}

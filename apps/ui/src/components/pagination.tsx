import { Link } from "@tanstack/react-router";
import { useTranslations } from "use-intl";
import { Button } from "@/components/ui/button";
import { linkButton } from "@/lib/link-button";

/** Prev/next links of /entries that keep the other search params. Renders nothing for a single page. */
export function Pagination({
  params,
  page,
  pageCount,
  total,
}: {
  /** The current search params (without `page`). */
  params: Record<string, string>;
  page: number;
  pageCount: number;
  total: number;
}) {
  const t = useTranslations("entries.pagination");
  if (pageCount <= 1) return null;
  const search = (n: number): Record<string, string> => ({ ...params, ...(n > 1 ? { page: String(n) } : {}) });
  return (
    <nav aria-label={t("label")} className="flex items-center justify-between pt-2 text-sm">
      <span className="text-muted-foreground">{t("summary", { page, pageCount, total })}</span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link to="/entries" search={search(page - 1)} className={linkButton({ variant: "outline", size: "sm" })}>
            {t("previous")}
          </Link>
        ) : (
          <Button variant="outline" size="sm" disabled>
            {t("previous")}
          </Button>
        )}
        {page < pageCount ? (
          <Link to="/entries" search={search(page + 1)} className={linkButton({ variant: "outline", size: "sm" })}>
            {t("next")}
          </Link>
        ) : (
          <Button variant="outline" size="sm" disabled>
            {t("next")}
          </Button>
        )}
      </div>
    </nav>
  );
}

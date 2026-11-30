import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@ranza/ui";

/**
 * Previous and next as links that keep the rest of the query, with the range
 * said in words. Links and not buttons: a page of results is an address, so it
 * can be shared, reloaded and walked back through.
 */
export async function Pagination({
  hrefFor,
  page,
  pageSize,
  total,
}: {
  hrefFor: (page: number) => string;
  page: number;
  pageSize: number;
  total: number;
}) {
  const t = await getTranslations();
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const last = Math.ceil(total / pageSize);

  return (
    <nav
      aria-label={t("pageRange", { from, to, total })}
      className="flex flex-wrap items-center justify-between gap-3 pt-4"
    >
      <p className="text-sm text-muted-foreground tabular-nums">
        {t("pageRange", { from, to, total })}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href={hrefFor(page - 1)}
            rel="prev"
          >
            {t("previous")}
          </Link>
        ) : null}
        {page < last ? (
          <Link
            className={buttonVariants({ size: "sm", variant: "outline" })}
            href={hrefFor(page + 1)}
            rel="next"
          >
            {t("next")}
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { cn } from "@ranza/ui";
import { DISTRIBUTION_TABS, type DistributionTab } from "../query";

/** The screen's four views, as links to the same route with a different `?tab=`. */
export function DistributionTabs({
  current,
  hrefs,
}: {
  current: DistributionTab;
  hrefs: Readonly<Record<DistributionTab, string>>;
}) {
  const t = useTranslations("distributionScreen");
  return (
    <nav
      aria-label={t("viewsLabel")}
      className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1"
    >
      {DISTRIBUTION_TABS.map((tab) => {
        const active = tab === current;
        return (
          <Link
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:text-sm",
              active
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
            href={hrefs[tab]}
            key={tab}
            prefetch={false}
          >
            {t(`tabs.${tab}`)}
          </Link>
        );
      })}
    </nav>
  );
}

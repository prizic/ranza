"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppPageBar, BackButton } from "@ranza/ui";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";

/**
 * The bar across the head of every console page: the page's name, the way up
 * (ADR 0035), and the language and account on the end edge.
 *
 * A client component because it reads the pathname, which a layout cannot. The
 * overview is the root and has no way up; an Organization's page goes up to the
 * list of Organizations; every other destination goes up to the overview. The
 * way up is a link and never `history.back()`.
 */
export function ConsolePageBar({
  action,
  locale,
}: {
  action: ReactNode;
  locale: SupportedLocale;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const route = pathname.split("/").filter(Boolean).slice(1);
  const [destination = "overview", detail] = route;

  const title =
    {
      overview: t("navOverview"),
      organizations: t("navOrganizations"),
      support: t("navSupport"),
      outbox: t("navOutbox"),
      audit: t("navAudit"),
    }[destination] ?? t("productName");

  const isRoot = destination === "overview" && route.length <= 1;
  const upHref =
    destination === "organizations" && detail
      ? localizeHref(locale, "organizations")
      : localizeHref(locale, "overview");

  // A detail page reached from a filtered list goes back to that list.
  const listQuery =
    destination === "organizations" && detail ? searchParams.get("from") : null;

  return (
    <AppPageBar
      action={action}
      back={
        isRoot ? undefined : (
          <BackButton
            href={listQuery ? `${upHref}?${listQuery}` : upHref}
            label={t("back")}
          />
        )
      }
      breadcrumbLabel={t("mainNavigation")}
      crumbs={[
        {
          href: localizeHref(locale, "overview"),
          label: t("operatorsBadge"),
        },
      ]}
      title={title}
    />
  );
}

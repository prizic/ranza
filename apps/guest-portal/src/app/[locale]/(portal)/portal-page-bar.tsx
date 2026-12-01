"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppPageBar, BackButton, LanguageSwitcher } from "@ranza/ui";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";

/**
 * The route segments that are pages, and the message each is called by.
 * Anything else under the shell is an address that is no page, and is drawn
 * under the bar all the same, with the way up (ADR 0035).
 */
const TITLE_KEYS = {
  stay: "stay",
  requests: "pages.requests",
  addons: "pages.addons",
  announcements: "pages.announcements",
  leave: "pages.leave",
  folio: "pages.folio",
} as const;

/**
 * The bar across the head of every page of the Portal.
 *
 * A client component because the title, the way up and the language links all
 * follow the route, which a layout cannot read. The Stay is the root: it opens
 * with its own display type and has no way up. Every other page carries a back
 * button at the leading edge — a link to the Stay, never `history.back()`, that
 * mirrors in Arabic — and the language switcher keeps the page the Resident is
 * on instead of sending them home.
 *
 * Printed pages have no bar: a statement on paper is the statement.
 */
export function PortalPageBar({
  account,
  brand,
  locale,
}: {
  account: ReactNode;
  brand?: ReactNode;
  locale: SupportedLocale;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const [, , segment = "stay", ...rest] = pathname.split("/");
  const known = Object.hasOwn(TITLE_KEYS, segment);
  const isRoot = segment === "stay" && rest.length === 0;
  const title = known
    ? t(TITLE_KEYS[segment as keyof typeof TITLE_KEYS])
    : t("notFoundTitle");
  const here = `/{locale}/${[segment, ...rest].join("/")}`;

  return (
    <div className="print:hidden">
      <AppPageBar
        action={
          <>
            <LanguageSwitcher
              currentLocale={locale}
              hrefPattern={here}
              label={t("languageLabel")}
            />
            <div aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
            {account}
          </>
        }
        back={
          isRoot ? undefined : (
            <BackButton href={localizeHref(locale, "stay")} label={t("back")} />
          )
        }
        brand={brand}
        // The Stay opens with the Property's name in display type, so the
        // bar's own title stays small rather than set large above it.
        display={!isRoot}
        title={title}
      />
    </div>
  );
}

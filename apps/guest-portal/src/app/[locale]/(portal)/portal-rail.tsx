"use client";

import type { ReactNode } from "react";
import {
  BedDouble,
  ConciergeBell,
  Megaphone,
  MoonStar,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import {
  AppBottomNav,
  AppRail,
  BrandMark,
  type NavEntry,
  type RailLabels,
} from "@ranza/ui";
import { useTranslations } from "next-intl";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import type { PortalPage } from "../../../lib/portal-pages";

const ICONS: Record<PortalPage, LucideIcon> = {
  requests: ConciergeBell,
  announcements: Megaphone,
  leave: MoonStar,
  folio: Receipt,
};

/**
 * The Portal's rail, and the dock a phone gets in its place.
 *
 * The tree is built here rather than passed in, for the same reason the
 * Workspace's is: every entry carries an icon component, and a server component
 * handing one across the boundary is the "Only plain objects" error.
 *
 * It is one level, always: the Stay, then the pages the Stay's Property offers
 (`offeredPages`), at most five, which is what fits a phone's dock
 * with a tap target a thumb can hit. A page the Property does not keep is
 * absent rather than disabled.
 */
function useEntries(
  locale: SupportedLocale,
  pages: readonly PortalPage[],
): NavEntry[] {
  const t = useTranslations();
  return [
    { href: localizeHref(locale, "stay"), icon: BedDouble, label: t("stay") },
    ...pages.map((page) => ({
      href: localizeHref(locale, page),
      icon: ICONS[page],
      label: t(`pages.${page}`),
    })),
  ];
}

export function PortalRail({
  actions,
  labels,
  locale,
  pages,
  root,
}: {
  actions?: ReactNode;
  labels: RailLabels;
  locale: SupportedLocale;
  pages: readonly PortalPage[];
  root: string;
}) {
  const entries = useEntries(locale, pages);
  return (
    // `contents` keeps the wrapper out of the layout, so the rail is exactly
    // where it was; it is here only so a printed statement has no sidebar.
    <div className="contents print:hidden">
      <AppRail
        {...(actions === undefined ? {} : { actions })}
        brand={<BrandMark className="size-5" />}
        entries={entries}
        labels={labels}
        root={root}
      />
    </div>
  );
}

export function PortalBottomNav({
  label,
  locale,
  pages,
  root,
}: {
  label: string;
  locale: SupportedLocale;
  pages: readonly PortalPage[];
  root: string;
}) {
  const entries = useEntries(locale, pages);
  return (
    <div className="contents print:hidden">
      <AppBottomNav entries={entries} label={label} root={root} />
    </div>
  );
}

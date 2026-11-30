"use client";

import type { ReactNode } from "react";
import {
  Building2,
  LayoutDashboard,
  LifeBuoy,
  MailWarning,
  ScrollText,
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

/**
 * The Control Plane's navigation.
 *
 * Built here rather than passed in, for the reason the Workspace's is: every
 * entry carries an icon component, and a server component handing one across
 * the boundary is the "Only plain objects" error. The server decides WHICH
 * destinations this operator is offered — Support is absent for a role that
 * cannot use it, never shown disabled — and sends that as a boolean.
 */
function useEntries(
  locale: SupportedLocale,
  offersSupport: boolean,
): NavEntry[] {
  const t = useTranslations();
  return [
    {
      href: localizeHref(locale, "overview"),
      icon: LayoutDashboard,
      label: t("navOverview"),
    },
    {
      href: localizeHref(locale, "organizations"),
      icon: Building2,
      label: t("navOrganizations"),
    },
    ...(offersSupport
      ? [
          {
            href: localizeHref(locale, "support"),
            icon: LifeBuoy,
            label: t("navSupport"),
          },
        ]
      : []),
    {
      href: localizeHref(locale, "outbox"),
      icon: MailWarning,
      label: t("navOutbox"),
    },
    {
      href: localizeHref(locale, "audit"),
      icon: ScrollText,
      label: t("navAudit"),
    },
  ];
}

export function ConsoleRail({
  actions,
  labels,
  locale,
  offersSupport,
  root,
}: {
  actions?: ReactNode;
  labels: RailLabels;
  locale: SupportedLocale;
  offersSupport: boolean;
  root: string;
}) {
  const entries = useEntries(locale, offersSupport);
  return (
    <AppRail
      {...(actions === undefined ? {} : { actions })}
      brand={<BrandMark className="size-5" />}
      entries={entries}
      labels={labels}
      root={root}
    />
  );
}

export function ConsoleBottomNav({
  label,
  locale,
  offersSupport,
  root,
}: {
  label: string;
  locale: SupportedLocale;
  offersSupport: boolean;
  root: string;
}) {
  const entries = useEntries(locale, offersSupport);
  return <AppBottomNav entries={entries} label={label} root={root} />;
}

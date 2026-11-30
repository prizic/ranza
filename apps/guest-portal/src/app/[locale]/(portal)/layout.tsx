import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { AccountMenu, AppShell } from "@ranza/ui";
import { brandStyle } from "../../../lib/brand-style";
import { offeredPages } from "../../../lib/portal-pages";
import { leadStay, requireViewer, stayBrands } from "../../../server/viewer";
import { BrandLogo } from "./brand-logo";
import { PortalPageBar } from "./portal-page-bar";
import { PortalBottomNav, PortalRail } from "./portal-rail";
import { SignOutItem } from "./sign-out-item";

/**
 * The authenticated shell, and the gate that sends a signed-out visitor to sign
 * in.
 *
 * Navigation is the Stay and the pages the Stay's Property offers (`offeredPages`):
 * requests, notices, nights away and the statement. A capability the Property
 * does not keep is absent rather than disabled, and so is one that does not
 * exist yet (meal choices). Which Stay that is follows `leadStay`: the one the
 * Resident is in, or the next to come.
 *
 * Language is the flag at the end of the bar, as in the Workspace and in the
 * Leaders portal both are drawn after; its links keep the page the Resident is
 * on (`PortalPageBar`).
 *
 * It is the Workspace's shell, deliberately. A Resident who also works for the
 * Organization should not have to learn two products, and sharing the chrome is
 * what keeps that true as both grow.
 *
 * The frame carries the Organization's brand (ADR 0046): its colour as the two
 * theme tokens it overrides, set inline on the shell, and its logo in the bar.
 * Whose brand it is follows the Stay at the head of the page, which is the one
 * the Stay page leads with; each further Stay carries its own on its section.
 * The sign-in page is outside this layout, and stays Ranza's: the Organization
 * is not known before the viewer is.
 */
export default async function PortalLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireViewer(locale);
  const root = localizeHref(locale, "stay");
  const signOut = (
    <SignOutItem
      failedLabel={t("signOutFailed")}
      label={t("signOut")}
      signInHref={localizeHref(locale, "sign-in")}
      workingLabel={t("signingOut")}
    />
  );

  const [lead, brands] = await Promise.all([leadStay(), stayBrands()]);
  const brand = lead
    ? brands.find((entry) => entry.stayId === lead.stayId)
    : undefined;
  // Nothing is offered where there is no Stay: the Resident sees the Stay's
  // empty state, never a page that would open to nothing.
  const pages = lead ? offeredPages(lead.offers) : [];

  return (
    <AppShell
      style={brandStyle(brand, locale)}
      bottomNav={
        <PortalBottomNav
          label={t("mainNavigation")}
          locale={locale}
          pages={pages}
          root={root}
        />
      }
      pageBar={
        <PortalPageBar
          account={
            <AccountMenu
              email={viewer.email}
              label={t("account")}
              locale={locale}
              name={viewer.name}
              variant="compact"
            >
              {signOut}
            </AccountMenu>
          }
          brand={
            lead && brand?.logo ? (
              <BrandLogo
                alt={brand.brandName ?? lead.propertyName}
                height={brand.logo.height}
                stayId={lead.stayId}
                version={brand.logo.hash}
                width={brand.logo.width}
              />
            ) : brand?.brandName ? (
              <span className="max-w-40 truncate text-step-0 font-semibold">
                {brand.brandName}
              </span>
            ) : undefined
          }
          locale={locale}
        />
      }
      rail={
        <PortalRail
          actions={
            <AccountMenu
              email={viewer.email}
              label={t("account")}
              locale={locale}
              name={viewer.name}
            >
              {signOut}
            </AccountMenu>
          }
          labels={{
            badge: t("portalBadge"),
            collapse: t("collapse"),
            expand: t("expand"),
            home: brand?.brandName ?? t("productName"),
            mainNavigation: t("mainNavigation"),
          }}
          locale={locale}
          pages={pages}
          root={root}
        />
      }
      skipLabel={t("skip")}
    >
      {children}
    </AppShell>
  );
}

import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { AccountMenu, AppShell } from "@ranza/ui";
import { mayDoAction } from "../../../server/permissions";
import { requireOperator } from "../../../server/viewer";
import { ConsoleLanguageSwitcher } from "./console-language-switcher";
import { ConsolePageBar } from "./console-page-bar";
import { ConsoleBottomNav, ConsoleRail } from "./console-rail";
import { SignOutItem } from "./sign-out-item";

/**
 * The signed-in shell, and the gate: `requireOperator` sends a signed-out
 * visitor to sign in, an operator without a second factor to enrol one, and a
 * person who is not an operator to the 403 screen — before any page beneath
 * runs, so no page has to remember to ask.
 *
 * Every page asks again for the operator itself, because a layout is not a
 * security boundary in Next (it does not re-render on a client navigation); the
 * server functions the pages read through check the operator on every call, and
 * so does the database.
 */
export default async function ConsoleLayout({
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
  const viewer = await requireOperator(locale);
  const root = localizeHref(locale, "overview");
  const offersSupport = mayDoAction(viewer.operator.role, "resetMfa");

  const account = (
    <AccountMenu
      email={viewer.email}
      label={t("account")}
      locale={locale}
      name={viewer.name}
    >
      <SignOutItem
        failedLabel={t("signOutFailed")}
        label={t("signOut")}
        signInHref={localizeHref(locale, "sign-in")}
        workingLabel={t("signingOut")}
      />
    </AccountMenu>
  );

  return (
    <AppShell
      bottomNav={
        <ConsoleBottomNav
          label={t("mainNavigation")}
          locale={locale}
          offersSupport={offersSupport}
          root={root}
        />
      }
      pageBar={
        <ConsolePageBar
          action={
            <>
              <ConsoleLanguageSwitcher
                label={t("languageLabel")}
                locale={locale}
              />
              <div aria-hidden="true" className="mx-1 h-6 w-px bg-border" />
              <AccountMenu
                email={viewer.email}
                label={t("account")}
                locale={locale}
                name={viewer.name}
                variant="compact"
              >
                <SignOutItem
                  failedLabel={t("signOutFailed")}
                  label={t("signOut")}
                  signInHref={localizeHref(locale, "sign-in")}
                  workingLabel={t("signingOut")}
                />
              </AccountMenu>
            </>
          }
          locale={locale}
        />
      }
      rail={
        <ConsoleRail
          actions={account}
          labels={{
            badge: t("operatorsBadge"),
            collapse: t("collapse"),
            expand: t("expand"),
            home: t("productName"),
            mainNavigation: t("mainNavigation"),
          }}
          locale={locale}
          offersSupport={offersSupport}
          root={root}
        />
      }
      skipLabel={t("skip")}
    >
      {children}
    </AppShell>
  );
}

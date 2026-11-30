import type { ReactNode } from "react";
import { Building2, LifeBuoy, ScrollText } from "lucide-react";
import type { SupportedLocale } from "@ranza/i18n";
import { LanguageSwitcher, SplitAuthLayout } from "@ranza/ui";
import { getTranslations } from "next-intl/server";

/**
 * The frame every page outside the signed-in shell is drawn in: sign-in, the
 * enrolment of a second factor, and the screens that say no. One place for the
 * wordmark, the language menu and the service row, so an operator who lands on
 * any of them is in the same product.
 *
 * Its service row names what the Control Plane has built and nothing else; the
 * row is not a place to promise.
 *
 * `languageHref` is the page's own address with `{locale}` where the language
 * goes, so choosing another language keeps the page.
 */
export async function ControlPlaneAuthFrame({
  children,
  languageHref,
  locale,
  subtitle,
  title,
}: {
  children: ReactNode;
  languageHref: string;
  locale: SupportedLocale;
  subtitle: string;
  title: string;
}) {
  const t = await getTranslations();
  const services = (
    [
      [Building2, t("serviceOrganizations")],
      [LifeBuoy, t("serviceSupport")],
      [ScrollText, t("serviceAudit")],
    ] as const
  ).map(([Icon, label]) => ({
    icon: <Icon aria-hidden="true" strokeWidth={1.25} />,
    label,
  }));

  return (
    <SplitAuthLayout
      languageSwitcher={
        <LanguageSwitcher
          currentLocale={locale}
          hrefPattern={languageHref}
          label={t("languageLabel")}
          variant="pill"
        />
      }
      productBadge={t("operatorsBadge")}
      productName={t("productName")}
      services={services}
      slogan={t("authSlogan")}
      subSlogan={t("authSubSlogan")}
      subtitle={subtitle}
      title={title}
    >
      {children}
    </SplitAuthLayout>
  );
}

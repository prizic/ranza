import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSupportedLocale } from "@ranza/i18n";
import { LanguageSwitcher, SplitAuthLayout } from "@ranza/ui";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ForgotPasswordForm } from "./forgot-password-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("forgotTitle") };
}

/**
 * Asking for a link to choose a new password (ADR 0069). Outside the workspace
 * shell for the reason the sign-in screen is: nobody is signed in, so there is
 * no Organization to draw navigation for.
 */
export default async function ForgotPasswordPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();

  return (
    <SplitAuthLayout
      languageSwitcher={
        <LanguageSwitcher
          currentLocale={locale}
          hrefPattern="/{locale}/forgot-password"
          label={t("languageLabel")}
          variant="pill"
        />
      }
      productBadge={t("workspaceBadge")}
      productName={t("productName")}
      services={[]}
      slogan={t("authSlogan")}
      subSlogan={t("authSubSlogan")}
      subtitle={t("forgotSummary")}
      title={t("forgotTitle")}
    >
      <ForgotPasswordForm locale={locale} />
    </SplitAuthLayout>
  );
}

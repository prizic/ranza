import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSupportedLocale } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PortalAuthFrame } from "../auth-frame";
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
 * Asking for a link to choose a new password (ADR 0069). The front desk, who
 * set the account up, stays on the page as the way back in for a guest whose
 * email is not the one on the account or who has none (GP-01).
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
    <PortalAuthFrame
      languageHref="/{locale}/forgot-password"
      locale={locale}
      subtitle={t("forgotSummary")}
      title={t("forgotTitle")}
    >
      <ForgotPasswordForm locale={locale} />
    </PortalAuthFrame>
  );
}

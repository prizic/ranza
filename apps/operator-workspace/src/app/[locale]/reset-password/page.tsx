import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSupportedLocale } from "@ranza/i18n";
import { LanguageSwitcher, SplitAuthLayout } from "@ranza/ui";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ResetPasswordForm } from "./reset-password-form";

/**
 * The link is a credential, so the page keeps it out of the Referer header of
 * anything it links to or loads, and out of a search index.
 */
export const metadata: Metadata = {
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/**
 * Where the link in the email lands. The token is read from the address and
 * handed to the form; the page cannot tell whether it is still good, because
 * only the attempt to use it consumes it, so an old link is learned about when
 * the password is saved and the form then says so.
 */
export default async function ResetPasswordPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const query = await searchParams;
  const rawToken = query.token;
  const token = typeof rawToken === "string" ? rawToken : "";
  const preserved = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (typeof value === "string") preserved.append(key, value);
    else if (Array.isArray(value)) {
      for (const item of value) preserved.append(key, item);
    }
  }
  const suffix = preserved.size > 0 ? `?${preserved.toString()}` : "";

  const t = await getTranslations();

  return (
    <SplitAuthLayout
      languageSwitcher={
        <LanguageSwitcher
          currentLocale={locale}
          hrefPattern={`/{locale}/reset-password${suffix}`}
          label={t("languageLabel")}
          variant="pill"
        />
      }
      productBadge={t("workspaceBadge")}
      productName={t("productName")}
      services={[]}
      slogan={t("authSlogan")}
      subSlogan={t("authSubSlogan")}
      subtitle={t("resetSummary")}
      title={t("resetTitle")}
    >
      <ResetPasswordForm locale={locale} token={token} />
    </SplitAuthLayout>
  );
}

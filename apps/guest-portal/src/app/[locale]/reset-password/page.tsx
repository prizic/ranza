import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isSupportedLocale } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PortalAuthFrame } from "../auth-frame";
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
 * Where the link in the email lands. The page cannot tell whether the token is
 * still good, because only the attempt to use it consumes it, so an old link is
 * learned about when the password is saved and the form then says so.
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
    <PortalAuthFrame
      languageHref={`/{locale}/reset-password${suffix}`}
      locale={locale}
      subtitle={t("resetSummary")}
      title={t("resetTitle")}
    >
      <ResetPasswordForm locale={locale} token={token} />
    </PortalAuthFrame>
  );
}

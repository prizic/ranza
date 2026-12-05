import Link from "next/link";
import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireEnrolingViewer } from "../../../../server/viewer";
import { ChangePasswordPanel } from "./change-password-panel";
import { TwoFactorPanel } from "./two-factor-panel";

/**
 * Security: how this account is signed in to.
 *
 * Account-level rather than Organization-level. A second factor belongs to a
 * person, not to a Property or an Entitlement, so nothing here is gated by
 * blueprint 3.5 — it is reachable by anyone who can reach the shell at all,
 * including a Staff Member who belongs to no Organization yet.
 */
export default async function SecurityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ required?: string | string[] }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireEnrolingViewer(locale);
  // Sent here by the gate, and now through it: say so, and offer the way back.
  const cameHereToEnrol = (await searchParams).required === "1";

  return (
    <>
      <p className="text-sm text-muted-foreground">{t("securitySummary")}</p>

      {viewer.mfaEnrolmentRequired ? (
        <section
          className="max-w-prose rounded-lg border border-border bg-secondary p-4 text-secondary-foreground"
          role="alert"
        >
          <h2 className="font-medium">{t("mfaRequiredTitle")}</h2>
          <p className="mt-1">{t("mfaRequiredBody")}</p>
        </section>
      ) : cameHereToEnrol && viewer.twoFactorEnabled ? (
        <p className="max-w-prose" role="status">
          <Link
            className="underline underline-offset-4"
            href={localizeHref(locale, "today")}
          >
            {t("mfaContinue")}
          </Link>
        </p>
      ) : null}

      <TwoFactorPanel enabled={viewer.twoFactorEnabled} />

      <ChangePasswordPanel />

      <p className="text-sm text-muted-foreground">{t("securityForgotten")}</p>
    </>
  );
}

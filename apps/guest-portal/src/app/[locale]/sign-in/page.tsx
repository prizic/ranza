import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { sessionViewer } from "../../../server/viewer";
import { PortalAuthFrame } from "../auth-frame";
import { SignInForm } from "./sign-in-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("signIn") };
}

/**
 * The gate. Deliberately not the Portal shell: there is no Stay and no
 * navigation yet, so showing the chrome would be showing an empty version of
 * it. It also sits outside the (portal) group, whose layout requires a viewer
 * and would otherwise redirect here in a loop.
 *
 * A password is reset by email from the link under the field (ADR 0069); the
 * line under the button names the front desk for the guest whose address is not
 * the one on the account (GP-01, PORTAL-08).
 */
export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ reset?: string | string[] }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const stay = localizeHref(locale, "stay");
  // A suspended person is signed in too, and is sent on to be told so.
  if (await sessionViewer()) redirect(stay);

  const t = await getTranslations();
  const { reset } = await searchParams;

  return (
    <PortalAuthFrame
      languageHref="/{locale}/sign-in"
      locale={locale}
      subtitle={t("signInSummary")}
      title={t("welcomeBack")}
    >
      {reset === "done" ? (
        <p
          className="mb-5 rounded-lg border border-border bg-secondary p-3 text-sm font-medium text-secondary-foreground"
          role="status"
        >
          {t("resetDone")}
        </p>
      ) : null}
      <SignInForm redirectTo={stay} />
    </PortalAuthFrame>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { buttonVariants } from "@ranza/ui";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireEnrolingOperator } from "../../../../server/viewer";
import { ControlPlaneAuthFrame } from "../../auth-frame";
import { SUBMIT } from "../../form-classes";
import { TwoFactorEnrol } from "./two-factor-enrol";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("mfaTitle") };
}

/**
 * Where an operator turns on the second factor every operator signs in with.
 *
 * Reached by the funnel's redirect from any page of the console, and drawn in
 * the sign-in frame rather than the console's shell: nothing in the shell is
 * available until this is done, so showing its navigation would be showing a
 * menu of doors that all say no. An operator who already has a factor sees that
 * it is on and the way back; there is no switch to turn it off, because the one
 * thing an operator's account may not be is single-factor.
 */
export default async function MfaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireEnrolingOperator(locale);

  return (
    <ControlPlaneAuthFrame
      languageHref="/{locale}/security/mfa"
      locale={locale}
      subtitle={
        viewer.twoFactorEnabled ? t("mfaSummary") : t("mfaRequiredBody")
      }
      title={viewer.twoFactorEnabled ? t("mfaTitle") : t("mfaRequiredTitle")}
    >
      {viewer.twoFactorEnabled ? (
        <div className="grid gap-5">
          <p className="text-sm font-medium" role="status">
            {t("mfaOn")}
          </p>
          <Link
            className={buttonVariants({ className: SUBMIT })}
            href={localizeHref(locale, "overview")}
          >
            {t("mfaContinue")}
          </Link>
        </div>
      ) : (
        <TwoFactorEnrol continueHref={localizeHref(locale, "overview")} />
      )}
    </ControlPlaneAuthFrame>
  );
}

import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { standing } from "../../../server/viewer";
import { ControlPlaneAuthFrame } from "../auth-frame";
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
 * The gate. Anybody already signed in is sent on to the overview, which is also
 * where each way of being refused is answered — a person with no second factor
 * to enrol one, a person who is not an operator to the 403 screen — so this page
 * never has to know which and cannot loop.
 */
export default async function SignInPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const overview = localizeHref(locale, "overview");
  if ((await standing()).kind !== "anonymous") redirect(overview);

  const t = await getTranslations();
  return (
    <ControlPlaneAuthFrame
      languageHref="/{locale}/sign-in"
      locale={locale}
      subtitle={t("signInSummary")}
      title={t("signInTitle")}
    >
      <SignInForm redirectTo={overview} />
    </ControlPlaneAuthFrame>
  );
}

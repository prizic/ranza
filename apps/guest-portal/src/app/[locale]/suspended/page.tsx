import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { sessionViewer } from "../../../server/viewer";
import { PortalAuthFrame } from "../auth-frame";
import { SuspendedSignOut } from "./suspended-sign-out";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("suspendedTitle") };
}

/**
 * Where a suspended Resident is held (OA-S1-24, ADR 0088). Outside the
 * (portal) group, whose layout sends a suspended person here and would
 * otherwise loop. Nobody signed in goes to sign in and an active person to
 * their stay, so only a suspended person is ever kept here.
 */
export default async function SuspendedPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const viewer = await sessionViewer();
  if (!viewer) redirect(localizeHref(locale, "sign-in"));
  if (!viewer.suspended) redirect(localizeHref(locale, "stay"));

  const t = await getTranslations();

  return (
    <PortalAuthFrame
      languageHref="/{locale}/suspended"
      locale={locale}
      subtitle={t("suspendedSummary")}
      title={t("suspendedTitle")}
    >
      <SuspendedSignOut signInHref={localizeHref(locale, "sign-in")} />
    </PortalAuthFrame>
  );
}

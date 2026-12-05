import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isSupportedLocale } from "@ranza/i18n";
import { LanguageSwitcher, SplitAuthLayout } from "@ranza/ui";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { sessionViewer } from "../../../server/viewer";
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
 * Where a suspended person is held (OA-S1-24, ADR 0088). Outside the
 * workspace shell, as sign-in is, because every page inside it sends a
 * suspended person here and the shell would draw navigation they cannot use.
 *
 * Only a suspended person is kept on it: nobody signed in goes to sign in, and
 * an active person goes to the Workspace, so a bookmark of this page after a
 * reactivation is not a dead end and nothing here can loop.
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
  if (!viewer) redirect(`/${locale}/sign-in`);
  if (!viewer.suspended) redirect(`/${locale}`);

  const t = await getTranslations();

  return (
    <SplitAuthLayout
      languageSwitcher={
        <LanguageSwitcher
          currentLocale={locale}
          hrefPattern="/{locale}/suspended"
          label={t("languageLabel")}
          variant="pill"
        />
      }
      productBadge={t("workspaceBadge")}
      productName={t("productName")}
      services={[]}
      slogan={t("authSlogan")}
      subSlogan={t("authSubSlogan")}
      subtitle={t("suspendedSummary")}
      title={t("suspendedTitle")}
    >
      <SuspendedSignOut signInHref={`/${locale}/sign-in`} />
    </SplitAuthLayout>
  );
}

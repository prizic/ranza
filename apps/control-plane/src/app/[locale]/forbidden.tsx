import { type SupportedLocale } from "@ranza/i18n";
import { getLocale, getTranslations } from "next-intl/server";
import { ControlPlaneAuthFrame } from "./auth-frame";
import { SignOutButton } from "./sign-out-button";

/**
 * What a signed-in person who is not an active operator is shown, with the 403
 * the server answers it. Not a redirect: a redirect to sign-in would loop
 * somebody whose sign-in worked, and a 404 would deny the page exists to a
 * person who already found it.
 *
 * It says what is true — the account has no access — and offers the one useful
 * thing, which is to leave and use another. It does not say which of "no user",
 * "no operator row" or "suspended" it was: that is the log's, and telling a
 * stranger apart from a suspended colleague here would help only the stranger.
 */
export default async function Forbidden() {
  const t = await getTranslations();
  const locale = (await getLocale()) as SupportedLocale;

  return (
    <ControlPlaneAuthFrame
      languageHref="/{locale}/overview"
      locale={locale}
      subtitle={t("forbiddenBody")}
      title={t("forbiddenTitle")}
    >
      <title>{`${t("forbiddenTitle")} · ${t("productName")}`}</title>
      <SignOutButton
        failedLabel={t("signOutFailed")}
        label={t("forbiddenSignOut")}
        signInHref={`/${locale}/sign-in`}
        workingLabel={t("signingOut")}
      />
    </ControlPlaneAuthFrame>
  );
}

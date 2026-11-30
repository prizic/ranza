import Link from "next/link";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import { buttonVariants } from "@ranza/ui";
import { getLocale, getTranslations } from "next-intl/server";
import { ControlPlaneAuthFrame } from "./auth-frame";
import { SUBMIT } from "./form-classes";

/**
 * An address that is nothing, in the operator's language and in the same frame
 * as the pages that lead in. Its title is set here, as an element, because Next
 * does not read a not-found page's metadata.
 */
export default async function NotFound() {
  const t = await getTranslations();
  const locale = (await getLocale()) as SupportedLocale;

  return (
    <ControlPlaneAuthFrame
      languageHref="/{locale}/overview"
      locale={locale}
      subtitle={t("notFoundBody")}
      title={t("notFoundTitle")}
    >
      <title>{`${t("notFoundTitle")} · ${t("productName")}`}</title>
      <Link
        className={buttonVariants({ className: SUBMIT })}
        href={localizeHref(locale, "overview")}
      >
        {t("goToConsole")}
      </Link>
    </ControlPlaneAuthFrame>
  );
}

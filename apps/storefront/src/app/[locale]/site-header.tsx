import { getTranslations } from "next-intl/server";
import type { SupportedLocale } from "@ranza/i18n";
import { LanguageSwitcher } from "@ranza/ui";

/**
 * The name of whoever is selling and the language menu. `name` is the brand on
 * a company's own address or a Property's page, and the product's own anywhere
 * else; `languageHref` is the page's own address with `{locale}` where the
 * language goes, so choosing another language keeps the page and its search.
 */
export async function SiteHeader({
  languageHref,
  locale,
  name,
}: {
  languageHref: string;
  locale: SupportedLocale;
  name: string;
}) {
  const t = await getTranslations();
  return (
    <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
      <p className="text-lg font-semibold tracking-tight">{name}</p>
      <LanguageSwitcher
        currentLocale={locale}
        hrefPattern={languageHref}
        label={t("languageLabel")}
      />
    </header>
  );
}

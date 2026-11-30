import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import { buttonVariants } from "@ranza/ui";

export default async function NotFound() {
  const t = await getTranslations();
  const locale = (await getLocale()) as SupportedLocale;
  return (
    <main className="mx-auto grid min-h-svh max-w-xl content-center gap-6 p-6">
      <title>{`${t("notFoundTitle")} · ${t("productName")}`}</title>
      <h1 className="text-3xl font-semibold tracking-tight">
        {t("notFoundTitle")}
      </h1>
      <p className="text-muted-foreground">{t("notFoundBody")}</p>
      <Link
        className={buttonVariants({ className: "w-fit" })}
        href={localizeHref(locale, "/")}
      >
        {t("backHome")}
      </Link>
    </main>
  );
}

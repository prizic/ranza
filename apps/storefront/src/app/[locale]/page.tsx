import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import { hostBrand } from "../../server/brand";
import {
  antiBotSiteKey,
  companyProperties,
  localizedText,
} from "../../server/pages";
import { LeadForm } from "./lead-form";
import { SiteHeader } from "./site-header";

const MODULES = [
  "reservations",
  "rooms",
  "housekeeping",
  "maintenance",
  "rates",
  "folios",
  "portal",
  "directBooking",
] as const;

/**
 * The storefront's front door, which is two different pages by address.
 *
 * On the product's own address it says what Ranza runs and takes a demo
 * request. On a company's own verified address it is that company's: its one
 * Property's page when it has exactly one, since a list of one is a click
 * nobody wanted, and its published Properties when it has several. An address
 * that is verified but sells nothing yet says so, rather than showing the
 * product's pitch under somebody else's name.
 */
export default async function StorefrontHome({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  const locale = raw as SupportedLocale;
  setRequestLocale(locale);
  const t = await getTranslations();
  const host = await hostBrand();

  if (host) return <CompanyHome locale={locale} />;
  const siteKey = antiBotSiteKey();

  return (
    <>
      <SiteHeader
        languageHref="/{locale}"
        locale={locale}
        name={t("productName")}
      />
      <main className="mx-auto grid w-full max-w-5xl gap-20 px-5 pb-24 pt-10 sm:px-8 sm:pt-20">
        <section className="grid gap-8">
          <h1 className="max-w-4xl text-5xl font-semibold leading-[1.05] tracking-tight text-balance sm:text-7xl">
            {t("landing.title")}
          </h1>
          <p className="max-w-2xl text-lg text-muted-foreground">
            {t("landing.lead")}
          </p>
          <a
            className="w-fit rounded-md bg-primary px-6 py-3 text-base font-medium text-primary-foreground"
            href="#demo"
          >
            {t("landing.cta")}
          </a>
        </section>

        <section aria-labelledby="modules" className="grid gap-6">
          <h2
            className="text-sm font-medium uppercase tracking-widest text-muted-foreground"
            id="modules"
          >
            {t("landing.modulesTitle")}
          </h2>
          <ol className="grid border-t border-border sm:grid-cols-2 sm:gap-x-12">
            {MODULES.map((key, index) => (
              <li className="grid gap-1 border-b border-border py-5" key={key}>
                <p className="font-mono text-xs text-muted-foreground">
                  {String(index + 1).padStart(2, "0")}
                </p>
                <p className="text-lg font-semibold">
                  {t(`landing.modules.${key}.name`)}
                </p>
                <p className="text-muted-foreground">
                  {t(`landing.modules.${key}.body`)}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid max-w-xl gap-6 scroll-mt-8" id="demo">
          <div className="grid gap-2">
            <h2 className="text-3xl font-semibold tracking-tight">
              {t("demo.title")}
            </h2>
            <p className="text-muted-foreground">{t("demo.lead")}</p>
          </div>
          <LeadForm antiBotSiteKey={siteKey} kind="platform_demo" slug={null} />
        </section>
      </main>
    </>
  );
}

async function CompanyHome({ locale }: { locale: SupportedLocale }) {
  const t = await getTranslations();
  const host = await hostBrand();
  const properties = await companyProperties();

  if (properties.length === 1 && properties[0]) {
    redirect(localizeHref(locale, `p/${properties[0].slug}`));
  }

  return (
    <>
      <SiteHeader
        languageHref="/{locale}"
        locale={locale}
        name={host?.brandName ?? t("productName")}
      />
      <main className="mx-auto grid w-full max-w-5xl gap-10 px-5 pb-24 pt-10 sm:px-8 sm:pt-16">
        <div className="grid gap-3">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">
            {t("company.title")}
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">
            {t("company.lead")}
          </p>
        </div>
        {properties.length === 0 ? (
          <p className="text-muted-foreground">{t("company.none")}</p>
        ) : (
          <ul className="grid border-t border-border">
            {properties.map((property) => (
              <li className="border-b border-border" key={property.slug}>
                <Link
                  className="grid gap-1 py-6 hover:bg-muted/40 focus-visible:outline-2"
                  href={localizeHref(locale, `p/${property.slug}`)}
                >
                  <span className="text-2xl font-semibold">
                    {property.propertyName}
                  </span>
                  {property.city ? (
                    <span className="text-muted-foreground">
                      {property.city}
                    </span>
                  ) : null}
                  <span className="max-w-2xl">
                    {localizedText(property.headline, locale)}
                  </span>
                  <span className="text-sm font-medium text-primary-text">
                    {t("company.view")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}

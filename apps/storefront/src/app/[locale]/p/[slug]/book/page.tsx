import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatMoney, localizeHref, type SupportedLocale } from "@ranza/i18n";
import { brandStyle } from "../../../../../server/brand";
import {
  antiBotSiteKey,
  offersFor,
  propertyPage,
  StorefrontInputError,
} from "../../../../../server/pages";
import { validDay } from "../../../../../lib/dates";
import { SiteHeader } from "../../../site-header";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = { robots: { index: false } };

type Search = { unit?: string; from?: string; to?: string; guests?: string };

/**
 * Checkout. The room and its price are read again here, from the database, and
 * never taken from the address: a link that names a unit and nights is a
 * request to look, and the price on the page is the one the database computes
 * now. A room that has gone since the search is said to be gone, with the way
 * back to the others, not a form that would fail at the end.
 */
export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale: raw, slug } = await params;
  const locale = raw as SupportedLocale;
  setRequestLocale(locale);
  const query = await searchParams;
  const page = await propertyPage(slug);
  if (!page) notFound();
  const t = await getTranslations();

  const from = validDay(query.from);
  const to = validDay(query.to);
  const guests = Math.min(
    100,
    Math.max(1, Number.parseInt(query.guests ?? "2", 10) || 2),
  );
  if (!from || !to || !query.unit) notFound();

  let offer = null;
  try {
    const offers = await offersFor({
      slug,
      startsOn: from,
      endsOn: to,
      guests,
    });
    offer = offers.find((candidate) => candidate.unitId === query.unit) ?? null;
  } catch (error: unknown) {
    if (!(error instanceof StorefrontInputError)) throw error;
  }

  const back = `${localizeHref(locale, `p/${slug}`)}?from=${from}&to=${to}&guests=${guests}`;
  const day = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));

  return (
    <div style={brandStyle(page.accentColor, page.typographyPreset, locale)}>
      <SiteHeader
        languageHref={`/{locale}/p/${slug}/book?unit=${query.unit}&from=${from}&to=${to}&guests=${guests}`}
        locale={locale}
        name={page.brandName ?? page.propertyName}
      />
      <main className="mx-auto grid w-full max-w-3xl gap-8 px-5 pb-24 pt-8 sm:px-8 sm:pt-14">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          {t("booking.title")}
        </h1>
        {offer ? (
          <>
            <dl className="grid gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-3">
              {[
                [t("booking.room"), `${page.propertyName} · ${offer.unitName}`],
                [
                  t("booking.dates"),
                  `${day(from)} – ${day(to)} (${t("property.nights", { count: offer.nights })})`,
                ],
                [
                  t("booking.price"),
                  formatMoney(offer.totalMinor, offer.currency, locale),
                ],
              ].map(([label, value]) => (
                <div className="grid gap-1 bg-background p-4" key={label}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-muted-foreground">
              {page.bookingMode === "request_only"
                ? t("property.requestOnly")
                : t("property.payAtProperty")}
            </p>
            <BookingForm
              antiBotSiteKey={antiBotSiteKey()}
              backHref={back}
              bookingMode={page.bookingMode}
              capacity={offer.capacity}
              endsOn={to}
              expectedTotalMinor={offer.totalMinor}
              guests={guests}
              slug={slug}
              startsOn={from}
              unitId={offer.unitId}
            />
          </>
        ) : (
          <div className="grid gap-4">
            <p>{t("booking.unavailable")}</p>
            <Link
              className="w-fit font-medium text-primary-text underline"
              href={back}
            >
              {t("booking.chooseAnother")}
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}

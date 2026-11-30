import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { formatMoney, localizeHref, type SupportedLocale } from "@ranza/i18n";
import { Button, Field, FormError, Input } from "@ranza/ui";
import { brandStyle } from "../../../../server/brand";
import {
  antiBotSiteKey,
  localizedText,
  offersFor,
  propertyPage,
  StorefrontInputError,
} from "../../../../server/pages";
import { addDays, todayUtc, validDay } from "../../../../lib/dates";
import { LeadForm } from "../../lead-form";
import { SiteHeader } from "../../site-header";

type Search = { from?: string; to?: string; guests?: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = await propertyPage(slug);
  if (!page) return {};
  return {
    title: page.propertyName,
    description:
      localizedText(page.headline, locale as SupportedLocale) ?? undefined,
  };
}

/** Whole nights between two valid days. */
function nightsBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * A published Property's page: what it is, a search that is the address (so a
 * result can be shared, bookmarked and reloaded), and the rooms that are free
 * with their exact price. Every room offered is one the database would book for
 * those nights; a Property that is not published, is switched off or does not
 * exist is the same not-found page, which is the only thing a stranger learns.
 *
 * A search with nothing in it opens on a sensible default — tomorrow for two
 * nights, two guests — so the commonest search is one tap.
 */
export default async function PropertyPage({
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

  const today = todayUtc();
  const asked = query.from !== undefined || query.to !== undefined;
  const from = validDay(query.from) ?? addDays(today, 1);
  const to = validDay(query.to) ?? addDays(from, 2);
  const guests = Math.min(
    100,
    Math.max(1, Number.parseInt(query.guests ?? "2", 10) || 2),
  );
  const nights = nightsBetween(from, to);

  let offers: Awaited<ReturnType<typeof offersFor>> | null = null;
  let datesRefused = false;
  if (asked) {
    if (nights < 1 || nights > 30) {
      datesRefused = true;
    } else {
      try {
        offers = await offersFor({ slug, startsOn: from, endsOn: to, guests });
      } catch (error: unknown) {
        if (!(error instanceof StorefrontInputError)) throw error;
        datesRefused = true;
      }
    }
  }

  const headline = localizedText(page.headline, locale);
  const description = localizedText(page.description, locale);
  const cancellation = localizedText(page.cancellationPolicy, locale);
  const name = page.brandName ?? page.propertyName;
  const day = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(`${value}T00:00:00Z`));

  return (
    <div style={brandStyle(page.accentColor, page.typographyPreset, locale)}>
      <SiteHeader
        languageHref={`/{locale}/p/${slug}${asked ? `?from=${from}&to=${to}&guests=${guests}` : ""}`}
        locale={locale}
        name={name}
      />
      <main className="mx-auto grid w-full max-w-5xl gap-14 px-5 pb-24 pt-8 sm:px-8 sm:pt-14">
        <section className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            {[page.propertyName, page.city].filter(Boolean).join(" · ")}
          </p>
          <h1 className="max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight text-balance sm:text-6xl">
            {headline ?? page.propertyName}
          </h1>
          {description ? (
            <p className="max-w-2xl whitespace-pre-line text-lg text-muted-foreground">
              {description}
            </p>
          ) : null}
        </section>

        <section aria-labelledby="dates" className="grid gap-5">
          <h2 className="text-2xl font-semibold" id="dates">
            {t("property.datesTitle")}
          </h2>
          <form
            className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_8rem_auto]"
            method="get"
          >
            <Field htmlFor="from" label={t("property.checkIn")}>
              <Input
                defaultValue={from}
                id="from"
                min={today}
                name="from"
                required
                type="date"
              />
            </Field>
            <Field htmlFor="to" label={t("property.checkOut")}>
              <Input
                defaultValue={to}
                id="to"
                min={addDays(from, 1)}
                name="to"
                required
                type="date"
              />
            </Field>
            <Field htmlFor="guests" label={t("property.guests")}>
              <Input
                defaultValue={guests}
                id="guests"
                inputMode="numeric"
                max={100}
                min={1}
                name="guests"
                required
                type="number"
              />
            </Field>
            <Button type="submit">{t("property.search")}</Button>
          </form>
          {datesRefused ? (
            <FormError>{t("property.datesInvalid")}</FormError>
          ) : null}
        </section>

        {offers ? (
          <section aria-labelledby="rooms" className="grid gap-5">
            <h2 className="text-2xl font-semibold" id="rooms">
              {t("property.resultsTitle", { from: day(from), to: day(to) })}
            </h2>
            {page.bookingMode === "request_only" ? (
              <p className="text-muted-foreground">
                {t("property.requestOnly")}
              </p>
            ) : null}
            {offers.length === 0 ? (
              <p className="text-muted-foreground">{t("property.noRooms")}</p>
            ) : (
              <ul className="grid border-t border-border">
                {offers.map((offer) => (
                  <li
                    className="grid gap-4 border-b border-border py-6 sm:grid-cols-[1fr_auto] sm:items-center"
                    key={offer.unitId}
                  >
                    <div className="grid gap-1">
                      <p className="text-xl font-semibold">{offer.unitName}</p>
                      <p className="text-muted-foreground">
                        {t("property.sleeps", { count: offer.capacity })}
                      </p>
                      <p className="text-muted-foreground">
                        {t("property.perNight", {
                          price: formatMoney(
                            offer.nightlyMinor,
                            offer.currency,
                            locale,
                          ),
                        })}
                      </p>
                    </div>
                    <div className="grid justify-items-start gap-2 sm:justify-items-end">
                      <p className="text-2xl font-semibold">
                        {formatMoney(offer.totalMinor, offer.currency, locale)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {t("property.nights", { count: offer.nights })}
                      </p>
                      <Link
                        className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground"
                        href={`${localizeHref(locale, `p/${slug}/book`)}?unit=${offer.unitId}&from=${from}&to=${to}&guests=${guests}`}
                      >
                        {page.bookingMode === "request_only"
                          ? t("property.selectRequest")
                          : t("property.select")}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-muted-foreground">
              {t("property.payAtProperty")}
            </p>
          </section>
        ) : null}

        <section className="grid gap-2 border-t border-border pt-8 text-muted-foreground">
          <p>{t("property.checkInFrom", { time: page.checkInTime })}</p>
          <p>{t("property.checkOutBy", { time: page.checkOutTime })}</p>
          {cancellation ? (
            <div className="mt-4 grid gap-1 text-foreground">
              <h2 className="text-lg font-semibold">
                {t("property.cancellation")}
              </h2>
              <p className="max-w-2xl whitespace-pre-line text-muted-foreground">
                {cancellation}
              </p>
            </div>
          ) : null}
        </section>

        <section className="grid max-w-xl gap-5 border-t border-border pt-8">
          <div className="grid gap-1">
            <h2 className="text-2xl font-semibold">
              {t("property.inquiryTitle")}
            </h2>
            <p className="text-muted-foreground">{t("property.inquiryLead")}</p>
          </div>
          <LeadForm
            antiBotSiteKey={antiBotSiteKey()}
            kind="property_inquiry"
            slug={slug}
          />
        </section>
      </main>
    </div>
  );
}

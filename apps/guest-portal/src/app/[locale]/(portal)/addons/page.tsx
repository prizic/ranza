import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  calendarDay,
  formatMoney,
  isSupportedLocale,
  type SupportedLocale,
} from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@ranza/ui";
import { formatDay } from "../../../../lib/format";
import {
  ADDON_NOTE_MAX,
  ADDON_QUANTITY,
  readAddonOffers,
  readAddonOrders,
} from "../../../../server/addons";
import { leadStay, requireViewer } from "../../../../server/viewer";
import { RequestForm } from "./request-form";
import { WithdrawButton } from "./withdraw-button";

/**
 * The add-ons the Property sells to this Stay, and what the Resident has asked
 * for and how each stands (blueprint 5.18, ADR 0085).
 *
 * An add-on is charged to the Resident's Folio only when the desk accepts it, so
 * a request is "asked for" until then and is withdrawn here without cost. The
 * price is the Property's; the total shown is the price times the quantity, the
 * amount the desk would charge. What the desk wrote is never returned.
 *
 * A Property that sells none has no page: the rail does not offer it and a direct
 * address is not found.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("pages.addons") };
}

/** The reader's language, then English, then Turkish: an add-on may be written in only some. */
function wordsIn(
  locale: SupportedLocale,
  words: { tr: string | null; en: string | null; ar: string | null },
): string {
  return words[locale] ?? words.en ?? words.tr ?? words.ar ?? "";
}

const ORDER_STATUSES: ReadonlySet<string> = new Set([
  "requested",
  "approved",
  "fulfilled",
  "declined",
  "cancelled",
]);

export default async function AddonsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireViewer(locale);
  const stay = await leadStay();
  if (!stay) notFound();
  const offers = await readAddonOffers(viewer.userId, stay.stayId);
  if (offers.length === 0) notFound();
  const orders = await readAddonOrders(viewer, stay.stayId);

  const money = (minor: number, currency: string) =>
    formatMoney(minor, currency, locale);

  return (
    <div className="grid gap-16 pb-6 lg:grid-cols-2 lg:gap-12">
      <section aria-labelledby="addons-heading" className="scroll-mt-6">
        <h2 className="text-step-2 font-light" id="addons-heading">
          {t("addons.heading")}
        </h2>
        <p className="mt-1 mb-6 max-w-prose text-muted-foreground">
          {t("addons.intro")}
        </p>
        <ul className="m-0 grid list-none gap-10 p-0">
          {offers.map((offer) => {
            const description = wordsIn(locale, {
              tr: offer.descriptionTr,
              en: offer.descriptionEn,
              ar: offer.descriptionAr,
            });
            return (
              <li className="border-t border-border pt-4" key={offer.offerId}>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="text-step-1 font-normal">
                    {wordsIn(locale, {
                      tr: offer.titleTr,
                      en: offer.titleEn,
                      ar: offer.titleAr,
                    })}
                  </h3>
                  <p className="shrink-0 text-step-0 tabular-nums">
                    {money(offer.priceMinor, offer.currency)}
                  </p>
                </div>
                {description ? (
                  <p className="mt-1 max-w-prose text-muted-foreground">
                    {description}
                  </p>
                ) : null}
                <RequestForm
                  idPrefix={`addon-${offer.offerId}`}
                  locale={locale}
                  maxQuantity={ADDON_QUANTITY.max}
                  minQuantity={ADDON_QUANTITY.min}
                  noteMax={ADDON_NOTE_MAX}
                  offerId={offer.offerId}
                  priceLabel={(minor) => money(minor, offer.currency)}
                  stayId={stay.stayId}
                  totalLabel={t("addons.total")}
                  unitMinor={offer.priceMinor}
                />
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="orders-heading" className="scroll-mt-6">
        <h2 className="text-step-2 font-light" id="orders-heading">
          {t("addons.ordersHeading")}
        </h2>
        {orders.length === 0 ? (
          <EmptyState
            className="mt-4"
            description={t("addons.empty.description")}
            title={t("addons.empty.title")}
          />
        ) : (
          <ol className="m-0 mt-4 list-none border-t border-border p-0">
            {orders.map((order) => {
              const status = ORDER_STATUSES.has(order.status)
                ? order.status
                : "requested";
              return (
                <li className="border-b border-border py-4" key={order.orderId}>
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="text-step-0 font-medium">
                      {t("addons.line", {
                        quantity: order.quantity,
                        title: wordsIn(locale, {
                          tr: order.titleTr,
                          en: order.titleEn,
                          ar: order.titleAr,
                        }),
                      })}
                    </p>
                    <p className="shrink-0 text-step-0 tabular-nums">
                      {money(order.totalMinor, order.currency)}
                    </p>
                  </div>
                  <p className="mt-2 text-step--1 text-muted-foreground">
                    <span
                      className={
                        status === "requested" || status === "approved"
                          ? "font-medium text-foreground"
                          : ""
                      }
                    >
                      {t(`addons.status.${status}`)}
                    </span>
                    {" · "}
                    {t("requests.sentOn", {
                      date: formatDay(
                        calendarDay(stay.timezone, order.createdAt),
                        locale,
                      ),
                    })}
                  </p>
                  {status === "requested" ? (
                    <div className="mt-3">
                      <WithdrawButton
                        locale={locale}
                        orderId={order.orderId}
                        stayId={stay.stayId}
                      />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

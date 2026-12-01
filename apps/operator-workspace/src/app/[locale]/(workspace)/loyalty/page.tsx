import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { LoyaltyView } from "../../../../features/loyalty/components/loyalty-view";
import { gateOf } from "../../../../lib/screens";
import { propertyCurrency } from "../../../../server/accounting";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  BALANCES_PAGE_SIZE,
  LEDGER_PAGE_SIZE,
  ORDERS_PAGE_SIZE,
  guestLedger,
  loyaltyScreen,
} from "../../../../server/loyalty";
import {
  permittedProperties,
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

const SEGMENT = "loyalty";
/** The module refuses a longer search, so a longer one in the address is cut. */
const SEARCH_MAX = 80;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Loyalty and add-ons (blueprint 5.12 and 5.18, ADR 0085): the points a Guest
 * holds, the tiers they reach, and the add-ons offered to and ordered by a Stay.
 *
 * Tiers and balances belong to the Organization; offers and orders belong to
 * one Property, so only the chosen Property's are shown and changed here. A
 * save addresses an offer by its code at the Property in the address, and an
 * offer of another Property listed here would be copied rather than changed.
 */
export default async function LoyaltyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const raw = await searchParams;
  const gate = gateOf(SEGMENT);
  const route = localizeHref(locale, SEGMENT);
  const properties = await screenProperties(gate);
  const property = await frontDeskProperty(properties, raw, route);

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(gate, one(raw.property))}
        locale={locale}
      />
    );
  }

  const managing = await permittedProperties("loyalty.manage");
  const query = (one(raw.q) ?? "").trim().slice(0, SEARCH_MAX);
  const requestedGuest = one(raw.guest);
  const guestId =
    requestedGuest !== undefined && UUID.test(requestedGuest)
      ? requestedGuest.toLowerCase()
      : null;

  const [screen, ledger, currencyHint] = await Promise.all([
    loyaltyScreen(property.organizationId, query === "" ? null : query),
    guestId ? guestLedger(guestId) : Promise.resolve([]),
    propertyCurrency(property.propertyId),
  ]);
  const here = (row: { propertyId: string }) =>
    row.propertyId === property.propertyId;
  const data = {
    ...screen,
    offers: screen.offers.filter(here),
    orders: screen.orders.filter(here),
  };
  const row = guestId
    ? data.balances.find((balance) => balance.guestId === guestId)
    : undefined;

  return (
    <LoyaltyView
      chosenGuest={
        guestId
          ? {
              guestId,
              fullName: row?.fullName ?? null,
              balance: row?.balance ?? null,
            }
          : null
      }
      currencyHint={currencyHint}
      data={data}
      ledger={ledger}
      capped={{
        balances: screen.balances.length >= BALANCES_PAGE_SIZE,
        ledger: ledger.length >= LEDGER_PAGE_SIZE,
        orders: screen.orders.length >= ORDERS_PAGE_SIZE,
      }}
      locale={locale}
      mayManage={managing.some(
        (candidate) => candidate.propertyId === property.propertyId,
      )}
      propertyId={property.propertyId}
      query={query}
      route={route}
    />
  );
}

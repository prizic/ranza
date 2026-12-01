import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { FoodAndBeverageView } from "../../../../features/food-and-beverage/components/food-and-beverage-view";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  foodAndBeverageViewData,
  readFnbQuery,
} from "../../../../server/food-and-beverage-data";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

const SEGMENT = "food-and-beverage";

/**
 * Food and beverage (blueprint 5.6, ADR 0077): orders at the till, the
 * kitchen's tickets, what each outlet sells and what it draws from stock, and
 * the meal plans of the Guests in house.
 *
 * Gated like every built screen: the Organization must be entitled to it, the
 * Property must have the capability, and the viewer must hold one of the five
 * `fnb.*` permissions there. A viewer who fails any of them sees the reason;
 * the database decides the rest, so a read the gate let through still returns
 * nothing a role may not see.
 */
export default async function FoodAndBeveragePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    property?: string;
    tab?: string;
    order?: string;
    outlet?: string;
  }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const search = await searchParams;
  const property = await frontDeskProperty(
    await screenProperties(gateOf(SEGMENT)),
    search,
    localizeHref(locale, SEGMENT),
  );
  const data = property
    ? await foodAndBeverageViewData(property.propertyId, readFnbQuery(search))
    : null;

  if (!property || !data) {
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf(SEGMENT), search.property)}
        locale={locale}
      />
    );
  }

  return <FoodAndBeverageView data={data} locale={locale} />;
}

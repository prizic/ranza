import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { ProcurementScreen } from "../../../../features/procurement/components/procurement-screen";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  PROCUREMENT_FIELD_LIMITS,
  procurementScreen,
  readProcurementQuery,
} from "../../../../server/procurement-screen";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

/**
 * Procurement (RANZ-3C, blueprint 5.8): what a Property buys, what arrives, and
 * whether the supplier's invoice agrees with both, in five tabs.
 *
 * Gated like every built screen: the Organization must be entitled to
 * procurement, the Property must have the capability, and the viewer must hold
 * one of the four procurement permissions there. A viewer who fails any of them
 * sees the reason; the database decides the rest, so a read the gate let
 * through still returns nothing a role may not see.
 */
export default async function ProcurementPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    property?: string;
    tab?: string;
    status?: string;
  }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const search = await searchParams;
  const property = await frontDeskProperty(
    await screenProperties(gateOf("procurement")),
    search,
    localizeHref(locale, "procurement"),
  );

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf("procurement"), search.property)}
        locale={locale}
      />
    );
  }

  const query = readProcurementQuery(search);
  const data = await procurementScreen(
    {
      organizationId: property.organizationId,
      propertyId: property.propertyId,
    },
    query,
  );

  return (
    <ProcurementScreen
      data={data}
      limits={PROCUREMENT_FIELD_LIMITS}
      locale={locale}
      organizationId={property.organizationId}
      propertyId={property.propertyId}
      propertyName={property.propertyName}
      query={query}
      timeZone={property.timezone}
    />
  );
}

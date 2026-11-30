import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { InventoryScreen } from "../../../../features/inventory/components/inventory-screen";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  INVENTORY_FIELD_LIMITS,
  inventoryScreen,
  readInventoryQuery,
} from "../../../../server/inventory-screen";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

/**
 * Inventory (RANZ-3B, blueprint 5.7): what a Property holds, where it is, what
 * it is worth, and every change to it, in four tabs.
 *
 * Gated like every built screen: the Organization must be entitled to
 * inventory, the Property must have the capability, and the viewer must hold
 * one of the three inventory permissions there. A viewer who fails any of them
 * sees the reason; the database decides the rest, so a read the gate let
 * through still returns nothing a role may not see.
 */
export default async function InventoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    property?: string;
    tab?: string;
    low?: string;
    location?: string;
    item?: string;
    type?: string;
    cursor?: string;
    count?: string;
  }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const search = await searchParams;
  const property = await frontDeskProperty(
    await screenProperties(gateOf("inventory")),
    search,
    localizeHref(locale, "inventory"),
  );

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf("inventory"), search.property)}
        locale={locale}
      />
    );
  }

  const query = readInventoryQuery(search);
  const data = await inventoryScreen(
    {
      organizationId: property.organizationId,
      propertyId: property.propertyId,
    },
    query,
  );

  return (
    <InventoryScreen
      data={data}
      limits={INVENTORY_FIELD_LIMITS}
      locale={locale}
      organizationId={property.organizationId}
      propertyId={property.propertyId}
      propertyName={property.propertyName}
      query={query}
      timeZone={property.timezone}
    />
  );
}

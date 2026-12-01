import { notFound } from "next/navigation";
import { calendarDay, isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { ResourcesView } from "../../../../features/resources/components/resources-view";
import { gateOf } from "../../../../lib/screens";
import { propertyCurrency } from "../../../../server/accounting";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  BOOKINGS_AHEAD_DAYS,
  resourcesScreen,
} from "../../../../server/resources";
import {
  permittedProperties,
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

const SEGMENT = "resources";

/**
 * Bookable resources (blueprint 5.19, ADR 0085): meeting rooms, parking,
 * cabanas and equipment, booked by the hour. They are not rooms.
 *
 * Resources are read for the Organization, but a save and a booking address
 * a resource at the Property in the address, so only that Property's are shown.
 */
export default async function ResourcesPage({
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
    const requested = raw.property;
    return (
      <ScreenDenied
        denial={await whyDenied(
          gate,
          Array.isArray(requested) ? requested[0] : requested,
        )}
        locale={locale}
      />
    );
  }

  const [screen, managing, booking, currencyHint] = await Promise.all([
    resourcesScreen(property.organizationId),
    permittedProperties("resources.manage"),
    permittedProperties("resources.book"),
    propertyCurrency(property.propertyId),
  ]);
  const here = (row: { propertyId: string }) =>
    row.propertyId === property.propertyId;
  const holdsHere = (list: readonly { propertyId: string }[]) =>
    list.some(here);

  return (
    <ResourcesView
      aheadDays={BOOKINGS_AHEAD_DAYS}
      currencyHint={currencyHint}
      data={{
        resources: screen.resources.filter(here),
        bookings: screen.bookings.filter(here),
        stays: screen.stays.filter(here),
      }}
      locale={locale}
      mayBook={holdsHere(booking)}
      mayManage={holdsHere(managing)}
      propertyId={property.propertyId}
      timeZone={property.timezone}
      today={calendarDay(property.timezone)}
    />
  );
}

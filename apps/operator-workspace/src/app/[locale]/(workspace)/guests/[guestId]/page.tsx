import { notFound } from "next/navigation";
import {
  isSupportedLocale,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { crmHref } from "../../../../../features/crm/query";
import { gateOf } from "../../../../../lib/screens";
import { ScreenDenied } from "../../screen-denied";
import { GuestProfileView } from "../../../../../features/guests/components/guest-profile-view";
import { frontDeskProperty } from "../../../../../server/front-desk";
import { guestAccess, guestProfile } from "../../../../../server/guest-360";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../../server/viewer";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * One Guest, read as a whole (blueprint 18.7, ADR 0071): who they are, what
 * they have been booked into, owed and asked for, what the desk has written
 * about them, and where they stand under KVKK.
 *
 * What is shown is what the policies let the viewer read; a Guest out of reach
 * and one that never existed are the same page, which is not found.
 */
export default async function GuestPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; guestId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, guestId } = await params;
  if (!isSupportedLocale(locale) || !UUID.test(guestId)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const search = await searchParams;
  const properties = await screenProperties(gateOf("guests"));
  const property = await frontDeskProperty(
    properties,
    search,
    localizeHref(locale, `guests/${guestId}`),
  );
  if (!property) {
    const requested = Array.isArray(search.property)
      ? search.property[0]
      : search.property;
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf("guests"), requested)}
        locale={locale}
      />
    );
  }

  const [read, access, crmProperties] = await Promise.all([
    guestProfile(guestId),
    guestAccess(property.propertyId),
    screenProperties(gateOf("crm")),
  ]);
  if (!read) notFound();

  return (
    <GuestProfileView
      access={access}
      consentLogHref={
        crmProperties.some(
          (candidate) => candidate.propertyId === property.propertyId,
        )
          ? crmHref(localizeHref(locale, "crm"), property.propertyId, {
              tab: "consent",
              guest: guestId,
            })
          : null
      }
      history={read.history}
      locale={locale as SupportedLocale}
      notes={read.notes}
      privacy={read.privacy}
      profile={read.profile}
      propertyId={property.propertyId}
      timeZone={property.timezone}
    />
  );
}

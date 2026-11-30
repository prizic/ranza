import { SavedViewsBar } from "../../../../features/command-palette/saved-views-bar";
import { savedViews } from "../../../../server/saved-views";
import { notFound } from "next/navigation";
import {
  isSupportedLocale,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import type { GuestDirectoryStatus } from "@ranza/guests";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { ScreenDenied } from "../screen-denied";
import { GuestDirectoryView } from "../../../../features/guests/components/guest-directory-view";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  guestAccess,
  guestDirectory,
  guestDuplicates,
} from "../../../../server/guest-360";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";

const STATUSES: readonly GuestDirectoryStatus[] = [
  "all",
  "active",
  "legal_hold",
  "anonymized",
];

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/**
 * Guests: the directory of everyone the Organization has served (blueprint
 * 18.7, ADR 0071).
 *
 * The search is the database's: the page passes what was typed and the status
 * filter, and the policies choose the rows. A Staff Member who reaches the
 * front desk opens it; each command on a profile asks its own permission.
 */
export default async function GuestsPage({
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

  const search = await searchParams;
  const properties = await screenProperties(gateOf("guests"));
  const property = await frontDeskProperty(
    properties,
    search,
    localizeHref(locale, "guests"),
  );
  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(gateOf("guests"), first(search.property))}
        locale={locale}
      />
    );
  }

  const text = first(search.q).trim().slice(0, 120);
  const requested = first(search.status);
  const status = STATUSES.find((candidate) => candidate === requested) ?? "all";

  const [page, duplicates, access] = await Promise.all([
    guestDirectory({ organizationId: property.organizationId, text, status }),
    guestDuplicates(property.organizationId),
    guestAccess(property.propertyId),
  ]);

  return (
    <>
      <div className="mb-3">
        <SavedViewsBar
          locale={locale}
          propertyId={property.propertyId}
          screen="guests"
          views={await savedViews(property.propertyId, "guests")}
        />
      </div>
      <GuestDirectoryView
        access={access}
        duplicates={duplicates}
        locale={locale as SupportedLocale}
        page={page}
        propertyId={property.propertyId}
        status={status}
        text={text}
      />
    </>
  );
}

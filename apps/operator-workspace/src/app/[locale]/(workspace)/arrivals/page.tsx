import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { Button } from "@ranza/ui";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LiveArrivals } from "../../../../features/front-office/components/live-arrivals";
import { frontOfficeKeys } from "../../../../features/front-office/query-keys";
import { Hydrated, requestQueryClient } from "../../../providers/hydrate";
import {
  arrivals,
  earlyArrivals,
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";
import { gateOf } from "../../../../lib/screens";
import {
  frontDeskProperty,
  frontDeskReach,
} from "../../../../server/front-desk";
import { holdsAt, screenLinks } from "../../../../server/screen-links";
import { parseArrivalFilter } from "../../../../features/today/views";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: `${t("navigation.arrivals")} · ${t("productName")}` };
}

/**
 * Arrivals: who is expected today at one Property, and the one action worth
 * taking on them.
 *
 * Its own route rather than a tab beside departures. They are two jobs done at
 * different times of day, and a tab is a worse link — it cannot be bookmarked,
 * sent to a colleague, or opened in a second window beside the other one.
 *
 * The list is not filtered again here. The policies and the capability gate
 * decided it, and a second application-side check would be the weaker of the
 * two while inviting somebody to trust it instead of the database.
 *
 * The one screen in the product that polls. It is read on a tablet at the desk
 * for a whole shift while other people change what it shows, which is the case
 * ADR 0019 allows a client cache for — and the reason the rows are prefetched
 * here rather than fetched after paint: a front desk should not watch a
 * spinner for data the server already had.
 */
export default async function ArrivalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ property?: string; show?: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireViewer(locale);
  const search = await searchParams;
  const properties = await screenProperties(gateOf("arrivals"));
  const property = await frontDeskProperty(
    properties,
    search,
    localizeHref(locale, "arrivals"),
  );

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(
          gateOf("arrivals"),
          (await searchParams).property,
        )}
        locale={locale}
      />
    );
  }

  // Every cache key in the feature starts with these three. They come from the
  // server, where they were decided, rather than from anything the browser
  // could name.
  const scope = {
    organizationId: property.organizationId,
    propertyId: property.propertyId,
    userId: viewer.userId,
  };

  // Created here, inside the request. A client held at module scope on the
  // server is shared by every concurrent request, which is one tenant's rows
  // dehydrated into another tenant's HTML.
  const client = requestQueryClient();
  await client.prefetchQuery({
    queryKey: frontOfficeKeys.arrivals(scope),
    queryFn: () => arrivals(property.propertyId, { withMissed: true }),
  });

  await client.prefetchQuery({
    queryKey: frontOfficeKeys.earlyArrivals(scope),
    queryFn: () => earlyArrivals(property.propertyId),
  });

  const [reach, links, mayBook] = await Promise.all([
    frontDeskReach(property.propertyId),
    screenLinks(locale, property.propertyId, ["reservations"]),
    holdsAt("front_desk.book", property.propertyId),
  ]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {t("arrivalsAt")} {property.propertyName}
        </p>
        {/* A walk-in is booked on Reservations and checked in here: the entry
            point is on this page so nobody has to know that (CI-S1-08). Offered
            only to a viewer who may book and open Reservations: a Check in
            permission alone opens this page and not the booking form, and the
            link would end on a list with no form and no word about why (audit
            2026-11-07, D-03). */}
        {mayBook && links.reservations ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`${links.reservations}&new=1`} prefetch={false}>
              {t("newBooking")}
            </Link>
          </Button>
        ) : null}
      </div>
      <Hydrated client={client}>
        <LiveArrivals
          reach={reach}
          allHref={`${localizeHref(locale, "arrivals")}?property=${property.propertyId}`}
          filter={parseArrivalFilter(search.show)}
          locale={locale}
          scope={scope}
          timeZone={property.timezone}
        />
      </Hydrated>
    </>
  );
}

import "server-only";
import { isSupportedLocale, type SupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import { screenLinks } from "./screen-links";
import { currentViewer } from "./viewer";

/**
 * That a Resident's booking has a payment plan, said when its departure is
 * being changed (PP-DEF-03).
 *
 * Changing the end of a term moves what the plan should add up to, and an
 * instalment due after a shortened term is only withdrawn at check-out, so the
 * dialog points at the plan while it is open. It is advice and never a gate:
 * a failure here is recorded and answered as "no notice", so the change itself
 * is never held up by it. `reviewHref` is the booking opened on Reservations,
 * and null where the viewer cannot open that screen at this Property, because
 * a link to a screen they cannot open ends in a refusal.
 */
export interface DeparturePlanNotice {
  reviewHref: string | null;
}

export async function departurePlanNotice(
  stayId: string,
  rawLocale: string,
): Promise<DeparturePlanNotice | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  try {
    const found = await getComposition().paymentPlans.planOfStay(
      viewer.userId,
      stayId,
    );
    if (!found) return null;
    const locale: SupportedLocale = isSupportedLocale(rawLocale)
      ? rawLocale
      : "en";
    const links = await screenLinks(locale, found.propertyId, ["reservations"]);
    return {
      reviewHref: links.reservations
        ? `${links.reservations}&open=${found.reservationId}`
        : null,
    };
  } catch (error: unknown) {
    console.error("departure_change.plan_notice_failed", {
      stayId,
      userId: viewer.userId,
      error,
    });
    return null;
  }
}

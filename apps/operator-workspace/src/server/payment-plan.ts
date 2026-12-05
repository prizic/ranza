import "server-only";
import { REVISE_PLAN_PERMISSION, type PaymentPlan } from "@ranza/payment-plans";
import { gateOf } from "../lib/screens";
import { getComposition } from "./composition";
import { holdsAt, opensAt } from "./screen-links";
import { bookableUnits, currentViewer, screenProperties } from "./viewer";

/**
 * What the booking's payment plan section needs, read when the desk opens the
 * booking (PP-S3-01, PP-S3-02), so the Reservations list never carries it.
 *
 * `plan` is the schedule with where each instalment stands, or null for none
 * and for one out of the viewer's reach. `offer` is the currency a plan would
 * be made in, null when this viewer is not offered one here. `nightlyRateMinor`
 * is the price list's night for the booking's Unit, which a plan made later is
 * prefilled from; null when it has none. `mayRevise` is whether the viewer may
 * replace the instalments not yet charged: Finance's, because a revision
 * schedules charges to somebody's bill and the front desk that makes the plan
 * holds none (PP-S3-04).
 */
export interface PaymentPlanView {
  plan: PaymentPlan | null;
  offer: { currency: string } | null;
  nightlyRateMinor: number | null;
  mayRevise: boolean;
}

export async function paymentPlanView(
  reservationId: string,
  propertyId: string,
  unitId: string,
): Promise<PaymentPlanView | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const { paymentPlans } = getComposition();
  const [plan, offer, units, financeReach, mayPostCharge] = await Promise.all([
    paymentPlans.readPaymentPlan(viewer.userId, reservationId),
    paymentPlans.planOffer(viewer.userId, propertyId),
    bookableUnits(propertyId),
    screenProperties(gateOf("finance")),
    holdsAt(REVISE_PLAN_PERMISSION, propertyId),
  ]);
  const unit = units.find((candidate) => candidate.unitId === unitId);
  // A rate in another currency would put the wrong figure under the plan's.
  const nightlyRateMinor =
    offer !== null && unit?.rateCurrency === offer.currency
      ? (unit.nightlyRateMinor ?? null)
      : null;
  const mayRevise =
    plan !== null && mayPostCharge && opensAt(financeReach, propertyId);
  return { plan, offer, nightlyRateMinor, mayRevise };
}

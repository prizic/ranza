import "server-only";
import { cache } from "react";
import type { ResidentOffer, ResidentOrder } from "@ranza/loyalty";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import { describeFailure } from "./self-service";
import type { Viewer } from "./viewer";

/**
 * The add-ons a Resident may ask for and what they have asked for (blueprint
 * 5.18, ADR 0085).
 *
 * The database says what is on sale to this Stay: an add-on that is switched
 * off, a Property that does not sell them and a Stay that is not the Resident's
 * all read as nothing. So "no add-ons" is not an error and the page is simply
 * not offered.
 */

export type { ResidentOffer, ResidentOrder };

export const ADDON_QUANTITY = { min: 1, max: 20 } as const;
export const ADDON_NOTE_MAX = 200;

const loyalty = () => getComposition().loyalty;

/**
 * Offered add-ons, or none. A failure of the read is recorded and answered as
 * none, so a fault in add-ons never takes the Resident's rail or Stay page with
 * it.
 */
export const readAddonOffers = cache(
  async (userId: string, stayId: string): Promise<readonly ResidentOffer[]> => {
    try {
      return await loyalty().residentOffers(userId, stayId);
    } catch (error: unknown) {
      telemetry().logger.error("portal.read_failed", {
        operation: "addons.offers",
        meta: describeFailure(error),
      });
      return [];
    }
  },
);

export async function readAddonOrders(
  viewer: Viewer,
  stayId: string,
): Promise<readonly ResidentOrder[]> {
  return loyalty().residentOrders(viewer.userId, stayId);
}

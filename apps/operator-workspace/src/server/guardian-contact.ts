"use server";

import { revalidatePath } from "next/cache";
import { getComposition } from "./composition";
import { runDesk } from "./desk-command";
import type { DeskOutcome } from "./desk-outcome";

/**
 * Whether a booking's guardian is written to (RANZ-112). The module records
 * the change and says who made it; the policies decide who may, and a refusal
 * is `refused` and nothing was saved.
 */
export async function setGuardianAlerts(input: {
  locale: string;
  reservationId: string;
  alerts: boolean;
}): Promise<DeskOutcome> {
  return runDesk(
    "guardian_alerts.set",
    { locale: input.locale, ids: [input.reservationId] },
    async (userId) => {
      await getComposition().reservations.changeGuardianContact(
        userId,
        input.reservationId,
        input.alerts,
      );
    },
    () => revalidatePath(`/${input.locale}/reservations`),
  );
}

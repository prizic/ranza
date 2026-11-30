import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import { publishWithin } from "@ranza/platform-outbox";
import type { ReservationsDeps } from "./ports";

/**
 * Taking a check-out back (CO-DIFF-06, ADR 0068).
 *
 * The database does the work and decides it: `app.reverse_check_out()` asks the
 * five gates and `front_desk.reverse_check_out`, refuses what it must, and moves
 * the Stay, its Reservation and the Folio the check-out closed in one statement
 * sequence. This module's part is the two records a command leaves — the audit
 * entry that says who and why, and the event the rest of the product hears —
 * written in the same transaction, so a reversal nobody recorded cannot exist.
 */

/** The reason is the audit record's own, and so has its bounds. */
export const CHECK_OUT_REVERSAL_REASON = { min: 3, max: 2000 } as const;

/** Why a check-out stayed as it was. Each is something the desk can act on, or not. */
export type CheckOutReversalRefusal =
  /** Out of reach, not permitted, or never happened: one answer, on purpose. */
  | "not_permitted"
  /** The Guest is already back in house, or never left. */
  | "not_departed"
  /** The day the Guest left on has been closed (ADR 0034). */
  | "day_closed"
  /** Somebody else is in the room now, or it is promised to a booking. */
  | "unit_taken"
  /** Finance closed the Folio after the check-out, so it is not this reversal's to open. */
  | "folio_closed_since"
  /** The reason is not between its bounds. */
  | "reason";

/** A check-out that could not be reversed. */
export class CheckOutReversalError extends Error {
  constructor(
    message: string,
    readonly reason: CheckOutReversalRefusal = "not_permitted",
  ) {
    super(message);
    this.name = "CheckOutReversalError";
  }
}

/** What a reversal put back. */
export interface CheckOutReversed {
  stayId: string;
  reservationId: string | null;
  /** The day the Guest is due out again: the planned one, not the one they left on. */
  restoredEndsOn: string;
  /** Whether the Folio the check-out closed is open again. */
  folioReopened: boolean;
}

interface ReversedRow {
  reservationId: string | null;
  organizationId: string;
  propertyId: string;
  unitId: string;
  folioId: string | null;
  folioReopened: boolean;
  departedOn: string;
  restoredEndsOn: string;
}

/** The SQLSTATEs `app.reverse_check_out()` raises, and what each means to a desk. */
const BY_CODE: readonly (readonly [string, CheckOutReversalRefusal])[] = [
  ["RZU01", "reason"],
  ["RZU02", "unit_taken"],
  ["55006", "unit_taken"],
  ["23P01", "unit_taken"],
  ["23505", "unit_taken"],
  ["RZU03", "folio_closed_since"],
  ["RZU04", "not_departed"],
  ["RZ001", "day_closed"],
  ["42501", "not_permitted"],
];

/**
 * By code, from the driver's own field when it has one and from the message
 * when it does not, as the other commands read theirs.
 */
function refusalOf(error: unknown): CheckOutReversalRefusal | null {
  if (typeof error !== "object" || error === null) return null;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  for (const [code, refusal] of BY_CODE) {
    if (
      meta?.driverAdapterError?.cause?.code === code ||
      (typeof message === "string" && message.includes(code))
    ) {
      return refusal;
    }
  }
  return null;
}

export function createCheckOutReversal(deps: ReservationsDeps) {
  /**
   * Reverses a check-out, with the reason the audit record will carry.
   *
   * Nothing here asks whether the actor may. A caller the database refuses —
   * for any of the five gates, a missing permission, a Stay out of reach — gets
   * `not_permitted`, the same as for a Stay that does not exist.
   */
  async function reverseCheckOut(
    userId: string,
    stayId: string,
    reason: string,
  ): Promise<CheckOutReversed> {
    const explanation = reason.trim();
    if (
      explanation.length < CHECK_OUT_REVERSAL_REASON.min ||
      explanation.length > CHECK_OUT_REVERSAL_REASON.max
    ) {
      throw new CheckOutReversalError(
        `a reason must be between ${CHECK_OUT_REVERSAL_REASON.min} and ${CHECK_OUT_REVERSAL_REASON.max} characters`,
        "reason",
      );
    }

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let reversed: ReversedRow | undefined;
      try {
        [reversed] = await tx.$queryRaw<ReversedRow[]>`
          select out_reservation_id                         as "reservationId",
                 out_organization_id                        as "organizationId",
                 out_property_id                            as "propertyId",
                 out_unit_id                                as "unitId",
                 out_folio_id                               as "folioId",
                 out_folio_reopened                         as "folioReopened",
                 to_char(out_departed_on, 'YYYY-MM-DD')     as "departedOn",
                 to_char(out_restored_ends_on, 'YYYY-MM-DD') as "restoredEndsOn"
            from app.reverse_check_out(${stayId}::uuid, ${explanation})
        `;
      } catch (error: unknown) {
        const refusal = refusalOf(error);
        // Anything the database did not raise on purpose is a defect and
        // travels on as itself, not as a refusal somebody is told to accept.
        if (refusal === null) throw error;
        throw new CheckOutReversalError(
          "that check-out cannot be reversed",
          refusal,
        );
      }
      if (!reversed) {
        throw new CheckOutReversalError("that check-out cannot be reversed");
      }

      // The same transaction, as the check-out's own event is: a consumer of
      // `stay.checked_out` that never hears this would act on a departure that
      // was taken back.
      await publishWithin(tx, {
        organizationId: reversed.organizationId,
        eventType: "stay.check_out_reversed",
        payload: {
          stayId,
          reservationId: reversed.reservationId,
          accommodationUnitId: reversed.unitId,
          folioId: reversed.folioId,
          folioReopened: reversed.folioReopened,
          restoredEndsOn: reversed.restoredEndsOn,
        },
      });

      await recordWithin(tx, {
        organizationId: reversed.organizationId,
        locationId: reversed.propertyId,
        actorId: userId,
        action: "stay.check_out_reversed",
        subjectType: "stay",
        subjectId: stayId,
        reason: explanation,
        context: {
          accommodationUnitId: reversed.unitId,
          reservationId: reversed.reservationId,
          folioId: reversed.folioId,
          folioReopened: reversed.folioReopened,
          // The day they had left on, and the day they are due out again.
          endsOn: reversed.restoredEndsOn,
          fromEndsOn: reversed.departedOn,
        },
      });

      // A Folio opening again is its own fact, found on the Folio's own trail:
      // somebody reading it later sees that it was closed and is not.
      if (reversed.folioReopened && reversed.folioId) {
        await recordWithin(tx, {
          organizationId: reversed.organizationId,
          locationId: reversed.propertyId,
          actorId: userId,
          action: "folio.reopened",
          subjectType: "folio",
          subjectId: reversed.folioId,
          reason: explanation,
          context: { stayId },
        });
      }

      return {
        stayId,
        reservationId: reversed.reservationId,
        restoredEndsOn: reversed.restoredEndsOn,
        folioReopened: reversed.folioReopened,
      };
    });
  }

  return { reverseCheckOut };
}

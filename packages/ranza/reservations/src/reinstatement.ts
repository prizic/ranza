import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import { publishWithin } from "@ranza/platform-outbox";
import type { ReservationsDeps } from "./ports";

/**
 * Taking a cancellation or a no-show back (ADR 0068).
 *
 * The database does the work and decides it: `app.reinstate_reservation()` asks
 * the five gates and `front_desk.amend`, refuses what it must, and puts the
 * booking back as confirmed with a revision that says why. This module's part
 * is the two records a command leaves — the audit entry and the event the rest
 * of the product hears — written in the same transaction, so a reinstatement
 * nobody recorded cannot exist.
 */

/**
 * The reason is the revision's note, which holds 500 characters, so it has
 * bounds of its own and not the cancellation's 2000: a longer one would be
 * accepted here and refused by the table.
 */
export const REINSTATEMENT_REASON = { min: 3, max: 500 } as const;

/** Why a booking stayed as it was. Each is something the desk can act on, or not. */
export type ReinstatementRefusal =
  /** Out of reach, not permitted, or never existed: one answer, on purpose. */
  | "not_permitted"
  /** The booking is not cancelled or a no-show (somebody reinstated it first). */
  | "not_withdrawn"
  /** Every night of it has passed. */
  | "nights_passed"
  /** Another booking or a Guest holds the Unit over those nights now. */
  | "unit_taken"
  /** The Unit, or the room it is a bed in, is blocked or out of service. */
  | "unit_not_in_service"
  /** The room no longer admits this Guest (RZ005). */
  | "not_admitted"
  /** The reason is not between its bounds. */
  | "reason";

/** A booking that could not be reinstated. */
export class ReinstatementError extends Error {
  constructor(
    message: string,
    readonly reason: ReinstatementRefusal = "not_permitted",
  ) {
    super(message);
    this.name = "ReinstatementError";
  }
}

/** What a reinstatement put back. */
export interface Reinstated {
  reservationId: string;
  /** What it was: cancelled or a no-show. */
  fromStatus: "cancelled" | "no_show";
  changeId: string;
}

interface ReinstatedRow {
  changeId: string;
  organizationId: string;
  propertyId: string;
  unitId: string;
  fromStatus: "cancelled" | "no_show";
}

/** The SQLSTATEs `app.reinstate_reservation()` raises, and what each means to a desk. */
const BY_CODE: readonly (readonly [string, ReinstatementRefusal])[] = [
  ["RZR01", "reason"],
  ["RZR02", "not_withdrawn"],
  ["RZR03", "nights_passed"],
  ["RZR04", "unit_taken"],
  ["55006", "unit_taken"],
  ["23P01", "unit_taken"],
  ["RZR05", "unit_not_in_service"],
  ["RZ005", "not_admitted"],
  ["42501", "not_permitted"],
];

/**
 * By code, from the driver's own field when it has one and from the message
 * when it does not, as the other commands read theirs.
 */
function refusalOf(error: unknown): ReinstatementRefusal | null {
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

export function createReinstatement(deps: ReservationsDeps) {
  /**
   * Reinstates a cancelled or no-show booking, with the reason the revision and
   * the audit record carry.
   *
   * Nothing here asks whether the actor may. A caller the database refuses —
   * any of the five gates, a missing permission, a booking out of reach — gets
   * `not_permitted`, the same as for a booking that does not exist.
   */
  async function reinstateReservation(
    userId: string,
    reservationId: string,
    reason: string,
  ): Promise<Reinstated> {
    const explanation = reason.trim();
    if (
      explanation.length < REINSTATEMENT_REASON.min ||
      explanation.length > REINSTATEMENT_REASON.max
    ) {
      throw new ReinstatementError(
        `a reason must be between ${REINSTATEMENT_REASON.min} and ${REINSTATEMENT_REASON.max} characters`,
        "reason",
      );
    }

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let reinstated: ReinstatedRow | undefined;
      try {
        [reinstated] = await tx.$queryRaw<ReinstatedRow[]>`
          select out_change_id      as "changeId",
                 out_organization_id as "organizationId",
                 out_property_id    as "propertyId",
                 out_unit_id        as "unitId",
                 out_from_status    as "fromStatus"
            from app.reinstate_reservation(${reservationId}::uuid, ${explanation})
        `;
      } catch (error: unknown) {
        const refusal = refusalOf(error);
        // Anything the database did not raise on purpose is a defect and
        // travels on as itself, not as a refusal somebody is told to accept.
        if (refusal === null) throw error;
        throw new ReinstatementError(
          "that booking cannot be reinstated",
          refusal,
        );
      }
      if (!reinstated) {
        throw new ReinstatementError("that booking cannot be reinstated");
      }

      // Ids only, like every event: the queue is read across Organizations.
      await publishWithin(tx, {
        organizationId: reinstated.organizationId,
        eventType: "reservation.reinstated",
        payload: {
          reservationId,
          propertyId: reinstated.propertyId,
          accommodationUnitId: reinstated.unitId,
          fromStatus: reinstated.fromStatus,
        },
      });

      await recordWithin(tx, {
        organizationId: reinstated.organizationId,
        // Filed at its Property, like every Reservation record (ADR 0031).
        locationId: reinstated.propertyId,
        actorId: userId,
        action: "reservation.reinstated",
        subjectType: "reservation",
        subjectId: reservationId,
        reason: explanation,
        context: {
          accommodationUnitId: reinstated.unitId,
          previousStatus: reinstated.fromStatus,
          changeId: reinstated.changeId,
        },
      });

      return {
        reservationId,
        fromStatus: reinstated.fromStatus,
        changeId: reinstated.changeId,
      };
    });
  }

  return { reinstateReservation };
}

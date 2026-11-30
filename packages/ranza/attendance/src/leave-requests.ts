import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import { AttendanceInputError, AttendanceRefusedError } from "./contracts";
import type { AttendanceDeps } from "./ports";

/**
 * A Resident's request for nights away, and the Staff Member's answer to it
 * (RANZ-97, PS-S1-*).
 *
 * Asking is the Resident's own act and lives in `@ranza/stays`. Deciding is
 * `app.decide_leave_request()`, which asks the five gates again in its own body
 * and, on approval, writes the immutable leave and its reason in the same
 * transaction: no role holds an update grant on a request, so an approval
 * cannot be written without the leave it promises.
 */

/** `attendance_leave_requests_decision_note_check`. */
export const DECISION_NOTE = { max: 300 } as const;

export type LeaveRequestState =
  "requested" | "approved" | "declined" | "withdrawn";

export interface StaffLeaveRequest {
  requestId: string;
  stayId: string;
  residentName: string | null;
  building: string | null;
  floor: number | null;
  roomName: string;
  bedName: string | null;
  fromNight: string;
  toNight: string;
  reason: string;
  status: LeaveRequestState;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
}

/** RZR05: the request is not waiting, or the caller may not decide it. */
const NOT_DECIDABLE = "RZR05";
const INSUFFICIENT_PRIVILEGE = "42501";

function raised(error: unknown, code: string): boolean {
  const {
    code: own,
    message,
    meta,
  } = (error ?? {}) as {
    code?: unknown;
    message?: unknown;
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
  };
  return (
    own === code ||
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

export function createLeaveRequests(deps: AttendanceDeps) {
  /**
   * Requests at a Property, waiting ones first and then the last thirty days'
   * decided ones, so a desk can see what was said to whom. Empty for anybody
   * who does not hold `leave.grant`: the reason is read with that permission
   * alone (KVKK), and the policy says so, not this query.
   */
  async function listLeaveRequests(
    userId: string,
    propertyId: string,
  ): Promise<StaffLeaveRequest[]> {
    const rows = await withOrganizationContext(
      deps.db,
      { userId },
      (tx) =>
        tx.$queryRaw<
          (Omit<StaffLeaveRequest, "requestedAt" | "decidedAt"> & {
            requestedAt: Date;
            decidedAt: Date | null;
          })[]
        >`
          select request.id                                 as "requestId",
                 request.stay_id                            as "stayId",
                 guest.full_name                            as "residentName",
                 coalesce(room.building, unit.building)     as "building",
                 coalesce(room.floor, unit.floor)           as "floor",
                 coalesce(room.name, unit.name)             as "roomName",
                 case when room.id is null then null else unit.name end as "bedName",
                 to_char(request.from_night, 'YYYY-MM-DD')  as "fromNight",
                 to_char(request.to_night, 'YYYY-MM-DD')    as "toNight",
                 request.reason,
                 request.status,
                 request.requested_at                       as "requestedAt",
                 request.decided_at                         as "decidedAt",
                 request.decision_note                      as "decisionNote"
            from public.attendance_leave_requests as request
            join public.stays as stay on stay.id = request.stay_id
            join public.accommodation_units as unit
              on unit.id = stay.accommodation_unit_id
            left join public.accommodation_units as room
              on room.id = unit.parent_id
            left join public.reservations as booking
              on booking.id = stay.reservation_id
            left join public.guests as guest on guest.id = booking.guest_id
           where request.property_id = ${propertyId}::uuid
             and (request.status = 'requested'
                  or request.decided_at > now() - interval '30 days')
           order by (request.status = 'requested') desc,
                    request.requested_at, request.id
        `,
    );
    return rows.map((row) => ({
      ...row,
      requestedAt: row.requestedAt.toISOString(),
      decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    }));
  }

  /**
   * Approves or declines a waiting request, once. Returns the leave an approval
   * wrote, null for a decline. The audit record carries ids and nights, never
   * the reason the Resident gave or the note the desk wrote back.
   */
  async function decideLeaveRequest(
    userId: string,
    requestId: string,
    decision: "approved" | "declined",
    note: string | null,
  ): Promise<{ leaveId: string | null }> {
    const trimmed = (note ?? "").trim();
    if ([...trimmed].length > DECISION_NOTE.max) {
      throw new AttendanceInputError(
        `a note is at most ${DECISION_NOTE.max} characters`,
        "reason",
      );
    }
    const clean = trimmed === "" ? null : trimmed;

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const [before] = await tx.$queryRaw<
        {
          organizationId: string;
          propertyId: string;
          stayId: string;
          fromNight: string;
          toNight: string;
        }[]
      >`
        select organization_id as "organizationId",
               property_id as "propertyId", stay_id as "stayId",
               to_char(from_night, 'YYYY-MM-DD') as "fromNight",
               to_char(to_night, 'YYYY-MM-DD') as "toNight"
          from public.attendance_leave_requests
         where id = ${requestId}::uuid
      `;
      if (!before) {
        throw new AttendanceRefusedError("that request cannot be decided");
      }

      let leaveId: string | null;
      try {
        const [decided] = await tx.$queryRaw<{ leaveId: string | null }[]>`
          select app.decide_leave_request(
                   ${requestId}::uuid, ${decision}, ${clean}
                 ) as "leaveId"
        `;
        leaveId = decided?.leaveId ?? null;
      } catch (error: unknown) {
        if (
          raised(error, NOT_DECIDABLE) ||
          raised(error, INSUFFICIENT_PRIVILEGE)
        ) {
          throw new AttendanceRefusedError("that request cannot be decided");
        }
        throw error;
      }

      const context = {
        stayId: before.stayId,
        fromNight: before.fromNight,
        toNight: before.toNight,
      };
      if (leaveId !== null) {
        await recordWithin(tx, {
          organizationId: before.organizationId,
          locationId: before.propertyId,
          actorId: userId,
          action: "resident_leave.granted",
          subjectType: "attendance_leave",
          subjectId: leaveId,
          context,
        });
      } else {
        await recordWithin(tx, {
          organizationId: before.organizationId,
          locationId: before.propertyId,
          actorId: userId,
          action: "resident_leave.request_declined",
          subjectType: "attendance_leave",
          subjectId: requestId,
          context,
        });
      }
      return { leaveId };
    });
  }

  return { listLeaveRequests, decideLeaveRequest };
}

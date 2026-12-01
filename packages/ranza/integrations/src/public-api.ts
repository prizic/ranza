import type { PrismaClient } from "@ranza/db";

/**
 * The governed public API's reads and its one write (ADR 0085).
 *
 * The caller is the key and nothing else: each function takes the SHA-256 of the
 * key and the database answers for the Organization that key belongs to, so
 * there is no parameter by which a caller could name another one. The runtime
 * role is granted these functions and no table they read.
 *
 * `authenticate` is its own statement, committed before a reader runs, so the
 * count a refused call adds is not undone when the call is turned away.
 */

export type AuthOutcome =
  | "ok"
  | "invalid"
  | "forbidden_organization"
  | "forbidden_scope"
  | "rate_limited";

export interface Authentication {
  readonly outcome: AuthOutcome;
  readonly retryAfterSeconds: number | null;
}

export type RateBucket = "read" | "write";

/** What the database refused a key's call for, as the route can say it. */
export class PublicApiRefusedError extends Error {
  readonly reason: "key_refused" | "bad_request";

  constructor(
    reason: "key_refused" | "bad_request",
    options?: { cause?: unknown },
  ) {
    super(`the public API call was refused: ${reason}`, options);
    this.name = "PublicApiRefusedError";
    this.reason = reason;
  }
}

function sqlStatesOf(error: unknown): readonly string[] {
  if (typeof error !== "object" || error === null) return [];
  const { code, meta } = error as {
    code?: unknown;
    meta?: {
      driverAdapterError?: {
        cause?: { code?: unknown; originalCode?: unknown };
      };
    };
  };
  const cause = meta?.driverAdapterError?.cause;
  return [code, cause?.code, cause?.originalCode].filter(
    (value): value is string => typeof value === "string",
  );
}

async function refusing<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const states = sqlStatesOf(error);
    if (states.includes("RZJ02") || states.includes("42501")) {
      throw new PublicApiRefusedError("key_refused", { cause: error });
    }
    if (states.includes("RZJ05") || states.includes("RZJ01")) {
      throw new PublicApiRefusedError("bad_request", { cause: error });
    }
    throw error;
  }
}

const money = (value: bigint | number): number => Number(value);
const clampPage = (limit: number | undefined, offset: number | undefined) => ({
  limit: Math.min(Math.max(Math.trunc(limit ?? 50), 1), 100),
  offset: Math.max(Math.trunc(offset ?? 0), 0),
});

export interface ApiProperty {
  readonly propertyId: string;
  readonly name: string;
  readonly timezone: string;
  readonly currency: string;
  readonly status: string;
}

export interface ApiAvailability {
  readonly unitId: string;
  readonly unitName: string;
  readonly unitType: string;
  readonly capacity: number;
  readonly nights: number;
  readonly nightlyMinor: number;
  readonly totalMinor: number;
  readonly currency: string;
}

export interface ApiReservation {
  readonly reservationId: string;
  readonly reference: string | null;
  readonly propertyId: string;
  readonly unitId: string | null;
  readonly guestId: string;
  readonly status: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly adults: number;
  readonly children: number;
  readonly nightlyMinor: number | null;
  readonly currency: string | null;
  readonly createdAt: Date;
}

export interface ApiFolio {
  readonly folioId: string;
  readonly propertyId: string;
  readonly stayId: string;
  readonly currency: string;
  readonly status: string;
  readonly lineCount: number;
  readonly chargedMinor: number;
  readonly settledMinor: number;
  readonly balanceMinor: number;
}

export interface ApiResource {
  readonly resourceId: string;
  readonly propertyId: string;
  readonly code: string;
  readonly name: string;
  readonly resourceKind: string;
  readonly capacity: number;
  readonly hourlyRateMinor: number;
  readonly currency: string;
  readonly status: string;
  readonly bookedSlots: readonly { startsAt: string; endsAt: string }[];
}

export interface CreateReservationRequest {
  readonly propertyId: string;
  readonly unitId: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly adults: number;
  readonly children: number;
  readonly guestFirstName: string;
  readonly guestLastName: string;
  readonly guestEmail: string;
  readonly guestPhone: string | null;
  readonly notes: string | null;
  readonly idempotencyKey: string;
}

export type CreateReservationResult =
  | {
      readonly outcome: "booked";
      readonly replayed: boolean;
      readonly reservationId: string;
      readonly reference: string | null;
      readonly status: string;
      readonly startsOn: string;
      readonly endsOn: string;
      readonly nights: number;
      readonly nightlyMinor: number;
      readonly totalMinor: number;
      readonly currency: string;
    }
  | {
      readonly outcome:
        "unavailable" | "not_found" | "idempotency_conflict" | "price_changed";
    };

/** A column that must be there once the answer is "booked"; its absence is a fault. */
function need<T>(value: T | null, column: string): T {
  if (value === null) {
    throw new Error(`the booking answered without ${column}`);
  }
  return value;
}

export function createPublicApi({ db }: { readonly db: PrismaClient }) {
  return {
    authenticate: async (
      keyHash: string,
      scope: string,
      bucket: RateBucket,
    ): Promise<Authentication> => {
      const [row] = await db.$queryRaw<
        { outcome: AuthOutcome; retryAfterSeconds: number | null }[]
      >`
        select outcome, retry_after_seconds as "retryAfterSeconds"
          from app.authenticate_public_api_key(${keyHash}, ${scope}, ${bucket})`;
      return row ?? { outcome: "invalid", retryAfterSeconds: null };
    },

    properties: (keyHash: string): Promise<ApiProperty[]> =>
      refusing(
        () =>
          db.$queryRaw<ApiProperty[]>`
          select property_id as "propertyId", name, timezone, currency, status
            from app.public_api_properties(${keyHash})`,
      ),

    availability: (
      keyHash: string,
      query: {
        propertyId: string;
        startsOn: string;
        endsOn: string;
        guests: number;
      },
    ): Promise<ApiAvailability[]> =>
      refusing(async () => {
        const rows = await db.$queryRaw<
          (Omit<ApiAvailability, "nightlyMinor" | "totalMinor"> & {
            nightlyMinor: bigint;
            totalMinor: bigint;
          })[]
        >`
          select unit_id as "unitId", unit_name as "unitName",
                 unit_type as "unitType", capacity, nights,
                 nightly_minor as "nightlyMinor", total_minor as "totalMinor",
                 currency
            from app.public_api_availability(
                   ${keyHash}, ${query.propertyId}::uuid, ${query.startsOn}::date,
                   ${query.endsOn}::date, ${query.guests}::int)`;
        return rows.map((row) => ({
          ...row,
          nightlyMinor: money(row.nightlyMinor),
          totalMinor: money(row.totalMinor),
        }));
      }),

    reservations: (
      keyHash: string,
      query: { propertyId: string | null; limit?: number; offset?: number },
    ): Promise<ApiReservation[]> => {
      const page = clampPage(query.limit, query.offset);
      return refusing(async () => {
        const rows = await db.$queryRaw<
          (Omit<ApiReservation, "nightlyMinor" | "startsOn" | "endsOn"> & {
            nightlyMinor: bigint | null;
            startsOn: Date;
            endsOn: Date;
          })[]
        >`
          select reservation_id as "reservationId", reference,
                 property_id as "propertyId", unit_id as "unitId",
                 guest_id as "guestId", status, starts_on as "startsOn",
                 ends_on as "endsOn", adults, children,
                 nightly_minor as "nightlyMinor", currency,
                 created_at as "createdAt"
            from app.public_api_reservations(
                   ${keyHash}, ${query.propertyId}::uuid, ${page.limit}::int,
                   ${page.offset}::int)`;
        return rows.map((row) => ({
          ...row,
          startsOn: row.startsOn.toISOString().slice(0, 10),
          endsOn: row.endsOn.toISOString().slice(0, 10),
          nightlyMinor:
            row.nightlyMinor === null ? null : money(row.nightlyMinor),
        }));
      });
    },

    createReservation: (
      keyHash: string,
      request: CreateReservationRequest,
    ): Promise<CreateReservationResult> =>
      refusing(async () => {
        const [row] = await db.$queryRaw<
          {
            outcome: string;
            replayed: boolean | null;
            reservationId: string | null;
            reference: string | null;
            status: string | null;
            startsOn: Date | null;
            endsOn: Date | null;
            nights: number | null;
            nightlyMinor: bigint | null;
            totalMinor: bigint | null;
            currency: string | null;
          }[]
        >`
          select outcome, replayed, reservation_id as "reservationId", reference,
                 status, starts_on as "startsOn", ends_on as "endsOn", nights,
                 nightly_minor as "nightlyMinor", total_minor as "totalMinor",
                 currency
            from app.public_api_create_reservation(
                   ${keyHash}, ${request.propertyId}::uuid, ${request.unitId}::uuid,
                   ${request.startsOn}::date, ${request.endsOn}::date,
                   ${request.adults}::int, ${request.children}::int,
                   ${request.guestFirstName}, ${request.guestLastName},
                   ${request.guestEmail}, ${request.guestPhone}, ${request.notes},
                   ${request.idempotencyKey})`;
        if (!row) throw new PublicApiRefusedError("key_refused");
        if (row.outcome !== "booked") {
          return { outcome: row.outcome as "unavailable" };
        }
        return {
          outcome: "booked",
          replayed: row.replayed ?? false,
          reservationId: need(row.reservationId, "reservation_id"),
          reference: row.reference,
          status: need(row.status, "status"),
          startsOn: need(row.startsOn, "starts_on").toISOString().slice(0, 10),
          endsOn: need(row.endsOn, "ends_on").toISOString().slice(0, 10),
          nights: need(row.nights, "nights"),
          nightlyMinor: money(need(row.nightlyMinor, "nightly_minor")),
          totalMinor: money(need(row.totalMinor, "total_minor")),
          currency: need(row.currency, "currency"),
        };
      }),

    folios: (
      keyHash: string,
      query: { propertyId: string | null; limit?: number; offset?: number },
    ): Promise<ApiFolio[]> => {
      const page = clampPage(query.limit, query.offset);
      return refusing(async () => {
        const rows = await db.$queryRaw<
          (Omit<ApiFolio, "chargedMinor" | "settledMinor" | "balanceMinor"> & {
            chargedMinor: bigint;
            settledMinor: bigint;
            balanceMinor: bigint;
          })[]
        >`
          select folio_id as "folioId", property_id as "propertyId",
                 stay_id as "stayId", currency, status, line_count as "lineCount",
                 charged_minor as "chargedMinor", settled_minor as "settledMinor",
                 balance_minor as "balanceMinor"
            from app.public_api_folios(
                   ${keyHash}, ${query.propertyId}::uuid, ${page.limit}::int,
                   ${page.offset}::int)`;
        return rows.map((row) => ({
          ...row,
          chargedMinor: money(row.chargedMinor),
          settledMinor: money(row.settledMinor),
          balanceMinor: money(row.balanceMinor),
        }));
      });
    },

    resources: (
      keyHash: string,
      query: { propertyId: string | null; from: Date | null; to: Date | null },
    ): Promise<ApiResource[]> =>
      refusing(async () => {
        const rows = await db.$queryRaw<
          (Omit<ApiResource, "hourlyRateMinor"> & { hourlyRateMinor: bigint })[]
        >`
          select resource_id as "resourceId", property_id as "propertyId", code,
                 name, resource_kind as "resourceKind", capacity,
                 hourly_rate_minor as "hourlyRateMinor", currency, status,
                 booked_slots as "bookedSlots"
            from app.public_api_resources(
                   ${keyHash}, ${query.propertyId}::uuid, ${query.from}::timestamptz,
                   ${query.to}::timestamptz)`;
        return rows.map((row) => ({
          ...row,
          hourlyRateMinor: money(row.hourlyRateMinor),
        }));
      }),
  };
}

export type PublicApi = ReturnType<typeof createPublicApi>;

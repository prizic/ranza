import { withOrganizationContext, type PrismaClient } from "@ranza/db";
import {
  type EntryKind,
  type GuestBalance,
  type LedgerEntry,
  type Offer,
  type OfferCategory,
  type OfferInput,
  type Order,
  type OrderDecided,
  type OrderDecision,
  type OrderStatus,
  type PointsInput,
  type PointsRecorded,
  type ResidentOffer,
  type ResidentOrder,
  type ResidentRequestInput,
  type Tier,
  type TierInput,
} from "./contracts";
import {
  LOYALTY_REFUSALS,
  LoyaltyInputError,
  LoyaltyRefusedError,
} from "./errors";
import type { LoyaltyDeps } from "./ports";

const SEARCH_MAX = 80;
const REASON_MAX = 200;
const KEY_MIN = 8;
const KEY_MAX = 120;

/**
 * Every place Prisma may put the SQLSTATE of a statement that failed in the
 * database: it differs between a model call and a raw statement, and between
 * the driver's own code and the one it reports.
 */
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

function refusal(error: unknown): Error {
  const states = sqlStatesOf(error);
  const known = LOYALTY_REFUSALS.find(([sqlState]) =>
    states.includes(sqlState),
  );
  if (known) return new LoyaltyRefusedError(known[1], { cause: error });
  return error instanceof Error ? error : new Error(String(error));
}

function whole(field: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new LoyaltyInputError(field);
  }
  return value;
}

function text(field: string, value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.length > max)
    throw new LoyaltyInputError(field);
  return trimmed;
}

function optionalText(
  field: string,
  value: string | null,
  max: number,
): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (trimmed.length > max) throw new LoyaltyInputError(field);
  return trimmed;
}

function requestKey(field: string, value: string): string {
  const trimmed = value.trim();
  if (trimmed.length < KEY_MIN || trimmed.length > KEY_MAX) {
    throw new LoyaltyInputError(field);
  }
  return trimmed;
}

/** The row a statement is known to return; its absence is a fault, not a refusal. */
function present<T>(row: T | undefined): T {
  if (row === undefined) throw new Error("the statement returned no row");
  return row;
}

const asNumber = (value: bigint | number): number => Number(value);

/**
 * Loyalty points and add-on sales (ADR 0085).
 *
 * Every command runs inside the acting user's request context (ADR 0007) and is
 * a function that asks blueprint 3.5's five gates itself and writes its own
 * audit record, so this module checks no permission and records nothing: it
 * validates what the caller typed, calls the function, and says in a typed
 * error which refusal came back. A Resident's calls are the `resident_*`
 * functions, which return only what ADR 0009 lets a Resident see.
 */
export function createLoyaltyModule({ db }: LoyaltyDeps) {
  async function inContext<T>(
    userId: string,
    run: (client: PrismaClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withOrganizationContext(db, { userId }, (tx) =>
        run(tx as unknown as PrismaClient),
      );
    } catch (error) {
      throw refusal(error);
    }
  }

  return {
    /** The levels of the Organization's programme, lowest first. */
    tiers: (userId: string, organizationId: string): Promise<Tier[]> =>
      inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          {
            id: string;
            code: string;
            name: string;
            minPoints: number;
            earnPointsPer100Minor: number;
            perkSummary: string | null;
            sortOrder: number;
          }[]
        >`
          select id, code, name, min_points as "minPoints",
                 earn_points_per_100_minor as "earnPointsPer100Minor",
                 perk_summary as "perkSummary", sort_order as "sortOrder"
            from public.loyalty_tiers
           where organization_id = ${organizationId}::uuid
           order by min_points, code`;
        return rows;
      }),

    saveTier: async (userId: string, input: TierInput): Promise<string> => {
      const code = text("code", input.code, 32);
      const name = text("name", input.name, 80);
      const minPoints = whole("minPoints", input.minPoints, 0, 100_000_000);
      const earn = whole(
        "earnPointsPer100Minor",
        input.earnPointsPer100Minor,
        0,
        1_000,
      );
      const perk = optionalText("perkSummary", input.perkSummary, 200);
      const sortOrder = whole("sortOrder", input.sortOrder, 0, 1_000);
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.save_loyalty_tier(
                   ${input.organizationId}::uuid, ${code}, ${name}, ${minPoints}::int,
                   ${earn}::int, ${perk}, ${sortOrder}::int) as id`;
        return present(row).id;
      });
    },

    deleteTier: (userId: string, tierId: string): Promise<void> =>
      inContext(userId, async (tx) => {
        await tx.$executeRaw`select app.delete_loyalty_tier(${tierId}::uuid)`;
      }),

    /**
     * Guests with the points they hold and the tier those reach, those whose
     * name contains the search first. The balance is the sum of the ledger.
     */
    balances: async (
      userId: string,
      organizationId: string,
      search: string | null,
      limit: number,
    ): Promise<GuestBalance[]> => {
      const term = search?.trim() ?? "";
      if (term.length > SEARCH_MAX) throw new LoyaltyInputError("search");
      const bounded = whole("limit", limit, 1, 200);
      return inContext(
        userId,
        (tx) =>
          tx.$queryRaw<GuestBalance[]>`
          select guest.id as "guestId", guest.full_name as "fullName",
                 held.balance::int as balance,
                 tier.code as "tierCode", tier.name as "tierName"
            from public.guests as guest
            left join lateral (
              select coalesce(sum(entry.points_delta), 0) as balance
                from public.loyalty_point_ledger as entry
               where entry.organization_id = guest.organization_id
                 and entry.guest_id = guest.id) as held on true
            left join lateral (
              select candidate.code, candidate.name
                from public.loyalty_tiers as candidate
               where candidate.organization_id = guest.organization_id
                 and candidate.min_points <= held.balance
               order by candidate.min_points desc
               limit 1) as tier on true
           where guest.organization_id = ${organizationId}::uuid
             and guest.anonymized_at is null
             and guest.merged_into_guest_id is null
             and (${term} = '' or guest.full_name ilike '%' || ${term} || '%')
           order by (held.balance > 0) desc, guest.full_name
           limit ${bounded}::int`,
      );
    },

    /** A Guest's entries, newest first. */
    ledger: async (
      userId: string,
      guestId: string,
      limit: number,
    ): Promise<LedgerEntry[]> => {
      const bounded = whole("limit", limit, 1, 200);
      return inContext(
        userId,
        (tx) =>
          tx.$queryRaw<LedgerEntry[]>`
          select id, entry_kind as "entryKind", points_delta as "pointsDelta",
                 reason, property_id as "propertyId", created_at as "createdAt"
            from public.loyalty_point_ledger
           where guest_id = ${guestId}::uuid
           order by created_at desc, id
           limit ${bounded}::int`,
      );
    },

    recordPoints: async (
      userId: string,
      input: PointsInput,
    ): Promise<PointsRecorded> => {
      const reason = text("reason", input.reason, REASON_MAX);
      const delta = whole(
        "pointsDelta",
        input.pointsDelta,
        -10_000_000,
        10_000_000,
      );
      const key = requestKey("idempotencyKey", input.idempotencyKey);
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<
          {
            entryId: string;
            replayed: boolean;
            balance: number;
            tierCode: string | null;
            tierName: string | null;
          }[]
        >`
          select entry_id as "entryId", replayed, balance,
                 tier_code as "tierCode", tier_name as "tierName"
            from app.loyalty_record_points(
                   ${input.guestId}::uuid, ${input.propertyId}::uuid, null::uuid,
                   ${input.entryKind satisfies EntryKind}, ${delta}::int, ${reason}, ${key})`;
        return present(row);
      });
    },

    offers: (userId: string, organizationId: string): Promise<Offer[]> =>
      inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          (Omit<Offer, "priceMinor"> & { priceMinor: bigint })[]
        >`
          select offer.id, offer.property_id as "propertyId",
                 property.name as "propertyName", offer.code,
                 offer.title_tr as "titleTr", offer.title_en as "titleEn",
                 offer.title_ar as "titleAr",
                 offer.description_tr as "descriptionTr",
                 offer.description_en as "descriptionEn",
                 offer.description_ar as "descriptionAr",
                 offer.price_minor as "priceMinor", offer.currency,
                 offer.category, offer.is_active as "isActive"
            from public.upsell_offers as offer
            join public.properties as property
              on property.id = offer.property_id
             and property.organization_id = offer.organization_id
           where offer.organization_id = ${organizationId}::uuid
           order by property.name, offer.is_active desc, offer.code`;
        return rows.map((row) => ({
          ...row,
          priceMinor: asNumber(row.priceMinor),
        }));
      }),

    saveOffer: async (userId: string, input: OfferInput): Promise<string> => {
      const code = text("code", input.code, 40);
      const price = whole("priceMinor", input.priceMinor, 1, 1_000_000_000);
      if (
        input.titleTr === null &&
        input.titleEn === null &&
        input.titleAr === null
      ) {
        throw new LoyaltyInputError("title");
      }
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.save_upsell_offer(
                   ${input.propertyId}::uuid, ${code},
                   ${optionalText("titleTr", input.titleTr, 120)},
                   ${optionalText("titleEn", input.titleEn, 120)},
                   ${optionalText("titleAr", input.titleAr, 120)},
                   ${optionalText("descriptionTr", input.descriptionTr, 400)},
                   ${optionalText("descriptionEn", input.descriptionEn, 400)},
                   ${optionalText("descriptionAr", input.descriptionAr, 400)},
                   ${price}::bigint, ${input.currency}, ${input.category satisfies OfferCategory},
                   ${input.isActive}) as id`;
        return present(row).id;
      });
    },

    /** Orders the viewer reaches, those still asked for first. */
    orders: async (
      userId: string,
      organizationId: string,
      limit: number,
    ): Promise<Order[]> => {
      const bounded = whole("limit", limit, 1, 200);
      return inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          (Omit<Order, "totalMinor" | "status"> & {
            totalMinor: bigint;
            status: string;
          })[]
        >`
          select ordered.id, ordered.property_id as "propertyId",
                 ordered.stay_id as "stayId", ordered.offer_id as "offerId",
                 offer.code as "offerCode", offer.title_en as "offerTitleEn",
                 ordered.quantity, ordered.total_minor as "totalMinor",
                 ordered.currency, ordered.status, ordered.note,
                 ordered.requested_by_resident as "requestedByResident",
                 ordered.created_at as "createdAt",
                 guest.full_name as "guestName"
            from public.upsell_orders as ordered
            join public.upsell_offers as offer
              on offer.id = ordered.offer_id
             and offer.organization_id = ordered.organization_id
            left join public.guests as guest
              on guest.id = ordered.guest_id
             and guest.organization_id = ordered.organization_id
           where ordered.organization_id = ${organizationId}::uuid
           order by (ordered.status = 'requested') desc, ordered.created_at desc
           limit ${bounded}::int`;
        return rows.map((row) => ({
          ...row,
          totalMinor: asNumber(row.totalMinor),
          status: row.status as OrderStatus,
        }));
      });
    },

    createOrder: async (
      userId: string,
      input: {
        stayId: string;
        offerId: string;
        quantity: number;
        note: string | null;
      },
    ): Promise<string> => {
      const quantity = whole("quantity", input.quantity, 1, 20);
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.create_upsell_order(
                   ${input.stayId}::uuid, ${input.offerId}::uuid, ${quantity}::int,
                   ${optionalText("note", input.note, 200)}) as id`;
        return present(row).id;
      });
    },

    decideOrder: (
      userId: string,
      orderId: string,
      decision: OrderDecision,
    ): Promise<OrderDecided> =>
      inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<
          { orderId: string; status: string; folioLineId: string | null }[]
        >`
          select order_id as "orderId", order_status as status,
                 folio_line_id as "folioLineId"
            from app.decide_upsell_order(${orderId}::uuid, ${decision})`;
        return { ...present(row), status: present(row).status as OrderStatus };
      }),

    residentOffers: (
      userId: string,
      stayId: string,
    ): Promise<ResidentOffer[]> =>
      inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          (Omit<ResidentOffer, "priceMinor"> & { priceMinor: bigint })[]
        >`
          select offer_id as "offerId", code, title_tr as "titleTr",
                 title_en as "titleEn", title_ar as "titleAr",
                 description_tr as "descriptionTr",
                 description_en as "descriptionEn",
                 description_ar as "descriptionAr",
                 price_minor as "priceMinor", currency, category
            from app.resident_upsell_offers(${stayId}::uuid)`;
        return rows.map((row) => ({
          ...row,
          priceMinor: asNumber(row.priceMinor),
        }));
      }),

    residentOrders: (
      userId: string,
      stayId: string,
    ): Promise<ResidentOrder[]> =>
      inContext(userId, async (tx) => {
        const rows = await tx.$queryRaw<
          (Omit<ResidentOrder, "totalMinor" | "status"> & {
            totalMinor: bigint;
            status: string;
          })[]
        >`
          select order_id as "orderId", offer_id as "offerId",
                 title_tr as "titleTr", title_en as "titleEn",
                 title_ar as "titleAr", quantity, total_minor as "totalMinor",
                 currency, status, created_at as "createdAt"
            from app.resident_upsell_orders(${stayId}::uuid)`;
        return rows.map((row) => ({
          ...row,
          totalMinor: asNumber(row.totalMinor),
          status: row.status as OrderStatus,
        }));
      }),

    residentRequest: async (
      userId: string,
      input: ResidentRequestInput,
    ): Promise<{ orderId: string; replayed: boolean }> => {
      const quantity = whole("quantity", input.quantity, 1, 20);
      const key = requestKey("requestKey", input.requestKey);
      return inContext(userId, async (tx) => {
        const [row] = await tx.$queryRaw<
          { orderId: string; replayed: boolean }[]
        >`
          select order_id as "orderId", replayed
            from app.resident_request_upsell(
                   ${input.stayId}::uuid, ${input.offerId}::uuid, ${quantity}::int,
                   ${optionalText("note", input.note, 200)}, ${key})`;
        return present(row);
      });
    },

    residentCancel: (userId: string, orderId: string): Promise<void> =>
      inContext(userId, async (tx) => {
        await tx.$executeRaw`select app.resident_cancel_upsell(${orderId}::uuid)`;
      }),
  };
}

export type LoyaltyModule = ReturnType<typeof createLoyaltyModule>;

import { describe, expect, it, vi } from "vitest";
import {
  LoyaltyInputError,
  LoyaltyRefusedError,
  createLoyaltyModule,
} from "../../packages/ranza/loyalty/src";
import {
  ResourceInputError,
  ResourceRefusedError,
  createResourcesModule,
} from "../../packages/ranza/resources/src";

const USER = "11111111-1111-4111-8111-111111111111";
const GUEST = "22222222-2222-4222-8222-222222222222";
const RESOURCE = "33333333-3333-4333-8333-333333333333";

function untouchedDb() {
  const touched = vi.fn(() => {
    throw new Error("the database was reached");
  });
  return {
    db: {
      $transaction: touched,
      $queryRaw: touched,
      $executeRawUnsafe: touched,
    } as never,
    touched,
  };
}

/**
 * A client whose transaction fails the way a function in the database fails:
 * the adapter puts the SQLSTATE the server sent in `originalCode`.
 */
function failingWith(sqlstate: string) {
  const error = Object.assign(new Error("raised"), {
    meta: { driverAdapterError: { cause: { originalCode: sqlstate } } },
  });
  return { $transaction: vi.fn().mockRejectedValue(error) } as never;
}

const points = {
  guestId: GUEST,
  propertyId: null,
  entryKind: "redeem" as const,
  pointsDelta: -10,
  reason: "Spa voucher",
  idempotencyKey: "redeem-0001",
};

describe("the loyalty module", () => {
  it.each([
    ["42501", "not_permitted"],
    ["RZY01", "invalid"],
    ["RZY02", "insufficient_points"],
    ["RZY03", "tier_threshold_taken"],
    ["RZY04", "key_conflict"],
    ["RZY05", "order_state"],
    ["RZY06", "no_open_folio"],
    ["RZY07", "offer_unavailable"],
    ["RZY08", "history_is_immutable"],
  ])("says %s as %s", async (sqlstate, reason) => {
    const loyalty = createLoyaltyModule({ db: failingWith(sqlstate) });
    await expect(loyalty.recordPoints(USER, points)).rejects.toMatchObject({
      name: "LoyaltyRefusedError",
      reason,
    });
  });

  it("does not turn a fault into a refusal", async () => {
    const loyalty = createLoyaltyModule({ db: failingWith("XX000") });
    const failure = await loyalty.recordPoints(USER, points).catch((e) => e);
    expect(failure).not.toBeInstanceOf(LoyaltyRefusedError);
  });

  it("matches the SQLSTATE and not the words of a message", async () => {
    const error = new Error("RZY02 is in this sentence but not in a code");
    const loyalty = createLoyaltyModule({
      db: { $transaction: vi.fn().mockRejectedValue(error) } as never,
    });
    const failure = await loyalty.recordPoints(USER, points).catch((e) => e);
    expect(failure).toBe(error);
  });

  it.each([
    ["an empty reason", { ...points, reason: "   " }],
    ["a reason over its limit", { ...points, reason: "x".repeat(201) }],
    ["fractional points", { ...points, pointsDelta: 1.5 }],
    ["a short idempotency key", { ...points, idempotencyKey: "short" }],
  ])("refuses %s before it reaches the database", async (_name, input) => {
    const { db, touched } = untouchedDb();
    await expect(
      createLoyaltyModule({ db }).recordPoints(USER, input),
    ).rejects.toBeInstanceOf(LoyaltyInputError);
    expect(touched).not.toHaveBeenCalled();
  });

  it("refuses an offer with no title in any language, a free offer and a quantity of twenty-one", async () => {
    const { db, touched } = untouchedDb();
    const loyalty = createLoyaltyModule({ db });
    const offer = {
      propertyId: GUEST,
      code: "late",
      titleTr: null,
      titleEn: null,
      titleAr: null,
      descriptionTr: null,
      descriptionEn: null,
      descriptionAr: null,
      priceMinor: 100,
      currency: "TRY",
      category: "other" as const,
      isActive: true,
    };
    await expect(loyalty.saveOffer(USER, offer)).rejects.toBeInstanceOf(
      LoyaltyInputError,
    );
    await expect(
      loyalty.saveOffer(USER, { ...offer, titleEn: "Late", priceMinor: 0 }),
    ).rejects.toBeInstanceOf(LoyaltyInputError);
    await expect(
      loyalty.residentRequest(USER, {
        stayId: GUEST,
        offerId: GUEST,
        quantity: 21,
        note: null,
        requestKey: "request-0001",
      }),
    ).rejects.toBeInstanceOf(LoyaltyInputError);
    expect(touched).not.toHaveBeenCalled();
  });
});

describe("the resources module", () => {
  it.each([
    ["42501", "not_permitted"],
    ["RZQ01", "invalid"],
    ["RZQ02", "slot_taken"],
    ["RZQ03", "code_in_use"],
    ["RZQ04", "not_open_for_booking"],
    ["RZQ05", "no_open_folio"],
    ["RZQ06", "booking_state"],
    ["RZQ07", "stay_not_chargeable"],
  ])("says %s as %s", async (sqlstate, reason) => {
    const resources = createResourcesModule({ db: failingWith(sqlstate) });
    await expect(
      resources.book(USER, {
        resourceId: RESOURCE,
        bookedForName: "Kaya",
        startsAt: new Date("2030-01-01T10:00:00Z"),
        endsAt: new Date("2030-01-01T11:00:00Z"),
        stayId: null,
        note: null,
      }),
    ).rejects.toMatchObject({ name: "ResourceRefusedError", reason });
  });

  it("refuses a booking for nobody and a date that is not one, before the database", async () => {
    const { db, touched } = untouchedDb();
    const resources = createResourcesModule({ db });
    const base = {
      resourceId: RESOURCE,
      bookedForName: "Kaya",
      stayId: null,
      note: null,
      startsAt: new Date("2030-01-01T10:00:00Z"),
      endsAt: new Date("2030-01-01T11:00:00Z"),
    };
    await expect(
      resources.book(USER, { ...base, bookedForName: " " }),
    ).rejects.toBeInstanceOf(ResourceInputError);
    await expect(
      resources.book(USER, { ...base, startsAt: new Date("nope") }),
    ).rejects.toBeInstanceOf(ResourceInputError);
    await expect(
      resources.saveResource(USER, {
        propertyId: RESOURCE,
        code: "bay",
        name: "Bay",
        resourceKind: "parking",
        capacity: 0,
        hourlyRateMinor: 0,
        currency: "TRY",
        status: "active",
      }),
    ).rejects.toBeInstanceOf(ResourceInputError);
    expect(touched).not.toHaveBeenCalled();
  });

  it("keeps a refusal as a ResourceRefusedError with the database's error as its cause", async () => {
    const resources = createResourcesModule({ db: failingWith("RZQ02") });
    const failure = await resources
      .setBookingStatus(USER, RESOURCE, "cancelled")
      .catch((e) => e);
    expect(failure).toBeInstanceOf(ResourceRefusedError);
    expect((failure as Error).cause).toBeInstanceOf(Error);
  });
});

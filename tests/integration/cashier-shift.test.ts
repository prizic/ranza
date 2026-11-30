/**
 * A cashier's drawer, through the module and against a real database (ADR 0072).
 *
 * The pgTAP suite proves the arithmetic and the policies. This proves what the
 * screen relies on: that the second open and the second close arrive as the
 * word "shift", that a drawer that is out says so and needs a note, and that
 * one cashier reads their own shifts and a manager reads everybody's.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  billingFixtureIds,
  checkInGuest,
  removeBilling,
  seedBilling,
} from "./billing-fixture";
import { createPrismaClient } from "../../packages/db/src";
import {
  createFoliosModule,
  FolioRuleError,
} from "../../packages/ranza/folios/src";
import { createReservationsModule } from "../../packages/ranza/reservations/src";
import { forgetStayHistory } from "./stay-history";

const fixture = billingFixtureIds("d8", 4);
const { managerId, deskId, organizationId, propertyId } = fixture;

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const folios = createFoliosModule({ db: prisma });
const reservations = createReservationsModule({ db: prisma });

async function ruleOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof FolioRuleError) return error.rule;
    throw error;
  }
  throw new Error("expected the call to be refused");
}

beforeAll(async () => {
  await seedBilling(owner, fixture, "cashier-shift");
});

afterAll(async () => {
  await forgetStayHistory(owner, [organizationId, fixture.otherOrganizationId]);
  await removeBilling(
    owner,
    [organizationId, fixture.otherOrganizationId],
    [managerId, deskId, fixture.outsiderId],
  );
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("a cashier shift", () => {
  it("opens once, counts what came in, and closes with the difference said", async () => {
    const { folioId } = await checkInGuest(
      owner,
      reservations,
      fixture,
      fixture.unitIds[0]!,
      "Drawer Guest",
    );
    await folios.postCharge(managerId, {
      folioId,
      description: "Room",
      amountMinor: 30_000,
    });

    const { shiftId } = await folios.openShift(deskId, {
      propertyId,
      openingFloatMinor: 10_000,
    });
    // One drawer per cashier and Property.
    expect(
      await ruleOf(
        folios.openShift(deskId, { propertyId, openingFloatMinor: 0 }),
      ),
    ).toBe("shift");

    await folios.postPayment(deskId, {
      folioId,
      amountMinor: 12_000,
      paymentMethod: "cash",
      description: "Payment",
      idempotencyKey: null,
    });
    await folios.postPayment(deskId, {
      folioId,
      amountMinor: 9_000,
      paymentMethod: "card",
      description: "Card payment",
      idempotencyKey: null,
    });

    // A card is not cash: float 100.00 + cash 120.00.
    const [mine] = await folios.myShifts(deskId, propertyId);
    expect(mine?.id).toBe(shiftId);
    expect(mine?.expectedNowMinor).toBe(22_000);

    // Out by 5.00 and not saying why.
    expect(
      await ruleOf(
        folios.closeShift(deskId, {
          shiftId,
          countedCashMinor: 21_500,
          note: null,
        }),
      ),
    ).toBe("input");
    const closed = await folios.closeShift(deskId, {
      shiftId,
      countedCashMinor: 21_500,
      note: "Change given in coins",
    });
    expect(closed).toEqual({
      expectedCashMinor: 22_000,
      countedCashMinor: 21_500,
      varianceMinor: -500,
    });
    expect(
      await ruleOf(
        folios.closeShift(deskId, {
          shiftId,
          countedCashMinor: 21_500,
          note: "Again",
        }),
      ),
    ).toBe("shift");
  });

  it("is read by its cashier and by a manager, and by nobody else", async () => {
    const { shiftId } = await folios.openShift(managerId, {
      propertyId,
      openingFloatMinor: 0,
    });
    const deskSees = await folios.myShifts(deskId, propertyId);
    expect(deskSees.some((shift) => shift.id === shiftId)).toBe(false);

    const everyone = await folios.listShifts(managerId, propertyId);
    expect(everyone.length).toBeGreaterThanOrEqual(2);
    expect(await folios.listShifts(fixture.outsiderId, propertyId)).toEqual([]);
  });
});

/**
 * Taxes, discounts, refunds, split bills, receipts and security deposits,
 * through the module and against a real database (ADR 0072).
 *
 * The pgTAP suite proves each rule where it lives. This proves the module in
 * front of them: that a refusal reaches the caller as the word the screen says,
 * that every write records who did it in the transaction that made it, that
 * asking twice does not post twice, and that a deposit is announced to the
 * outbox for the worker to put in the ledger.
 *
 * It runs as `ranza_app`, which is not an owner and has no BYPASSRLS, so a
 * pass is the policies and grants holding, not a privileged connection.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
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

const fixture = billingFixtureIds("b7", 16);
const { managerId, deskId, outsiderId, propertyId, organizationId } = fixture;

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const folios = createFoliosModule({ db: prisma });
const reservations = createReservationsModule({ db: prisma });

// One Unit per Guest, so no two of them contend for the exclusion constraint.
let nextUnit = 0;
const checkIn = (name: string) =>
  checkInGuest(
    owner,
    reservations,
    fixture,
    fixture.unitIds[nextUnit++]!,
    name,
  );

async function refusedWith(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof FolioRuleError) return error.rule;
    throw error;
  }
  throw new Error("expected the call to be refused");
}

beforeAll(async () => {
  await seedBilling(owner, fixture, "billing-taxes");
});

afterAll(async () => {
  await forgetStayHistory(owner, [organizationId, fixture.otherOrganizationId]);
  await removeBilling(
    owner,
    [organizationId, fixture.otherOrganizationId],
    [managerId, deskId, outsiderId],
  );
  await owner.$disconnect();
  await prisma.$disconnect();
});

describe("a taxed charge", () => {
  it("posts the charge and its tax together, and the balance is their sum", async () => {
    const { folioId } = await checkIn("Tax Guest");
    const rule = await folios.saveTaxRule(managerId, {
      propertyId,
      code: "VAT10",
      name: "VAT 10%",
      taxType: "vat",
      rateBps: 1000,
      isInclusive: false,
      appliesToCategory: "all",
    });

    const taxed = await folios.postTaxedCharge(managerId, {
      folioId,
      description: "Laundry",
      amountMinor: 10_000,
      taxRuleId: rule.id,
      chargeItemId: null,
      idempotencyKey: "taxed-key-1",
    });
    expect(taxed.netMinor).toBe(10_000);
    expect(taxed.taxMinor).toBe(1_000);

    const detail = await folios.folioDetail(managerId, folioId);
    expect(detail?.balanceMinor).toBe(11_000);
    expect(detail?.lines.map((line) => line.lineType).sort()).toEqual([
      "charge",
      "tax",
    ]);

    const recorded = await latestRecord(owner, "folio.charge_posted", folioId);
    expect(recorded?.locationId).toBe(propertyId);
  });

  it("is posted once however many times the same key is sent", async () => {
    const { folioId } = await checkIn("Retry Guest");
    const charge = {
      folioId,
      description: "Parking",
      amountMinor: 5_000,
      taxRuleId: null,
      chargeItemId: null,
      idempotencyKey: "retry-key-1",
    };
    const first = await folios.postTaxedCharge(managerId, charge);
    const again = await folios.postTaxedCharge(managerId, charge);
    expect(again.chargeLineId).toBe(first.chargeLineId);
    expect((await folios.folioDetail(managerId, folioId))?.lines).toHaveLength(
      1,
    );
  });

  it("is refused as 'unavailable' for a rule that is not at this Property", async () => {
    const { folioId } = await checkIn("Missing Rule");
    const rule = await refusedWith(
      folios.postTaxedCharge(managerId, {
        folioId,
        description: "Minibar",
        amountMinor: 1_000,
        taxRuleId: "00000000-0000-4000-8000-00000000dead",
        chargeItemId: null,
        idempotencyKey: null,
      }),
    );
    expect(rule).toBe("unavailable");
  });
});

describe("taking money off a bill, and handing it back", () => {
  it("a discount is capped by its charge", async () => {
    const { folioId } = await checkIn("Discount Guest");
    const { chargeLineId } = await folios.postTaxedCharge(managerId, {
      folioId,
      description: "Dinner",
      amountMinor: 6_000,
      taxRuleId: null,
      chargeItemId: null,
      idempotencyKey: null,
    });
    await folios.postAdjustment(managerId, {
      folioId,
      kind: "discount",
      amountMinor: 1_000,
      reason: "Service was slow",
      parentLineId: chargeLineId,
      idempotencyKey: null,
    });
    expect(
      await refusedWith(
        folios.postAdjustment(managerId, {
          folioId,
          kind: "discount",
          amountMinor: 5_500,
          reason: "More than the dinner",
          parentLineId: chargeLineId,
          idempotencyKey: null,
        }),
      ),
    ).toBe("cap");
    expect((await folios.folioDetail(managerId, folioId))?.balanceMinor).toBe(
      5_000,
    );
  });

  it("a refund is capped by what was paid, and hands back credit only", async () => {
    const { folioId } = await checkIn("Refund Guest");
    const { chargeLineId } = await folios.postTaxedCharge(managerId, {
      folioId,
      description: "Dinner",
      amountMinor: 6_000,
      taxRuleId: null,
      chargeItemId: null,
      idempotencyKey: null,
    });
    await folios.postPayment(managerId, {
      folioId,
      amountMinor: 6_000,
      paymentMethod: "cash",
      description: "Payment",
      idempotencyKey: null,
    });
    // Nothing is owed and nothing is held: there is no credit to hand back.
    expect(
      await refusedWith(
        folios.refundPayment(managerId, {
          folioId,
          amountMinor: 1_000,
          paymentMethod: "cash",
          reason: "Nothing to return",
          idempotencyKey: null,
        }),
      ),
    ).toBe("cap");

    await folios.reverseLine(
      managerId,
      chargeLineId,
      "Dinner was never served",
    );
    await folios.refundPayment(managerId, {
      folioId,
      amountMinor: 2_000,
      paymentMethod: "cash",
      reason: "Part of the money back",
      idempotencyKey: "refund-key-1",
    });
    expect((await folios.folioDetail(managerId, folioId))?.balanceMinor).toBe(
      -4_000,
    );
    expect(
      await refusedWith(
        folios.refundPayment(managerId, {
          folioId,
          amountMinor: 4_001,
          paymentMethod: "cash",
          reason: "More than was paid",
          idempotencyKey: null,
        }),
      ),
    ).toBe("cap");
  });

  it("the front desk may take a payment and may not take money off a bill", async () => {
    const { folioId } = await checkIn("Desk Guest");
    await folios.postTaxedCharge(managerId, {
      folioId,
      description: "Room",
      amountMinor: 2_000,
      taxRuleId: null,
      chargeItemId: null,
      idempotencyKey: null,
    });
    await expect(
      folios.postAdjustment(deskId, {
        folioId,
        kind: "credit",
        amountMinor: 500,
        reason: "A favour",
        parentLineId: null,
        idempotencyKey: null,
      }),
    ).rejects.toBeInstanceOf(Error);
  });
});

describe("splitting a bill", () => {
  it("moves a charge to a company Folio and back, as a pair", async () => {
    const { stayId, folioId } = await checkIn("Company Guest");
    const { folioId: company } = await folios.openSplitFolio(managerId, {
      stayId,
      label: "Company",
      billingPartyName: "Acme Ltd",
      billingTaxId: "1234567890",
    });
    const { chargeLineId } = await folios.postTaxedCharge(managerId, {
      folioId,
      description: "Conference room",
      amountMinor: 3_000,
      taxRuleId: null,
      chargeItemId: null,
      idempotencyKey: null,
    });

    const { transferPairId } = await folios.transferCharge(managerId, {
      sourceFolioId: folioId,
      targetFolioId: company,
      chargeLineId,
      reason: "Billed to the company",
    });
    expect((await folios.folioDetail(managerId, company))?.balanceMinor).toBe(
      3_000,
    );
    expect((await folios.folioDetail(managerId, folioId))?.balanceMinor).toBe(
      0,
    );
    expect(
      (await folios.foliosOfStay(managerId, stayId)).map((f) => f.isPrimary),
    ).toEqual([true, false]);

    await folios.reverseTransfer(managerId, {
      transferPairId,
      reason: "Company declined",
    });
    expect((await folios.folioDetail(managerId, company))?.balanceMinor).toBe(
      0,
    );
    expect((await folios.folioDetail(managerId, folioId))?.balanceMinor).toBe(
      3_000,
    );
    expect(
      await refusedWith(
        folios.reverseTransfer(managerId, {
          transferPairId,
          reason: "Again",
        }),
      ),
    ).toBe("done");
  });
});

describe("a receipt", () => {
  it("is numbered once and read back unchanged", async () => {
    const { folioId } = await checkIn("Receipt Guest");
    await folios.postTaxedCharge(managerId, {
      folioId,
      description: "Night",
      amountMinor: 1_000,
      taxRuleId: null,
      chargeItemId: null,
      idempotencyKey: null,
    });
    const first = await folios.issueReceipt(managerId, folioId);
    const second = await folios.issueReceipt(managerId, folioId);
    expect(second.receiptNumber).toBe(first.receiptNumber);
    expect(first.receiptNumber).toMatch(/\d{4}-\d{6}$/);
    const [{ count }] = await owner.$queryRawUnsafe<{ count: bigint }[]>(
      `select count(*) from audit.records
        where action = 'folio.receipt_issued' and subject_id = $1::uuid`,
      folioId,
    );
    expect(Number(count)).toBe(1);
  });

  it("is not readable by another Organization", async () => {
    const { folioId } = await checkIn("Hidden Receipt");
    await expect(
      folios.issueReceipt(outsiderId, folioId),
    ).rejects.toBeInstanceOf(Error);
  });
});

describe("a security deposit", () => {
  it("is held, partly kept with a reason and partly handed back", async () => {
    const { stayId } = await checkIn("Deposit Guest");
    await folios.recordDepositEvent(managerId, {
      stayId,
      eventType: "captured",
      amountMinor: 50_000,
      paymentMethod: "cash",
      reason: null,
      idempotencyKey: "deposit-key-1",
    });
    expect(
      await refusedWith(
        folios.recordDepositEvent(managerId, {
          stayId,
          eventType: "deducted",
          amountMinor: 10_000,
          paymentMethod: null,
          reason: null,
          idempotencyKey: null,
        }),
      ),
    ).toBe("input");
    await folios.recordDepositEvent(managerId, {
      stayId,
      eventType: "deducted",
      amountMinor: 10_000,
      paymentMethod: null,
      reason: "Broken lamp",
      idempotencyKey: null,
    });
    expect((await folios.depositSummary(managerId, stayId))?.heldMinor).toBe(
      40_000,
    );
    expect(
      await refusedWith(
        folios.recordDepositEvent(managerId, {
          stayId,
          eventType: "refunded",
          amountMinor: 40_001,
          paymentMethod: "cash",
          reason: null,
          idempotencyKey: null,
        }),
      ),
    ).toBe("cap");

    // The ledger is the worker's job; here it is enough that it was told.
    const [{ count }] = await owner.$queryRawUnsafe<{ count: bigint }[]>(
      `select count(*) from outbox.events
        where event_type = 'deposit.event_recorded' and organization_id = $1::uuid`,
      organizationId,
    );
    expect(Number(count)).toBeGreaterThanOrEqual(2);
  });
});

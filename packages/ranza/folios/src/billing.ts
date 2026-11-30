import { withOrganizationContext, type TenantClient } from "@ranza/db";
import { recordWithin, type AuditClient } from "@ranza/platform-audit";
import {
  FOLIO_CAPABILITY,
  FolioAmountError,
  FolioRuleError,
  FolioWriteError,
  type AdjustmentKind,
  type CashierShift,
  type ChargeItem,
  type DepositEvent,
  type DepositEventType,
  type DepositSummary,
  type PaymentMethod,
  type ReceiptIssue,
  type TaxRule,
  type TaxedCharge,
} from "./contracts";
import type { FoliosDeps } from "./ports";
import { billingRuleOf, BILLING_REFUSED, raisedOneOf } from "./refusals";
import { DESCRIPTION_MAX, type FolioWriteClient } from "./write";

/**
 * Taxes, discounts, refunds, split Folios, receipts, deposits and cashier
 * shifts (ADR 0072).
 *
 * Every write here is a call to a `security definer` function in the `app`
 * schema, because the insert policy on `folio_lines` deliberately admits only
 * a charge, a payment and a reversal. Each of those functions checks the
 * caller for itself (the five gates and the permission it names) and takes the
 * Stay's advisory lock where a total is read before a line is written. This
 * file therefore decides nothing about who may do what; it translates a
 * refusal into `FolioRuleError`, records who did it, and shares one
 * transaction between the two so they have one fate.
 */

type Tx = FolioWriteClient & AuditClient & TenantClient;

const REASON_MIN = 3;

/*
 * The actions chosen by a condition rather than written at one call site.
 * Each is listed alone on a line so the audit-writers test reads it, and the
 * selector's return type makes the compiler say when a new kind has no action.
 */
const ADJUSTMENT_ACTIONS = [
  "folio.discount_posted",
  "folio.credit_posted",
] as const;
const DEPOSIT_ACTIONS = [
  "deposit.captured",
  "deposit.deducted",
  "deposit.refunded",
  "deposit.applied_to_folio",
] as const;
// One literal per line: the audit scan in tests/unit/audit-writers.test.ts
// reads action names line by line, and prettier would join these two.
// prettier-ignore
const TAX_RULE_ACTIONS = [
  "tax_rule.created",
  "tax_rule.changed",
] as const;
const CHARGE_ITEM_ACTIONS = [
  "charge_item.created",
  "charge_item.changed",
] as const;

function actionNamed<const Actions extends readonly string[]>(
  actions: Actions,
  name: string,
): Actions[number] {
  const action = actions.find((candidate) => candidate === name);
  if (action === undefined) throw new Error(`no audit action is named ${name}`);
  return action;
}
const adjustmentAction = (kind: AdjustmentKind) =>
  actionNamed(ADJUSTMENT_ACTIONS, `folio.${kind}_posted`);
const depositAction = (type: DepositEventType) =>
  actionNamed(DEPOSIT_ACTIONS, `deposit.${type}`);
const [TAX_RULE_CREATED, TAX_RULE_CHANGED] = TAX_RULE_ACTIONS;
const [CHARGE_ITEM_CREATED, CHARGE_ITEM_CHANGED] = CHARGE_ITEM_ACTIONS;

function assertWholeAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new FolioAmountError(
      "an amount is a positive whole number of minor units",
    );
  }
}

function assertReason(reason: string, max = DESCRIPTION_MAX): string {
  const explanation = reason.trim();
  if (explanation.length < REASON_MIN || explanation.length > max) {
    throw new FolioAmountError(
      `a reason must be between ${REASON_MIN} and ${max} characters`,
    );
  }
  return explanation;
}

/** A refusal becomes a `FolioRuleError`; anything else is a defect and travels on. */
function refusal(error: unknown, message: string): never {
  if (!raisedOneOf(error, BILLING_REFUSED)) throw error;
  const rule = billingRuleOf(error);
  throw rule
    ? new FolioRuleError(message, rule, { cause: error })
    : new FolioWriteError(message, { cause: error });
}

interface FolioScope {
  organizationId: string;
  propertyId: string;
  stayId: string;
  currency: string;
}

async function folioScope(
  tx: Tx,
  folioId: string,
  failure: string,
): Promise<FolioScope> {
  const [row] = await tx.$queryRaw<FolioScope[]>`
    select organization_id as "organizationId",
           property_id     as "propertyId",
           stay_id         as "stayId",
           trim(currency)  as "currency"
      from public.folios
     where id = ${folioId}::uuid
       and app.can_use_capability(property_id,
             ${FOLIO_CAPABILITY.moduleKey}, ${FOLIO_CAPABILITY.capabilityKey})
  `;
  if (!row) throw new FolioWriteError(failure);
  return row;
}

interface TaxRuleRow extends Omit<TaxRule, "id" | "propertyId"> {
  id: string;
  propertyId: string;
}

interface ChargeItemRow extends Omit<ChargeItem, "defaultAmountMinor"> {
  defaultAmountMinor: string;
}

interface ShiftRow extends Omit<
  CashierShift,
  | "openingFloatMinor"
  | "expectedCashMinor"
  | "countedCashMinor"
  | "varianceMinor"
  | "expectedNowMinor"
> {
  openingFloatMinor: string;
  expectedCashMinor: string | null;
  countedCashMinor: string | null;
  varianceMinor: string | null;
  expectedNowMinor: string | null;
}

const nullableNumber = (value: string | null): number | null =>
  value === null ? null : Number(value);

export function createBillingFunctions(deps: FoliosDeps) {
  const inTx = <T>(userId: string, work: (tx: Tx) => Promise<T>) =>
    withOrganizationContext(deps.db, { userId }, (tx) =>
      work(tx as unknown as Tx),
    );

  // -------------------------------------------------------------------------
  // Tax rules and the charge catalogue (configuration.manage, by policy)
  // -------------------------------------------------------------------------

  async function listTaxRules(
    userId: string,
    propertyId: string,
  ): Promise<TaxRule[]> {
    return inTx(
      userId,
      (tx) =>
        tx.$queryRaw<TaxRuleRow[]>`
        select id, property_id as "propertyId", code, name,
               tax_type as "taxType", rate_bps as "rateBps",
               is_inclusive as "isInclusive",
               applies_to_category as "appliesToCategory",
               is_active as "isActive"
          from public.property_tax_rules
         where property_id = ${propertyId}::uuid
         order by is_active desc, code
      `,
    );
  }

  /** Creates a rule, or changes the one named by `id`. The code never changes. */
  async function saveTaxRule(
    userId: string,
    rule: Omit<TaxRule, "id" | "isActive"> & {
      id?: string;
      isActive?: boolean;
    },
  ): Promise<{ id: string }> {
    if (
      !Number.isInteger(rule.rateBps) ||
      rule.rateBps < 0 ||
      rule.rateBps > 10000
    ) {
      throw new FolioAmountError(
        "a tax rate is between 0 and 10000 basis points",
      );
    }
    return inTx(userId, async (tx) => {
      try {
        const [saved] = rule.id
          ? await tx.$queryRaw<{ id: string; organizationId: string }[]>`
              update public.property_tax_rules
                 set name = ${rule.name.trim()},
                     tax_type = ${rule.taxType},
                     rate_bps = ${rule.rateBps}::int,
                     is_inclusive = ${rule.isInclusive},
                     applies_to_category = ${rule.appliesToCategory},
                     is_active = ${rule.isActive ?? true},
                     updated_at = now()
               where id = ${rule.id}::uuid
                 and property_id = ${rule.propertyId}::uuid
              returning id, organization_id as "organizationId"`
          : await tx.$queryRaw<{ id: string; organizationId: string }[]>`
              insert into public.property_tax_rules
                (organization_id, property_id, code, name, tax_type, rate_bps,
                 is_inclusive, applies_to_category)
              select property.organization_id, property.id, ${rule.code.trim()},
                     ${rule.name.trim()}, ${rule.taxType}, ${rule.rateBps}::int,
                     ${rule.isInclusive}, ${rule.appliesToCategory}
                from public.properties as property
               where property.id = ${rule.propertyId}::uuid
              returning id, organization_id as "organizationId"`;
        if (!saved)
          throw new FolioWriteError("that tax rule could not be saved");
        await recordWithin(tx, {
          organizationId: saved.organizationId,
          locationId: rule.propertyId,
          actorId: userId,
          action: rule.id ? TAX_RULE_CHANGED : TAX_RULE_CREATED,
          subjectType: "tax_rule",
          subjectId: saved.id,
          context: {
            code: rule.code.trim(),
            rateBps: rule.rateBps,
            isInclusive: rule.isInclusive,
            appliesToCategory: rule.appliesToCategory,
            isActive: rule.isActive ?? true,
          },
        });
        return { id: saved.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that tax rule could not be saved");
      }
    });
  }

  async function listChargeItems(
    userId: string,
    propertyId: string,
  ): Promise<ChargeItem[]> {
    const rows = await inTx(
      userId,
      (tx) =>
        tx.$queryRaw<ChargeItemRow[]>`
        select id, property_id as "propertyId", code, name, category,
               default_amount_minor::text as "defaultAmountMinor",
               trim(currency) as "currency", tax_rule_id as "taxRuleId",
               is_active as "isActive"
          from public.property_charge_items
         where property_id = ${propertyId}::uuid
         order by is_active desc, name
      `,
    );
    return rows.map((row) => ({
      ...row,
      defaultAmountMinor: Number(row.defaultAmountMinor),
    }));
  }

  async function saveChargeItem(
    userId: string,
    item: {
      id?: string;
      propertyId: string;
      code: string;
      name: string;
      category: ChargeItem["category"];
      defaultAmountMinor: number;
      taxRuleId: string | null;
      isActive?: boolean;
    },
  ): Promise<{ id: string }> {
    assertWholeAmount(item.defaultAmountMinor);
    return inTx(userId, async (tx) => {
      try {
        const [saved] = item.id
          ? await tx.$queryRaw<{ id: string; organizationId: string }[]>`
              update public.property_charge_items
                 set name = ${item.name.trim()},
                     category = ${item.category},
                     default_amount_minor = ${item.defaultAmountMinor}::bigint,
                     tax_rule_id = ${item.taxRuleId}::uuid,
                     is_active = ${item.isActive ?? true},
                     updated_at = now()
               where id = ${item.id}::uuid
                 and property_id = ${item.propertyId}::uuid
              returning id, organization_id as "organizationId"`
          : await tx.$queryRaw<{ id: string; organizationId: string }[]>`
              insert into public.property_charge_items
                (organization_id, property_id, code, name, category,
                 default_amount_minor, currency, tax_rule_id)
              select property.organization_id, property.id, ${item.code.trim()},
                     ${item.name.trim()}, ${item.category},
                     ${item.defaultAmountMinor}::bigint, property.currency,
                     ${item.taxRuleId}::uuid
                from public.properties as property
               where property.id = ${item.propertyId}::uuid
              returning id, organization_id as "organizationId"`;
        if (!saved) {
          throw new FolioWriteError("that charge item could not be saved");
        }
        await recordWithin(tx, {
          organizationId: saved.organizationId,
          locationId: item.propertyId,
          actorId: userId,
          action: item.id ? CHARGE_ITEM_CHANGED : CHARGE_ITEM_CREATED,
          subjectType: "charge_item",
          subjectId: saved.id,
          context: {
            code: item.code.trim(),
            category: item.category,
            defaultAmountMinor: item.defaultAmountMinor,
            taxRuleId: item.taxRuleId,
            isActive: item.isActive ?? true,
          },
        });
        return { id: saved.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that charge item could not be saved");
      }
    });
  }

  // -------------------------------------------------------------------------
  // Posting
  // -------------------------------------------------------------------------

  /**
   * A charge with its tax, or neither (RANZ-80). The amount is what the desk
   * typed: the net when the rule is exclusive, the gross when inclusive. The
   * split is the database's, never this process's.
   */
  async function postTaxedCharge(
    userId: string,
    input: {
      folioId: string;
      description: string;
      amountMinor: number;
      taxRuleId: string | null;
      chargeItemId: string | null;
      idempotencyKey: string | null;
    },
  ): Promise<TaxedCharge> {
    assertWholeAmount(input.amountMinor);
    const description = input.description.trim();
    if (description.length < 1 || description.length > DESCRIPTION_MAX) {
      throw new FolioAmountError(
        `a description must be between 1 and ${DESCRIPTION_MAX} characters`,
      );
    }
    return inTx(userId, async (tx) => {
      const scope = await folioScope(
        tx,
        input.folioId,
        "that charge could not be posted",
      );
      try {
        const [row] = await tx.$queryRaw<
          {
            charge: string;
            tax: string | null;
            net: string;
            taxMinor: string;
          }[]
        >`
          select out_charge_line_id as "charge", out_tax_line_id as "tax",
                 out_net_minor::text as "net", out_tax_minor::text as "taxMinor"
            from app.post_taxed_charge(
              ${input.folioId}::uuid, ${description},
              ${input.amountMinor}::bigint, ${input.taxRuleId}::uuid,
              ${input.chargeItemId}::uuid, ${input.idempotencyKey})`;
        if (!row) throw new FolioWriteError("that charge could not be posted");
        await recordWithin(tx, {
          organizationId: scope.organizationId,
          locationId: scope.propertyId,
          actorId: userId,
          action: "folio.charge_posted",
          subjectType: "folio",
          subjectId: input.folioId,
          context: {
            lineId: row.charge,
            taxLineId: row.tax,
            netMinor: Number(row.net),
            taxMinor: Number(row.taxMinor),
            currency: scope.currency,
            description,
          },
        });
        return {
          chargeLineId: row.charge,
          taxLineId: row.tax,
          netMinor: Number(row.net),
          taxMinor: Number(row.taxMinor),
        };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that charge could not be posted");
      }
    });
  }

  /** A discount or a goodwill credit: money off what is owed, with a reason. */
  async function postAdjustment(
    userId: string,
    input: {
      folioId: string;
      kind: AdjustmentKind;
      amountMinor: number;
      reason: string;
      parentLineId: string | null;
      idempotencyKey: string | null;
    },
  ): Promise<{ lineId: string }> {
    assertWholeAmount(input.amountMinor);
    const reason = assertReason(input.reason);
    return inTx(userId, async (tx) => {
      const scope = await folioScope(
        tx,
        input.folioId,
        "that adjustment could not be posted",
      );
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.post_folio_adjustment(
            ${input.folioId}::uuid, ${input.kind}, ${input.amountMinor}::bigint,
            ${reason}, ${input.parentLineId}::uuid, ${input.idempotencyKey}) as id`;
        if (!row?.id) {
          throw new FolioWriteError("that adjustment could not be posted");
        }
        await recordWithin(tx, {
          organizationId: scope.organizationId,
          locationId: scope.propertyId,
          actorId: userId,
          action: adjustmentAction(input.kind),
          subjectType: "folio",
          subjectId: input.folioId,
          reason,
          context: {
            lineId: row.id,
            amountMinor: input.amountMinor,
            currency: scope.currency,
            parentLineId: input.parentLineId,
          },
        });
        return { lineId: row.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that adjustment could not be posted");
      }
    });
  }

  /** Money back to the Guest: never more than was paid and not yet refunded. */
  async function refundPayment(
    userId: string,
    input: {
      folioId: string;
      amountMinor: number;
      paymentMethod: PaymentMethod;
      reason: string;
      idempotencyKey: string | null;
    },
  ): Promise<{ lineId: string }> {
    assertWholeAmount(input.amountMinor);
    const reason = assertReason(input.reason, 180);
    return inTx(userId, async (tx) => {
      const scope = await folioScope(
        tx,
        input.folioId,
        "that refund could not be posted",
      );
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.refund_payment(
            ${input.folioId}::uuid, ${input.amountMinor}::bigint,
            ${input.paymentMethod}, ${reason}, ${input.idempotencyKey}) as id`;
        if (!row?.id) {
          throw new FolioWriteError("that refund could not be posted");
        }
        await recordWithin(tx, {
          organizationId: scope.organizationId,
          locationId: scope.propertyId,
          actorId: userId,
          action: "folio.refund_posted",
          subjectType: "folio",
          subjectId: input.folioId,
          reason,
          context: {
            lineId: row.id,
            amountMinor: input.amountMinor,
            currency: scope.currency,
            paymentMethod: input.paymentMethod,
          },
        });
        return { lineId: row.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that refund could not be posted");
      }
    });
  }

  // -------------------------------------------------------------------------
  // Split Folios
  // -------------------------------------------------------------------------

  async function openSplitFolio(
    userId: string,
    input: {
      stayId: string;
      label: string;
      billingPartyName: string;
      billingTaxId: string | null;
    },
  ): Promise<{ folioId: string }> {
    return inTx(userId, async (tx) => {
      try {
        const [opened] = await tx.$queryRaw<{ id: string }[]>`
          select app.open_split_folio(
            ${input.stayId}::uuid, ${input.label.trim()},
            ${input.billingPartyName.trim()}, ${input.billingTaxId}) as id`;
        // A second statement: the new row is not in the first one's snapshot.
        const [row] = opened
          ? await tx.$queryRaw<
              { id: string; organizationId: string; propertyId: string }[]
            >`
              select folio.id, folio.organization_id as "organizationId",
                     folio.property_id as "propertyId"
                from public.folios as folio
               where folio.id = ${opened.id}::uuid`
          : [];
        if (!row) throw new FolioWriteError("that Folio could not be opened");
        await recordWithin(tx, {
          organizationId: row.organizationId,
          locationId: row.propertyId,
          actorId: userId,
          action: "folio.split_opened",
          subjectType: "folio",
          subjectId: row.id,
          context: { stayId: input.stayId, label: input.label.trim() },
        });
        return { folioId: row.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that Folio could not be opened");
      }
    });
  }

  async function transferCharge(
    userId: string,
    input: {
      sourceFolioId: string;
      targetFolioId: string;
      chargeLineId: string;
      reason: string;
    },
  ): Promise<{ transferPairId: string }> {
    const reason = assertReason(input.reason, 140);
    return inTx(userId, async (tx) => {
      const scope = await folioScope(
        tx,
        input.sourceFolioId,
        "that charge could not be moved",
      );
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.transfer_folio_charge(
            ${input.sourceFolioId}::uuid, ${input.targetFolioId}::uuid,
            ${input.chargeLineId}::uuid, ${reason}) as id`;
        if (!row?.id)
          throw new FolioWriteError("that charge could not be moved");
        await recordWithin(tx, {
          organizationId: scope.organizationId,
          locationId: scope.propertyId,
          actorId: userId,
          action: "folio.charge_transferred",
          subjectType: "folio",
          subjectId: input.sourceFolioId,
          reason,
          context: {
            chargeLineId: input.chargeLineId,
            targetFolioId: input.targetFolioId,
            transferPairId: row.id,
          },
        });
        return { transferPairId: row.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that charge could not be moved");
      }
    });
  }

  async function reverseTransfer(
    userId: string,
    input: { transferPairId: string; reason: string },
  ): Promise<{ transferPairId: string }> {
    const reason = assertReason(input.reason, 140);
    return inTx(userId, async (tx) => {
      try {
        const [row] = await tx.$queryRaw<
          { id: string; organizationId: string; propertyId: string }[]
        >`
          select ${input.transferPairId}::uuid as id,
                 line.organization_id as "organizationId",
                 line.property_id as "propertyId"
            from public.folio_lines as line
           where line.transfer_pair_id = ${input.transferPairId}::uuid
           limit 1`;
        if (!row) throw new FolioWriteError("that move could not be undone");
        await tx.$queryRaw`
          select app.reverse_folio_transfer(${input.transferPairId}::uuid, ${reason})`;
        await recordWithin(tx, {
          organizationId: row.organizationId,
          locationId: row.propertyId,
          actorId: userId,
          action: "folio.transfer_reversed",
          subjectType: "folio_transfer",
          subjectId: input.transferPairId,
          reason,
          context: { transferPairId: input.transferPairId },
        });
        return { transferPairId: input.transferPairId };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that move could not be undone");
      }
    });
  }

  // -------------------------------------------------------------------------
  // Receipts
  // -------------------------------------------------------------------------

  /**
   * The Folio's receipt. Asking again with nothing new posted returns the same
   * number, so reloading the page never burns one.
   */
  async function issueReceipt(
    userId: string,
    folioId: string,
  ): Promise<ReceiptIssue> {
    return inTx(userId, async (tx) => {
      const scope = await folioScope(
        tx,
        folioId,
        "that receipt could not be issued",
      );
      // Issuing again with nothing new returns the receipt that exists, so the
      // audit record is written once, for the number that was actually issued.
      const known = await tx.$queryRaw<{ id: string }[]>`
        select id from public.folio_receipts where folio_id = ${folioId}::uuid`;
      try {
        const [row] = await tx.$queryRaw<
          { id: string; number: string; issuedAt: Date; balance: string }[]
        >`
          select out_receipt_id as "id", out_receipt_number as "number",
                 out_issued_at as "issuedAt", out_balance_minor::text as "balance"
            from app.issue_folio_receipt(${folioId}::uuid)`;
        if (!row) throw new FolioWriteError("that receipt could not be issued");
        if (!known.some((receipt) => receipt.id === row.id)) {
          await recordWithin(tx, {
            organizationId: scope.organizationId,
            locationId: scope.propertyId,
            actorId: userId,
            action: "folio.receipt_issued",
            subjectType: "folio",
            subjectId: folioId,
            context: { receiptId: row.id, receiptNumber: row.number },
          });
        }
        return {
          receiptId: row.id,
          receiptNumber: row.number,
          issuedAt: row.issuedAt,
          balanceMinor: Number(row.balance),
        };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that receipt could not be issued");
      }
    });
  }

  // -------------------------------------------------------------------------
  // Security deposits
  // -------------------------------------------------------------------------

  async function depositSummary(
    userId: string,
    stayId: string,
  ): Promise<DepositSummary | null> {
    return inTx(userId, async (tx) => {
      const events = await tx.$queryRaw<
        {
          id: string;
          eventType: DepositEventType;
          amountMinor: string;
          paymentMethod: PaymentMethod | null;
          reason: string | null;
          recordedAt: Date;
          currency: string;
        }[]
      >`
        select event.id, event.event_type as "eventType",
               event.amount_minor::text as "amountMinor",
               event.payment_method as "paymentMethod", event.reason,
               event.recorded_at as "recordedAt", trim(event.currency) as "currency"
          from public.security_deposit_events as event
         where event.stay_id = ${stayId}::uuid
         order by event.recorded_at desc, event.id`;
      const [latest] = events;
      if (!latest) return null;
      // Held is derived: what came in less what went out or was kept or applied.
      const held = events.reduce(
        (sum, event) =>
          sum +
          (event.eventType === "captured"
            ? Number(event.amountMinor)
            : -Number(event.amountMinor)),
        0,
      );
      const mapped: DepositEvent[] = events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        amountMinor: Number(event.amountMinor),
        paymentMethod: event.paymentMethod,
        reason: event.reason,
        recordedAt: event.recordedAt,
      }));
      return {
        stayId,
        currency: latest.currency,
        heldMinor: held,
        events: mapped,
      };
    });
  }

  async function recordDepositEvent(
    userId: string,
    input: {
      stayId: string;
      eventType: DepositEventType;
      amountMinor: number;
      paymentMethod: PaymentMethod | null;
      reason: string | null;
      idempotencyKey: string | null;
    },
  ): Promise<{ eventId: string }> {
    assertWholeAmount(input.amountMinor);
    return inTx(userId, async (tx) => {
      const [stay] = await tx.$queryRaw<
        { organizationId: string; propertyId: string }[]
      >`
        select organization_id as "organizationId", property_id as "propertyId"
          from public.stays where id = ${input.stayId}::uuid`;
      if (!stay)
        throw new FolioWriteError("that deposit could not be recorded");
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.record_deposit_event(
            ${input.stayId}::uuid, ${input.eventType}, ${input.amountMinor}::bigint,
            ${input.paymentMethod}, ${input.reason?.trim() ?? null},
            ${input.idempotencyKey}) as id`;
        if (!row?.id) {
          throw new FolioWriteError("that deposit could not be recorded");
        }
        await recordWithin(tx, {
          organizationId: stay.organizationId,
          locationId: stay.propertyId,
          actorId: userId,
          action: depositAction(input.eventType),
          subjectType: "stay",
          subjectId: input.stayId,
          ...(input.reason ? { reason: input.reason.trim() } : {}),
          context: {
            eventId: row.id,
            amountMinor: input.amountMinor,
            paymentMethod: input.paymentMethod,
          },
        });
        return { eventId: row.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that deposit could not be recorded");
      }
    });
  }

  // -------------------------------------------------------------------------
  // Cashier shifts
  // -------------------------------------------------------------------------

  /**
   * The currency a Property keeps its books in, which decides how many digits a
   * float or a count means. Read and never taken from a form, for the reason
   * `folioCurrency` gives. Null for a Property the viewer cannot reach.
   */
  async function propertyCurrency(
    userId: string,
    propertyId: string,
  ): Promise<string | null> {
    const [row] = await inTx(
      userId,
      (tx) =>
        tx.$queryRaw<{ currency: string }[]>`
        select trim(currency) as "currency"
          from public.properties where id = ${propertyId}::uuid`,
    );
    return row?.currency ?? null;
  }

  /** The Folio of a Stay a deposit event is recorded against, for its currency. */
  async function stayCurrency(
    userId: string,
    stayId: string,
  ): Promise<string | null> {
    const [row] = await inTx(
      userId,
      (tx) =>
        tx.$queryRaw<{ currency: string }[]>`
        select trim(folio.currency) as "currency"
          from public.folios as folio
         where folio.stay_id = ${stayId}::uuid and folio.is_primary`,
    );
    return row?.currency ?? null;
  }

  const shiftSelect = (tx: Tx, where: "mine" | "property", id: string) =>
    where === "mine"
      ? tx.$queryRaw<ShiftRow[]>`
          select shift.id, shift.property_id as "propertyId",
                 trim(shift.currency) as "currency", shift.status,
                 shift.opened_at as "openedAt",
                 shift.opening_float_minor::text as "openingFloatMinor",
                 shift.closed_at as "closedAt",
                 shift.expected_cash_minor::text as "expectedCashMinor",
                 shift.counted_cash_minor::text as "countedCashMinor",
                 shift.variance_minor::text as "varianceMinor",
                 shift.close_note as "closeNote",
                 case when shift.status = 'open'
                      then app.cashier_expected_cash(shift.id)::text end
                   as "expectedNowMinor"
            from public.cashier_shifts as shift
           where shift.property_id = ${id}::uuid
             and shift.cashier_user_id = app.current_user_id()
           order by shift.opened_at desc limit 10`
      : tx.$queryRaw<ShiftRow[]>`
          select shift.id, shift.property_id as "propertyId",
                 trim(shift.currency) as "currency", shift.status,
                 shift.opened_at as "openedAt",
                 shift.opening_float_minor::text as "openingFloatMinor",
                 shift.closed_at as "closedAt",
                 shift.expected_cash_minor::text as "expectedCashMinor",
                 shift.counted_cash_minor::text as "countedCashMinor",
                 shift.variance_minor::text as "varianceMinor",
                 shift.close_note as "closeNote",
                 case when shift.status = 'open'
                      then app.cashier_expected_cash(shift.id)::text end
                   as "expectedNowMinor"
            from public.cashier_shifts as shift
           where shift.property_id = ${id}::uuid
           order by shift.opened_at desc limit 30`;

  const toShift = (row: ShiftRow): CashierShift => ({
    ...row,
    openingFloatMinor: Number(row.openingFloatMinor),
    expectedCashMinor: nullableNumber(row.expectedCashMinor),
    countedCashMinor: nullableNumber(row.countedCashMinor),
    varianceMinor: nullableNumber(row.varianceMinor),
    expectedNowMinor: nullableNumber(row.expectedNowMinor),
  });

  /**
   * The caller's own shifts at a Property, newest first. The policy lets a
   * manager (`finance.manage_folio`) read everybody's, which `listShifts`
   * asks for; a cashier sees only their own either way.
   */
  async function myShifts(
    userId: string,
    propertyId: string,
  ): Promise<CashierShift[]> {
    const rows = await inTx(userId, (tx) =>
      shiftSelect(tx, "mine", propertyId),
    );
    return rows.map(toShift);
  }

  async function listShifts(
    userId: string,
    propertyId: string,
  ): Promise<CashierShift[]> {
    const rows = await inTx(userId, (tx) =>
      shiftSelect(tx, "property", propertyId),
    );
    return rows.map(toShift);
  }

  async function openShift(
    userId: string,
    input: { propertyId: string; openingFloatMinor: number },
  ): Promise<{ shiftId: string }> {
    if (
      !Number.isSafeInteger(input.openingFloatMinor) ||
      input.openingFloatMinor < 0
    ) {
      throw new FolioAmountError("a float is a whole number, zero or more");
    }
    return inTx(userId, async (tx) => {
      const [property] = await tx.$queryRaw<{ organizationId: string }[]>`
        select organization_id as "organizationId"
          from public.properties where id = ${input.propertyId}::uuid`;
      if (!property)
        throw new FolioWriteError("that shift could not be opened");
      try {
        const [row] = await tx.$queryRaw<{ id: string }[]>`
          select app.open_cashier_shift(
            ${input.propertyId}::uuid, ${input.openingFloatMinor}::bigint) as id`;
        if (!row?.id)
          throw new FolioWriteError("that shift could not be opened");
        await recordWithin(tx, {
          organizationId: property.organizationId,
          locationId: input.propertyId,
          actorId: userId,
          action: "cashier_shift.opened",
          subjectType: "cashier_shift",
          subjectId: row.id,
          context: { openingFloatMinor: input.openingFloatMinor },
        });
        return { shiftId: row.id };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that shift could not be opened");
      }
    });
  }

  async function closeShift(
    userId: string,
    input: { shiftId: string; countedCashMinor: number; note: string | null },
  ): Promise<{
    expectedCashMinor: number;
    countedCashMinor: number;
    varianceMinor: number;
  }> {
    if (
      !Number.isSafeInteger(input.countedCashMinor) ||
      input.countedCashMinor < 0
    ) {
      throw new FolioAmountError("a count is a whole number, zero or more");
    }
    return inTx(userId, async (tx) => {
      const [shift] = await tx.$queryRaw<
        { organizationId: string; propertyId: string }[]
      >`
        select organization_id as "organizationId", property_id as "propertyId"
          from public.cashier_shifts where id = ${input.shiftId}::uuid`;
      if (!shift) throw new FolioWriteError("that shift could not be closed");
      try {
        const [row] = await tx.$queryRaw<
          { expected: string; counted: string; variance: string }[]
        >`
          select out_expected_cash_minor::text as "expected",
                 out_counted_cash_minor::text as "counted",
                 out_variance_minor::text as "variance"
            from app.close_cashier_shift(
              ${input.shiftId}::uuid, ${input.countedCashMinor}::bigint,
              ${input.note?.trim() || null})`;
        if (!row) throw new FolioWriteError("that shift could not be closed");
        await recordWithin(tx, {
          organizationId: shift.organizationId,
          locationId: shift.propertyId,
          actorId: userId,
          action: "cashier_shift.closed",
          subjectType: "cashier_shift",
          subjectId: input.shiftId,
          // A drawer that is out says why; the note is the reason on record.
          ...(input.note?.trim() && input.note.trim().length >= REASON_MIN
            ? { reason: input.note.trim() }
            : {}),
          context: {
            expectedCashMinor: Number(row.expected),
            countedCashMinor: Number(row.counted),
            varianceMinor: Number(row.variance),
          },
        });
        return {
          expectedCashMinor: Number(row.expected),
          countedCashMinor: Number(row.counted),
          varianceMinor: Number(row.variance),
        };
      } catch (error: unknown) {
        if (error instanceof FolioWriteError) throw error;
        return refusal(error, "that shift could not be closed");
      }
    });
  }

  return {
    listTaxRules,
    saveTaxRule,
    listChargeItems,
    saveChargeItem,
    postTaxedCharge,
    postAdjustment,
    refundPayment,
    openSplitFolio,
    transferCharge,
    reverseTransfer,
    issueReceipt,
    depositSummary,
    recordDepositEvent,
    propertyCurrency,
    stayCurrency,
    myShifts,
    listShifts,
    openShift,
    closeShift,
  };
}

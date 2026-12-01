"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import {
  PROCUREMENT_LIMITS,
  ProcurementInputError,
  ProcurementRefusedError,
  SUPPLIER_STATUSES,
  type OrderLineInput,
  type ReceiptLineInput,
  type RequisitionLineInput,
  type SupplierStatus,
} from "@ranza/adapter-procurement";
import { parseDecimal, toMinorUnits } from "../lib/amount";
import { toMilli } from "../lib/quantity";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import { currentViewer } from "./viewer";

/**
 * Procurement commands from the Workspace (RANZ-3C).
 *
 * Every command goes through the composition root under the acting user's
 * context, and the database decides whether it lands: the five gates, the
 * receiving guards, the stock ledger and the audit record are its. Nothing here
 * checks a permission. An outcome carries no English; the component chooses
 * the copy from `status`.
 *
 * Receiving and returning goods, approving a variance and booking an invoice to
 * payables are consequential, so each is refused unless the form says it was
 * confirmed. The dialogs are the only thing that sets that, but a hand-made
 * post gets the same answer a stale page does.
 */

export type ProcurementOutcomeStatus =
  | "idle"
  | "done"
  /** Something typed is outside what the module accepts; `field` names it. */
  | "invalid"
  /** A permission, a gate, or a page older than the truth: said alike. */
  | "refused"
  | "overReceipt"
  | "keyReused"
  | "wrongState"
  | "badLines"
  | "overReturn"
  | "retired"
  | "itemMissing"
  | "reasonRequired"
  | "currencyMismatch"
  | "insufficient"
  | "duplicate"
  /** A fault nobody planned for, recorded and said as a fault. */
  | "failed";

export interface ProcurementOutcome {
  status: ProcurementOutcomeStatus;
  field?: string;
  /** The row a command made, or what an order became on submit. */
  id?: string;
  orderStatus?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const REASONS: Record<string, ProcurementOutcomeStatus> = {
  not_permitted: "refused",
  over_receipt: "overReceipt",
  key_reused: "keyReused",
  wrong_state: "wrongState",
  bad_lines: "badLines",
  over_return: "overReturn",
  retired: "retired",
  item_missing: "itemMissing",
  reason_required: "reasonRequired",
  currency_mismatch: "currencyMismatch",
  insufficient_stock: "insufficient",
  duplicate: "duplicate",
};

function named(error: unknown, name: string): error is Error {
  return error instanceof Error && error.name === name;
}

/**
 * What a failure becomes. A refusal the module raises on purpose has a status
 * of its own; anything else is a defect, recorded by kind (never the message,
 * which a database error fills with the failing row) and said as one.
 */
function outcomeOf(error: unknown, operation: string): ProcurementOutcome {
  if (
    error instanceof ProcurementInputError ||
    named(error, "ProcurementInputError")
  ) {
    const { field } = error as Error & { field?: unknown };
    return typeof field === "string"
      ? { status: "invalid", field }
      : { status: "invalid" };
  }
  if (
    error instanceof ProcurementRefusedError ||
    named(error, "ProcurementRefusedError")
  ) {
    const { reason } = error as Error & { reason?: unknown };
    telemetry().logger.info("procurement.command_refused", {
      operation,
      meta: { reason: String(reason) },
    });
    return { status: REASONS[String(reason)] ?? "refused" };
  }
  telemetry().logger.error("procurement.command_failed", {
    operation,
    meta: { errorName: error instanceof Error ? error.name : typeof error },
  });
  return { status: "failed" };
}

function text(form: FormData, field: string): string {
  return String(form.get(field) ?? "").trim();
}

function optional(form: FormData, field: string): string | undefined {
  const value = text(form, field);
  return value === "" ? undefined : value;
}

interface Context {
  locale: string;
  actor: string;
}

/**
 * Runs one command for the signed-in viewer after the locale and the ids it
 * carries have been checked. A malformed form is `invalid`, not a crash; no
 * viewer is `refused`, which is what a viewer with no reach gets anyway.
 */
async function run(
  operation: string,
  form: FormData,
  ids: readonly string[],
  command: (context: Context) => Promise<Partial<ProcurementOutcome>>,
  options: { confirmed?: boolean } = {},
): Promise<ProcurementOutcome> {
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return { status: "invalid" };
  if (!ids.every((id) => UUID.test(id))) return { status: "invalid" };
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused" };
  if (options.confirmed && text(form, "confirmed") !== "true") {
    return { status: "invalid", field: "confirmed" };
  }
  try {
    const result = await command({ locale, actor: viewer.userId });
    revalidatePath(`/${locale}/procurement`);
    return { status: "done", ...result };
  } catch (error: unknown) {
    // A refusal usually means the page is older than the truth.
    revalidatePath(`/${locale}/procurement`);
    return outcomeOf(error, operation);
  }
}

function keyOf(form: FormData): string | undefined {
  const key = text(form, "key");
  return key === ""
    ? undefined
    : `workspace:${key}`.slice(0, PROCUREMENT_LIMITS.idempotencyKey.max);
}

function scopeOf(form: FormData) {
  return {
    organizationId: text(form, "organizationId"),
    propertyId: text(form, "propertyId"),
  };
}

function dateOf(form: FormData, field: string): string | undefined {
  const value = text(form, field);
  if (value === "") return undefined;
  if (!DATE.test(value)) {
    throw new ProcurementInputError("a date is year-month-day", field);
  }
  return value;
}

/** The `lines` field: a JSON list the dialogs build, each a bag of typed strings. */
function typedLines(form: FormData): Record<string, string>[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text(form, "lines"));
  } catch (error: unknown) {
    if (error instanceof SyntaxError) {
      throw new ProcurementInputError("the lines are a list", "lines");
    }
    throw error;
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length === 0 ||
    parsed.length > PROCUREMENT_LIMITS.lines.max
  ) {
    throw new ProcurementInputError("the lines are a list", "lines");
  }
  return parsed.map((entry): Record<string, string> => {
    if (typeof entry !== "object" || entry === null) {
      throw new ProcurementInputError("a line is an object", "lines");
    }
    return Object.fromEntries(
      Object.entries(entry).map(([key, value]) => [key, String(value ?? "")]),
    );
  });
}

function quantityIn(line: Record<string, string>, locale: string): number {
  const milli = toMilli(line.quantity ?? "", locale);
  if (milli === null || milli <= 0) {
    throw new ProcurementInputError("a quantity is above zero", "quantity");
  }
  return milli;
}

function priceIn(
  line: Record<string, string>,
  field: string,
  currency: string,
  locale: string,
): number {
  const minor = toMinorUnits(line[field] ?? "0", currency, locale);
  if (minor === null) {
    throw new ProcurementInputError("a price is an amount", "unitPrice");
  }
  return minor;
}

/** A percentage typed as `10` or `7,5` as basis points: 1000 and 750. */
function basisPointsIn(value: string | undefined, locale: string): number {
  const parsed = parseDecimal(value && value !== "" ? value : "0", 2, locale);
  if (!parsed.ok) {
    throw new ProcurementInputError("a rate is a percentage", "tax");
  }
  return parsed.minor;
}

function orderLines(form: FormData, locale: string): OrderLineInput[] {
  const currency = text(form, "currency").toUpperCase();
  return typedLines(form).map((line) => ({
    itemId: line.itemId ?? "",
    quantityMilli: quantityIn(line, locale),
    unitPriceMinor: priceIn(line, "unitPrice", currency, locale),
    taxBps: basisPointsIn(line.tax, locale),
    ...(line.tolerance
      ? { toleranceBps: basisPointsIn(line.tolerance, locale) }
      : {}),
  }));
}

function requisitionLines(
  form: FormData,
  locale: string,
): RequisitionLineInput[] {
  const currency = text(form, "currency").toUpperCase();
  return typedLines(form).map((line) => ({
    ...(line.itemId ? { itemId: line.itemId } : {}),
    ...(line.description ? { description: line.description } : {}),
    quantityMilli: quantityIn(line, locale),
    estimatedUnitPriceMinor: priceIn(line, "unitPrice", currency, locale),
  }));
}

function receivedLines(form: FormData, locale: string): ReceiptLineInput[] {
  return typedLines(form)
    .filter((line) => (line.quantity ?? "").trim() !== "")
    .map((line) => ({
      purchaseOrderLineId: line.lineId ?? "",
      quantityMilli: quantityIn(line, locale),
    }));
}

export async function saveSupplier(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const organizationId = text(form, "organizationId");
  const supplierId = text(form, "supplierId");
  return run(
    "procurement.save_supplier",
    form,
    supplierId === "" ? [organizationId] : [organizationId, supplierId],
    async ({ actor }) => {
      const terms = text(form, "paymentTermsDays");
      const days = terms === "" ? undefined : Number(terms);
      if (days !== undefined && !Number.isInteger(days)) {
        throw new ProcurementInputError("terms are whole days", "paymentTerms");
      }
      const details = {
        name: text(form, "name"),
        taxId: optional(form, "taxId"),
        contactName: optional(form, "contactName"),
        email: optional(form, "email"),
        phone: optional(form, "phone"),
        paymentTermsDays: days,
      };
      const { procurement } = getComposition();
      if (supplierId === "") {
        return procurement.createSupplier(actor, {
          organizationId,
          code: text(form, "code"),
          defaultCurrency: optional(form, "currency")?.toUpperCase(),
          ...details,
        });
      }
      const status = text(form, "status") as SupplierStatus;
      await procurement.updateSupplier(actor, supplierId, {
        ...details,
        ...(SUPPLIER_STATUSES.includes(status) ? { status } : {}),
      });
      return {};
    },
  );
}

export async function setSupplierStatus(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const supplierId = text(form, "supplierId");
  return run(
    "procurement.set_supplier_status",
    form,
    [supplierId],
    async ({ actor }) => {
      const status = text(form, "status") as SupplierStatus;
      if (!SUPPLIER_STATUSES.includes(status)) {
        throw new ProcurementInputError("that status is not known", "status");
      }
      await getComposition().procurement.updateSupplier(actor, supplierId, {
        status,
      });
      return {};
    },
  );
}

export async function setApprovalThreshold(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const organizationId = text(form, "organizationId");
  return run(
    "procurement.set_threshold",
    form,
    [organizationId],
    async ({ actor, locale }) => {
      const currency = text(form, "currency").toUpperCase();
      const minor = toMinorUnits(
        text(form, "threshold") || "0",
        currency,
        locale,
      );
      if (minor === null) {
        throw new ProcurementInputError(
          "a threshold is an amount",
          "threshold",
        );
      }
      await getComposition().procurement.setApprovalThreshold(
        actor,
        organizationId,
        currency,
        minor,
      );
      return {};
    },
  );
}

export async function raiseRequisition(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const scope = scopeOf(form);
  return run(
    "procurement.raise_requisition",
    form,
    [scope.organizationId, scope.propertyId],
    async ({ actor, locale }) =>
      getComposition().procurement.raiseRequisition(actor, scope, {
        currency: text(form, "currency").toUpperCase(),
        neededBy: dateOf(form, "neededBy"),
        notes: optional(form, "notes"),
        lines: requisitionLines(form, locale),
      }),
  );
}

/** Submit, approve, reject or convert one requisition. */
export async function requisitionAction(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const requisitionId = text(form, "requisitionId");
  const kind = text(form, "kind");
  const supplierId = text(form, "supplierId");
  return run(
    `procurement.requisition_${kind}`,
    form,
    kind === "convert" ? [requisitionId, supplierId] : [requisitionId],
    async ({ actor }) => {
      const { procurement } = getComposition();
      switch (kind) {
        case "submit":
          await procurement.submitRequisition(actor, requisitionId);
          return {};
        case "approve":
          await procurement.decideRequisition(actor, requisitionId, {
            approve: true,
            reason: optional(form, "reason"),
          });
          return {};
        case "reject":
          await procurement.decideRequisition(actor, requisitionId, {
            approve: false,
            reason: text(form, "reason"),
          });
          return {};
        case "convert":
          return procurement.convertRequisition(
            actor,
            requisitionId,
            supplierId,
            dateOf(form, "expectedOn"),
          );
        default:
          throw new ProcurementInputError("that action is not known", "kind");
      }
    },
  );
}

export async function createOrder(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const scope = scopeOf(form);
  const supplierId = text(form, "supplierId");
  return run(
    "procurement.create_order",
    form,
    [scope.organizationId, scope.propertyId, supplierId],
    async ({ actor, locale }) =>
      getComposition().procurement.createOrder(actor, scope, {
        supplierId,
        currency: text(form, "currency").toUpperCase(),
        expectedOn: dateOf(form, "expectedOn"),
        notes: optional(form, "notes"),
        lines: orderLines(form, locale),
      }),
  );
}

/** Submit, approve, cancel or close one order. */
export async function orderAction(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const orderId = text(form, "orderId");
  const kind = text(form, "kind");
  return run(
    `procurement.order_${kind}`,
    form,
    [orderId],
    async ({ actor }) => {
      const { procurement } = getComposition();
      switch (kind) {
        case "submit": {
          const { status } = await procurement.submitOrder(actor, orderId);
          return { orderStatus: status };
        }
        case "approve":
          await procurement.approveOrder(actor, orderId);
          return {};
        case "cancel":
          await procurement.cancelOrder(actor, orderId, text(form, "reason"));
          return {};
        case "close":
          await procurement.closeOrder(
            actor,
            orderId,
            optional(form, "reason"),
          );
          return {};
        default:
          throw new ProcurementInputError("that action is not known", "kind");
      }
    },
  );
}

/** Goods in against an order (`kind` receive) or back to the supplier (`kind` return). */
export async function postGoods(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const orderId = text(form, "orderId");
  const locationId = text(form, "locationId");
  const kind = text(form, "kind");
  return run(
    `procurement.goods_${kind}`,
    form,
    [orderId, locationId],
    async ({ actor, locale }) => {
      const { procurement } = getComposition();
      const lines = receivedLines(form, locale);
      if (lines.length === 0) {
        throw new ProcurementInputError("a quantity is above zero", "quantity");
      }
      if (kind === "return") {
        return procurement.returnGoods(actor, {
          purchaseOrderId: orderId,
          locationId,
          reason: text(form, "reason"),
          lines,
          idempotencyKey: keyOf(form),
        });
      }
      return procurement.receiveGoods(actor, {
        purchaseOrderId: orderId,
        locationId,
        deliveryNote: optional(form, "deliveryNote"),
        lines,
        idempotencyKey: keyOf(form),
      });
    },
    { confirmed: true },
  );
}

export async function recordInvoice(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const orderId = text(form, "orderId");
  return run(
    "procurement.record_invoice",
    form,
    [orderId],
    async ({ actor, locale }) => {
      const currency = text(form, "currency").toUpperCase();
      const subtotal = toMinorUnits(text(form, "subtotal"), currency, locale);
      const tax = toMinorUnits(text(form, "tax") || "0", currency, locale);
      if (subtotal === null) {
        throw new ProcurementInputError("a subtotal is an amount", "subtotal");
      }
      if (tax === null) {
        throw new ProcurementInputError("tax is an amount", "tax");
      }
      return getComposition().procurement.recordInvoice(actor, {
        purchaseOrderId: orderId,
        invoiceNumber: text(form, "invoiceNumber"),
        invoiceDate: dateOf(form, "invoiceDate") ?? "",
        subtotalMinor: subtotal,
        taxMinor: tax,
      });
    },
  );
}

/** Approve, dispute, void or book to payables one invoice. */
export async function invoiceAction(
  _previous: ProcurementOutcome,
  form: FormData,
): Promise<ProcurementOutcome> {
  const invoiceId = text(form, "invoiceId");
  const kind = text(form, "kind");
  return run(
    `procurement.invoice_${kind}`,
    form,
    [invoiceId],
    async ({ actor }) => {
      const { procurement } = getComposition();
      switch (kind) {
        case "approve":
          await procurement.approveInvoice(
            actor,
            invoiceId,
            optional(form, "reason"),
          );
          return {};
        case "dispute":
          await procurement.disputeInvoice(
            actor,
            invoiceId,
            text(form, "reason"),
          );
          return {};
        case "void":
          await procurement.voidInvoice(actor, invoiceId, text(form, "reason"));
          return {};
        case "book":
          return procurement
            .bookInvoiceToPayables(actor, invoiceId)
            .then(({ billId }) => ({ id: billId }));
        default:
          throw new ProcurementInputError("that action is not known", "kind");
      }
    },
    kind === "book" ? { confirmed: true } : {},
  );
}

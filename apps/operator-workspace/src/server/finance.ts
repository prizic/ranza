"use server";

import { revalidatePath } from "next/cache";
import {
  CHARGE_CATEGORIES,
  PAYMENT_METHODS,
  type AdjustmentKind,
  type ChargeCategory,
  type DepositEventType,
  type PaymentMethod,
} from "@ranza/folios";
import { isSupportedLocale } from "@ranza/i18n";
import { parseAmount, type AmountFault } from "../lib/amount";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * The Finance screen's writes.
 *
 * Same funnel as every read (ADR 0007): the session is resolved here and the
 * module runs the work inside a request context. Nothing on this path asks
 * whether the viewer may do it — the row-level policies answer that, and an
 * application check in front of them would be the weaker of the two.
 *
 * An amount is parsed by `lib/amount`, the one rule every money field in the
 * Workspace uses — Arabic-Indic digits included — rather than a copy of it
 * that drifts (FO-S2-05).
 */

/**
 * What the form shows afterwards.
 *
 * Each outcome a person can correct has its own word, so the form can say what
 * to change and the fields keep what was typed (RANZ-54). `refused` covers
 * every reason the write did not happen that the viewer cannot correct: out of
 * reach, the Folio is closed, the line is already reversed, none of it exists.
 * One outcome on purpose, because telling them apart would confirm that a
 * Folio the viewer cannot see is there.
 */
export type FinanceOutcome =
  | "idle"
  | "done"
  | "refused"
  | "amountFormat"
  | "amountDecimals"
  | "amountSize"
  | "amountZero"
  | "descriptionRequired"
  | "descriptionTooLong"
  | "methodRequired"
  | "reasonTooShort"
  | "reasonTooLong"
  | "overCap"
  | "unavailable"
  | "alreadyDone"
  | "hasDependents"
  | "shiftState"
  | "labelRequired"
  | "partyRequired"
  | "codeFormat"
  | "nameRequired"
  | "kindRequired";

/**
 * An id the Finance form rendered. Anything else is a hand-made post, refused
 * here rather than reaching `::uuid` and being logged as an incident.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DESCRIPTION_MAX = 200;
const REASON_MIN = 3;

/**
 * What a failed write says. A refusal the module raised is the answer, not an
 * incident. Anything else — a lost connection, a schema that moved — is shown
 * the same way and recorded, as the front desk's commands do (FO-S9-04).
 *
 * A Folio amount error here means a rule this file checks first was missed:
 * that is a defect in this file, so it is recorded like one.
 */
function failed(
  command: string,
  subject: Record<string, string>,
  error: unknown,
): FinanceOutcome {
  // By name and not by class: a Server Action is bundled apart from the page
  // that built the module, so the same class can be two and `instanceof` says
  // no about a refusal that plainly is one. `FolioAmountError` has a name of
  // its own, which is how it stays the one recorded.
  const name = error instanceof Error ? error.name : "";
  if (name !== "FolioWriteError" && name !== "FolioRuleError") {
    console.error(`${command} failed unexpectedly`, subject, error);
    return "refused";
  }
  // A billing rule that can be named without confirming anything the viewer
  // could not already see: each is raised after the access checks passed.
  const rule = (error as { rule?: string }).rule;
  const cause = (error as { cause?: unknown }).cause;
  console.warn(`${command} refused`, {
    ...subject,
    name,
    rule,
    cause: cause instanceof Error ? cause.message : undefined,
  });
  return rule !== undefined && rule in RULE_OUTCOMES
    ? RULE_OUTCOMES[rule as keyof typeof RULE_OUTCOMES]
    : "refused";
}

const RULE_OUTCOMES = {
  cap: "overCap",
  unavailable: "unavailable",
  done: "alreadyDone",
  dependent: "hasDependents",
  shift: "shiftState",
  input: "refused",
  scope: "refused",
  readiness: "refused",
} as const satisfies Record<string, FinanceOutcome>;

const AMOUNT_FAULTS: Record<AmountFault, FinanceOutcome> = {
  format: "amountFormat",
  decimals: "amountDecimals",
  size: "amountSize",
};

type Typed<T> = { ok: true; value: T } | { ok: false; outcome: FinanceOutcome };

/** The amount field, in the language of the screen it was typed on. */
function typedAmount(
  form: FormData,
  locale: string,
  currency: string,
): Typed<number> {
  const parsed = parseAmount(
    String(form.get("amount") ?? ""),
    currency,
    locale,
  );
  if (!parsed.ok) return { ok: false, outcome: AMOUNT_FAULTS[parsed.fault] };
  return parsed.minor > 0
    ? { ok: true, value: parsed.minor }
    : { ok: false, outcome: "amountZero" };
}

/**
 * The currency the Folio is kept in, which decides how many digits an amount
 * means (ADR 0015). Never the form's: the form carries one as a hidden input to
 * show the person, and a caller that names another would rescale what is posted
 * (FO-DIFF-01). Null for a Folio the viewer cannot reach, which the callers
 * answer as every other refusal.
 *
 * A lookup that throws is a defect here and is recorded like one, then shown as
 * the refusal it is to the person.
 */
async function storedCurrency(
  userId: string,
  folioId: string,
): Promise<string | null> {
  try {
    return await getComposition().folios.folioCurrency(userId, folioId);
  } catch (error) {
    failed("folioCurrency", { folioId }, error);
    return null;
  }
}

function typedDescription(form: FormData): Typed<string> {
  const description = String(form.get("description") ?? "").trim();
  if (description.length === 0) {
    return { ok: false, outcome: "descriptionRequired" };
  }
  return description.length > DESCRIPTION_MAX
    ? { ok: false, outcome: "descriptionTooLong" }
    : { ok: true, value: description };
}

export async function postCharge(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  const folioId = String(form.get("folio") ?? "");
  if (!UUID.test(folioId)) return "refused";
  const description = typedDescription(form);
  if (!description.ok) return description.outcome;
  const currency = await storedCurrency(viewer.userId, folioId);
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;

  try {
    await getComposition().folios.postCharge(viewer.userId, {
      amountMinor: amount.value,
      description: description.value,
      folioId,
    });
  } catch (error) {
    return failed("postCharge", { folioId }, error);
  }

  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function postPayment(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  const folioId = String(form.get("folio") ?? "");
  if (!UUID.test(folioId)) return "refused";
  const paymentMethod = String(form.get("paymentMethod") ?? "");
  if (!PAYMENT_METHODS.includes(paymentMethod as PaymentMethod)) {
    return "methodRequired";
  }
  const description = typedDescription(form);
  if (!description.ok) return description.outcome;
  const currency = await storedCurrency(viewer.userId, folioId);
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;

  try {
    await getComposition().folios.postPayment(viewer.userId, {
      amountMinor: amount.value,
      description: description.value,
      folioId,
      paymentMethod: paymentMethod as PaymentMethod,
    });
  } catch (error) {
    return failed("postPayment", { folioId }, error);
  }

  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function reverseLine(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  const lineId = String(form.get("line") ?? "");
  if (!UUID.test(lineId)) return "refused";
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < REASON_MIN) return "reasonTooShort";
  if (reason.length > DESCRIPTION_MAX) return "reasonTooLong";
  try {
    await getComposition().folios.reverseLine(viewer.userId, lineId, reason);
  } catch (error) {
    return failed("reverseLine", { lineId }, error);
  }

  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function closeFolio(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  const folioId = String(form.get("folio") ?? "");
  if (!UUID.test(folioId)) return "refused";
  try {
    await getComposition().folios.closeFolio(viewer.userId, folioId);
  } catch (error) {
    return failed("closeFolio", { folioId }, error);
  }

  revalidatePath(`/${locale}/finance`);
  return "done";
}

// ---------------------------------------------------------------------------
// Taxes, discounts, refunds, split Folios, deposits and shifts (ADR 0072)
// ---------------------------------------------------------------------------

/** A key the form minted once per opening, so a double press posts once. */
function typedKey(form: FormData): string | null {
  const key = String(form.get("key") ?? "");
  return /^[A-Za-z0-9-]{8,120}$/.test(key) ? key : null;
}

function optionalId(form: FormData, name: string): string | null | "bad" {
  const value = String(form.get(name) ?? "");
  if (value === "") return null;
  return UUID.test(value) ? value : "bad";
}

function typedReason(form: FormData, max: number): Typed<string> {
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < REASON_MIN)
    return { ok: false, outcome: "reasonTooShort" };
  return reason.length > max
    ? { ok: false, outcome: "reasonTooLong" }
    : { ok: true, value: reason };
}

function typedLocale(form: FormData): string | null {
  const locale = String(form.get("locale") ?? "");
  return isSupportedLocale(locale) ? locale : null;
}

/** A charge off the catalogue or typed in, with the tax rule the desk chose. */
export async function postTaxedCharge(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const folioId = String(form.get("folio") ?? "");
  const taxRuleId = optionalId(form, "taxRule");
  const chargeItemId = optionalId(form, "item");
  if (!UUID.test(folioId) || taxRuleId === "bad" || chargeItemId === "bad") {
    return "refused";
  }
  const description = typedDescription(form);
  if (!description.ok) return description.outcome;
  const currency = await storedCurrency(viewer.userId, folioId);
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;
  try {
    await getComposition().folios.postTaxedCharge(viewer.userId, {
      folioId,
      description: description.value,
      amountMinor: amount.value,
      taxRuleId,
      chargeItemId,
      idempotencyKey: typedKey(form),
    });
  } catch (error) {
    return failed("postTaxedCharge", { folioId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function postAdjustment(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const folioId = String(form.get("folio") ?? "");
  const kind = String(form.get("kind") ?? "");
  const parentLineId = optionalId(form, "parent");
  if (!UUID.test(folioId) || parentLineId === "bad") return "refused";
  if (kind !== "discount" && kind !== "credit") return "kindRequired";
  const reason = typedReason(form, DESCRIPTION_MAX);
  if (!reason.ok) return reason.outcome;
  const currency = await storedCurrency(viewer.userId, folioId);
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;
  try {
    await getComposition().folios.postAdjustment(viewer.userId, {
      folioId,
      kind: kind as AdjustmentKind,
      amountMinor: amount.value,
      reason: reason.value,
      parentLineId,
      idempotencyKey: typedKey(form),
    });
  } catch (error) {
    return failed("postAdjustment", { folioId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function refundPayment(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const folioId = String(form.get("folio") ?? "");
  if (!UUID.test(folioId)) return "refused";
  const paymentMethod = String(form.get("paymentMethod") ?? "");
  if (!PAYMENT_METHODS.includes(paymentMethod as PaymentMethod)) {
    return "methodRequired";
  }
  const reason = typedReason(form, 180);
  if (!reason.ok) return reason.outcome;
  const currency = await storedCurrency(viewer.userId, folioId);
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;
  try {
    await getComposition().folios.refundPayment(viewer.userId, {
      folioId,
      amountMinor: amount.value,
      paymentMethod: paymentMethod as PaymentMethod,
      reason: reason.value,
      idempotencyKey: typedKey(form),
    });
  } catch (error) {
    return failed("refundPayment", { folioId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function openSplitFolio(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const stayId = String(form.get("stay") ?? "");
  if (!UUID.test(stayId)) return "refused";
  const label = String(form.get("label") ?? "").trim();
  const party = String(form.get("party") ?? "").trim();
  const taxId = String(form.get("taxId") ?? "").trim();
  if (label.length < 1 || label.length > 60) return "labelRequired";
  if (party.length < 1 || party.length > 120) return "partyRequired";
  try {
    await getComposition().folios.openSplitFolio(viewer.userId, {
      stayId,
      label,
      billingPartyName: party,
      billingTaxId: taxId === "" ? null : taxId,
    });
  } catch (error) {
    return failed("openSplitFolio", { stayId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function transferCharge(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const sourceFolioId = String(form.get("folio") ?? "");
  const targetFolioId = String(form.get("target") ?? "");
  const chargeLineId = String(form.get("line") ?? "");
  if (
    ![sourceFolioId, targetFolioId, chargeLineId].every((id) => UUID.test(id))
  ) {
    return "refused";
  }
  const reason = typedReason(form, 140);
  if (!reason.ok) return reason.outcome;
  try {
    await getComposition().folios.transferCharge(viewer.userId, {
      sourceFolioId,
      targetFolioId,
      chargeLineId,
      reason: reason.value,
    });
  } catch (error) {
    return failed("transferCharge", { sourceFolioId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function reverseTransfer(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const transferPairId = String(form.get("pair") ?? "");
  if (!UUID.test(transferPairId)) return "refused";
  const reason = typedReason(form, 140);
  if (!reason.ok) return reason.outcome;
  try {
    await getComposition().folios.reverseTransfer(viewer.userId, {
      transferPairId,
      reason: reason.value,
    });
  } catch (error) {
    return failed("reverseTransfer", { transferPairId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

const DEPOSIT_EVENTS: readonly DepositEventType[] = [
  "captured",
  "deducted",
  "refunded",
  "applied_to_folio",
];

export async function recordDepositEvent(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const stayId = String(form.get("stay") ?? "");
  const eventType = String(form.get("eventType") ?? "") as DepositEventType;
  if (!UUID.test(stayId)) return "refused";
  if (!DEPOSIT_EVENTS.includes(eventType)) return "kindRequired";
  const movesCash = eventType === "captured" || eventType === "refunded";
  const paymentMethod = String(form.get("paymentMethod") ?? "");
  if (movesCash && !PAYMENT_METHODS.includes(paymentMethod as PaymentMethod)) {
    return "methodRequired";
  }
  const reasonText = String(form.get("reason") ?? "").trim();
  // Keeping somebody's money needs a stated reason; any other event may say one.
  if (eventType === "deducted" || reasonText !== "") {
    const reason = typedReason(form, 180);
    if (!reason.ok) return reason.outcome;
  }
  let currency: string | null;
  try {
    currency = await getComposition().folios.stayCurrency(
      viewer.userId,
      stayId,
    );
  } catch (error) {
    failed("stayCurrency", { stayId }, error);
    return "refused";
  }
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;
  try {
    await getComposition().folios.recordDepositEvent(viewer.userId, {
      stayId,
      eventType,
      amountMinor: amount.value,
      paymentMethod: movesCash ? (paymentMethod as PaymentMethod) : null,
      reason: reasonText === "" ? null : reasonText,
      idempotencyKey: typedKey(form),
    });
  } catch (error) {
    return failed("recordDepositEvent", { stayId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

/** Zero is a count: an empty drawer, or a float of nothing. */
function typedWholeAmount(
  form: FormData,
  name: string,
  locale: string,
  currency: string,
): Typed<number> {
  const parsed = parseAmount(String(form.get(name) ?? ""), currency, locale);
  return parsed.ok
    ? { ok: true, value: parsed.minor }
    : { ok: false, outcome: AMOUNT_FAULTS[parsed.fault] };
}

export async function openCashierShift(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const propertyId = String(form.get("property") ?? "");
  if (!UUID.test(propertyId)) return "refused";
  const currency = await getComposition().folios.propertyCurrency(
    viewer.userId,
    propertyId,
  );
  if (currency === null) return "refused";
  const float = typedWholeAmount(form, "float", locale, currency);
  if (!float.ok) return float.outcome;
  try {
    await getComposition().folios.openShift(viewer.userId, {
      propertyId,
      openingFloatMinor: float.value,
    });
  } catch (error) {
    return failed("openCashierShift", { propertyId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

export async function closeCashierShift(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const propertyId = String(form.get("property") ?? "");
  const shiftId = String(form.get("shift") ?? "");
  if (!UUID.test(propertyId) || !UUID.test(shiftId)) return "refused";
  const currency = await getComposition().folios.propertyCurrency(
    viewer.userId,
    propertyId,
  );
  if (currency === null) return "refused";
  const counted = typedWholeAmount(form, "counted", locale, currency);
  if (!counted.ok) return counted.outcome;
  const note = String(form.get("note") ?? "").trim();
  if (note.length > 180) return "reasonTooLong";
  try {
    await getComposition().folios.closeShift(viewer.userId, {
      shiftId,
      countedCashMinor: counted.value,
      note: note === "" ? null : note,
    });
  } catch (error) {
    return failed("closeCashierShift", { shiftId }, error);
  }
  revalidatePath(`/${locale}/finance`);
  return "done";
}

// ---------------------------------------------------------------------------
// Configuration: tax rules and the charge catalogue (configuration.manage)
// ---------------------------------------------------------------------------

const TAX_TYPES = ["vat", "accommodation_tax", "city_tax", "other"] as const;
const TAX_APPLIES = ["room", "incidental", "all"] as const;
const CODE = /^[A-Z0-9_]{2,32}$/;

export async function saveTaxRule(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const propertyId = String(form.get("property") ?? "");
  const id = optionalId(form, "id");
  if (!UUID.test(propertyId) || id === "bad") return "refused";
  const code = String(form.get("code") ?? "")
    .trim()
    .toUpperCase();
  if (id === null && !CODE.test(code)) return "codeFormat";
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 120) return "nameRequired";
  const taxType = String(form.get("taxType") ?? "");
  const appliesTo = String(form.get("appliesTo") ?? "");
  if (!TAX_TYPES.includes(taxType as (typeof TAX_TYPES)[number])) {
    return "kindRequired";
  }
  if (!TAX_APPLIES.includes(appliesTo as (typeof TAX_APPLIES)[number])) {
    return "kindRequired";
  }
  // A percentage to two places is basis points: 7,5 is 750, 18 is 1800. The
  // amount parser already reads both separators and Arabic-Indic digits.
  const rate = parseAmount(String(form.get("rate") ?? ""), "TRY", locale);
  if (!rate.ok) return AMOUNT_FAULTS[rate.fault];
  if (rate.minor > 10000) return "amountSize";
  try {
    await getComposition().folios.saveTaxRule(viewer.userId, {
      ...(id === null ? {} : { id }),
      propertyId,
      code,
      name,
      taxType: taxType as (typeof TAX_TYPES)[number],
      rateBps: rate.minor,
      isInclusive: form.get("inclusive") === "on",
      appliesToCategory: appliesTo as (typeof TAX_APPLIES)[number],
      isActive: form.get("active") === "on",
    });
  } catch (error) {
    return failed("saveTaxRule", { propertyId }, error);
  }
  revalidatePath(`/${locale}/configuration`);
  return "done";
}

export async function saveChargeItem(
  _previous: FinanceOutcome,
  form: FormData,
): Promise<FinanceOutcome> {
  const viewer = await currentViewer();
  const locale = typedLocale(form);
  if (!viewer || !locale) return "refused";
  const propertyId = String(form.get("property") ?? "");
  const id = optionalId(form, "id");
  const taxRuleId = optionalId(form, "taxRule");
  if (!UUID.test(propertyId) || id === "bad" || taxRuleId === "bad") {
    return "refused";
  }
  const code = String(form.get("code") ?? "")
    .trim()
    .toUpperCase();
  if (id === null && !CODE.test(code)) return "codeFormat";
  const name = String(form.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 120) return "nameRequired";
  const category = String(form.get("category") ?? "");
  if (!CHARGE_CATEGORIES.includes(category as ChargeCategory)) {
    return "kindRequired";
  }
  const currency = await getComposition().folios.propertyCurrency(
    viewer.userId,
    propertyId,
  );
  if (currency === null) return "refused";
  const amount = typedAmount(form, locale, currency);
  if (!amount.ok) return amount.outcome;
  try {
    await getComposition().folios.saveChargeItem(viewer.userId, {
      ...(id === null ? {} : { id }),
      propertyId,
      code,
      name,
      category: category as ChargeCategory,
      defaultAmountMinor: amount.value,
      taxRuleId,
      isActive: form.get("active") === "on",
    });
  } catch (error) {
    return failed("saveChargeItem", { propertyId }, error);
  }
  revalidatePath(`/${locale}/configuration`);
  return "done";
}

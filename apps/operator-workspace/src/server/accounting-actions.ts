"use server";

import { revalidatePath } from "next/cache";
import { withOrganizationContext } from "@ranza/db";
import {
  closePeriodWithin,
  createPeriodWithin,
  postManualEntryWithin,
  recordBillPaymentWithin,
  recordBillWithin,
  recordInvoicePaymentWithin,
  recordInvoiceWithin,
  refusalOf,
  reopenPeriodWithin,
  reverseEntryWithin,
  voidBillWithin,
  voidInvoiceWithin,
  type BooksRefusal,
  type FinanceClient,
  type SettlementMethod,
} from "@ranza/platform-finance";
import { isSupportedLocale } from "@ranza/i18n";
import { parseAmount, type AmountFault } from "../lib/amount";
import { isDay } from "../features/ledger/query";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * The books' writes: periods, adjusting entries, reversals, invoices, bills and
 * what is paid against them (ADR 0078).
 *
 * The same funnel as every other write here (ADR 0007): the session is resolved
 * and the module's command runs the definer in a request context. Nothing on
 * this path asks whether the viewer may; the definer does, and an application
 * check in front of it would be the weaker of the two. What this file owns is
 * only the shape of a typed form: an amount read by `lib/amount`, a day that is
 * a day, a currency that is three capitals.
 *
 * A refusal the definer can explain comes back as its own word so the dialog
 * says what to change; a fault is logged with what was attempted and answered
 * as `failed`, with nothing changed.
 */

export type BooksOutcome =
  | "idle"
  | "done"
  | BooksRefusal
  | `amount${Capitalize<AmountFault>}`
  | "amountZero"
  | "fieldMissing"
  | "dayInvalid"
  | "currencyInvalid"
  | "sameAccount"
  | "failed";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY = /^[A-Z]{3}$/;
const METHODS: readonly SettlementMethod[] = ["cash", "bank_transfer", "card"];

type Parsed<T> = { ok: true; value: T } | { ok: false; outcome: BooksOutcome };

function text(form: FormData, name: string): string {
  return String(form.get(name) ?? "").trim();
}

function required(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return value === ""
    ? { ok: false, outcome: "fieldMissing" }
    : { ok: true, value };
}

function optional(form: FormData, name: string): string | null {
  const value = text(form, name);
  return value === "" ? null : value;
}

function id(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  return UUID.test(value)
    ? { ok: true, value }
    : { ok: false, outcome: "fieldMissing" };
}

function day(form: FormData, name: string): Parsed<string> {
  const value = text(form, name);
  if (value === "") return { ok: false, outcome: "fieldMissing" };
  return isDay(value)
    ? { ok: true, value }
    : { ok: false, outcome: "dayInvalid" };
}

function currency(form: FormData): Parsed<string> {
  const value = text(form, "currency").toUpperCase();
  return CURRENCY.test(value)
    ? { ok: true, value }
    : { ok: false, outcome: "currencyInvalid" };
}

function amount(
  form: FormData,
  locale: string,
  currencyCode: string,
): Parsed<number> {
  const raw = text(form, "amount");
  if (raw === "") return { ok: false, outcome: "fieldMissing" };
  const parsed = parseAmount(raw, currencyCode, locale);
  if (!parsed.ok) {
    return { ok: false, outcome: `amount${capitalized(parsed.fault)}` };
  }
  return parsed.minor > 0
    ? { ok: true, value: parsed.minor }
    : { ok: false, outcome: "amountZero" };
}

function capitalized<T extends AmountFault>(fault: T): Capitalize<T> {
  return (fault.charAt(0).toUpperCase() + fault.slice(1)) as Capitalize<T>;
}

function method(form: FormData): Parsed<SettlementMethod> {
  const value = text(form, "method");
  const found = METHODS.find((candidate) => candidate === value);
  return found
    ? { ok: true, value: found }
    : { ok: false, outcome: "fieldMissing" };
}

/**
 * Runs `work` as the viewer inside a request context and turns what happens
 * into an outcome. `reads` are everything the form must have said; the first
 * one that is not acceptable is the answer.
 */
async function perform(
  action: string,
  form: FormData,
  refreshes: string,
  work: (tx: FinanceClient, locale: string) => Promise<void>,
  checks: (locale: string) => ReadonlyArray<Parsed<unknown>>,
): Promise<BooksOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "notAllowed";
  const locale = text(form, "locale");
  if (!isSupportedLocale(locale)) return "notAllowed";
  for (const check of checks(locale)) {
    if (!check.ok) return check.outcome;
  }
  try {
    await withOrganizationContext(
      getComposition().db,
      { userId: viewer.userId },
      (client) => work(client as unknown as FinanceClient, locale),
    );
  } catch (error: unknown) {
    const refusal = refusalOf(error);
    if (refusal) return refusal;
    console.error(
      `accounting.${action}_failed`,
      { userId: viewer.userId },
      error,
    );
    return "failed";
  }
  revalidatePath(`/${locale}/${refreshes}`);
  return "done";
}

const LEDGER = "ledger";

export async function createPeriod(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const organization = id(form, "organization");
  const code = required(form, "code");
  const name = required(form, "name");
  const startsOn = day(form, "startsOn");
  const endsOn = day(form, "endsOn");
  return perform(
    "create_period",
    form,
    LEDGER,
    async (tx) => {
      if (!(organization.ok && code.ok && name.ok && startsOn.ok && endsOn.ok))
        return;
      await createPeriodWithin(tx, organization.value, {
        code: code.value,
        name: name.value,
        startsOn: startsOn.value,
        endsOn: endsOn.value,
      });
    },
    () => [organization, code, name, startsOn, endsOn],
  );
}

export async function closePeriod(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const period = id(form, "period");
  return perform(
    "close_period",
    form,
    LEDGER,
    async (tx) => {
      if (period.ok)
        await closePeriodWithin(tx, period.value, optional(form, "note"));
    },
    () => [period],
  );
}

export async function reopenPeriod(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const period = id(form, "period");
  const reason = required(form, "reason");
  return perform(
    "reopen_period",
    form,
    LEDGER,
    async (tx) => {
      if (period.ok && reason.ok)
        await reopenPeriodWithin(tx, period.value, reason.value);
    },
    () => [period, reason],
  );
}

export async function postAdjustment(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const organization = id(form, "organization");
  const entryDate = day(form, "entryDate");
  const code = currency(form);
  const memo = required(form, "memo");
  const debitAccount = id(form, "debitAccount");
  const creditAccount = id(form, "creditAccount");
  return perform(
    "post_adjustment",
    form,
    LEDGER,
    async (tx, locale) => {
      if (!(
        organization.ok &&
        entryDate.ok &&
        code.ok &&
        memo.ok &&
        debitAccount.ok &&
        creditAccount.ok
      )) {
        return;
      }
      const money = amount(form, locale, code.value);
      if (!money.ok) return;
      await postManualEntryWithin(tx, organization.value, {
        entryDate: entryDate.value,
        currency: code.value,
        memo: memo.value,
        lines: [
          {
            accountId: debitAccount.value,
            direction: "debit",
            amountMinor: money.value,
          },
          {
            accountId: creditAccount.value,
            direction: "credit",
            amountMinor: money.value,
          },
        ],
      });
    },
    (locale) => [
      organization,
      entryDate,
      code,
      memo,
      debitAccount,
      creditAccount,
      code.ok ? amount(form, locale, code.value) : code,
      debitAccount.ok &&
      creditAccount.ok &&
      debitAccount.value === creditAccount.value
        ? { ok: false, outcome: "sameAccount" }
        : { ok: true, value: null },
    ],
  );
}

export async function reverseEntry(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const entry = id(form, "entry");
  const entryDate = day(form, "entryDate");
  const reason = required(form, "reason");
  return perform(
    "reverse_entry",
    form,
    LEDGER,
    async (tx) => {
      if (entry.ok && entryDate.ok && reason.ok) {
        await reverseEntryWithin(
          tx,
          entry.value,
          entryDate.value,
          reason.value,
        );
      }
    },
    () => [entry, entryDate, reason],
  );
}

interface DocumentForm {
  organization: Parsed<string>;
  number: Parsed<string>;
  party: Parsed<string>;
  issued: Parsed<string>;
  due: Parsed<string>;
  code: Parsed<string>;
}

function documentForm(form: FormData): DocumentForm {
  return {
    organization: id(form, "organization"),
    number: required(form, "number"),
    party: required(form, "party"),
    issued: day(form, "issuedOn"),
    due: day(form, "dueOn"),
    code: currency(form),
  };
}

export async function recordInvoice(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const d = documentForm(form);
  return perform(
    "record_invoice",
    form,
    LEDGER,
    async (tx, locale) => {
      if (!(
        d.organization.ok &&
        d.number.ok &&
        d.party.ok &&
        d.issued.ok &&
        d.due.ok &&
        d.code.ok
      ))
        return;
      const money = amount(form, locale, d.code.value);
      if (!money.ok) return;
      await recordInvoiceWithin(tx, d.organization.value, {
        invoiceNumber: d.number.value,
        counterpartyName: d.party.value,
        counterpartyTaxId: optional(form, "taxId"),
        issueDate: d.issued.value,
        dueDate: d.due.value,
        currency: d.code.value,
        amountMinor: money.value,
        description: optional(form, "description"),
      });
    },
    (locale) => [
      d.organization,
      d.number,
      d.party,
      d.issued,
      d.due,
      d.code,
      d.code.ok ? amount(form, locale, d.code.value) : d.code,
    ],
  );
}

export async function recordBill(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const d = documentForm(form);
  return perform(
    "record_bill",
    form,
    LEDGER,
    async (tx, locale) => {
      if (!(
        d.organization.ok &&
        d.number.ok &&
        d.party.ok &&
        d.issued.ok &&
        d.due.ok &&
        d.code.ok
      ))
        return;
      const money = amount(form, locale, d.code.value);
      if (!money.ok) return;
      await recordBillWithin(tx, d.organization.value, {
        billNumber: d.number.value,
        vendorName: d.party.value,
        vendorTaxId: optional(form, "taxId"),
        billDate: d.issued.value,
        dueDate: d.due.value,
        currency: d.code.value,
        amountMinor: money.value,
        description: optional(form, "description"),
      });
    },
    (locale) => [
      d.organization,
      d.number,
      d.party,
      d.issued,
      d.due,
      d.code,
      d.code.ok ? amount(form, locale, d.code.value) : d.code,
    ],
  );
}

/** A payment on an invoice (`kind` receivable) or a bill (payable), keyed so a double press pays once. */
export async function recordPayment(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const document = id(form, "document");
  const paidOn = day(form, "paidOn");
  const code = currency(form);
  const how = method(form);
  const key = required(form, "key");
  const receivable = text(form, "kind") === "receivable";
  return perform(
    "record_payment",
    form,
    LEDGER,
    async (tx, locale) => {
      if (!(document.ok && paidOn.ok && code.ok && how.ok && key.ok)) return;
      const money = amount(form, locale, code.value);
      if (!money.ok) return;
      const payment = {
        amountMinor: money.value,
        paymentDate: paidOn.value,
        method: how.value,
        reference: optional(form, "reference"),
        idempotencyKey: key.value,
      };
      if (receivable)
        await recordInvoicePaymentWithin(tx, document.value, payment);
      else await recordBillPaymentWithin(tx, document.value, payment);
    },
    (locale) => [
      document,
      paidOn,
      code,
      how,
      key,
      code.ok ? amount(form, locale, code.value) : code,
    ],
  );
}

export async function voidDocument(
  _previous: BooksOutcome,
  form: FormData,
): Promise<BooksOutcome> {
  const document = id(form, "document");
  const voidDate = day(form, "voidOn");
  const reason = required(form, "reason");
  const receivable = text(form, "kind") === "receivable";
  return perform(
    "void_document",
    form,
    LEDGER,
    async (tx) => {
      if (!(document.ok && voidDate.ok && reason.ok)) return;
      if (receivable)
        await voidInvoiceWithin(
          tx,
          document.value,
          voidDate.value,
          reason.value,
        );
      else
        await voidBillWithin(tx, document.value, voidDate.value, reason.value);
    },
    () => [document, voidDate, reason],
  );
}

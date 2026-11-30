"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  Combobox,
  EmptyState,
  Field,
  Button,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  DialogSection,
} from "@ranza/ui";
import { formatDate, formatMoney } from "@ranza/i18n";
import type { SupportedLocale } from "@ranza/i18n";
import { typedBalance } from "../../../lib/amount";
import { usePickerLabels } from "../../../lib/picker-labels";
import {
  recordBill,
  recordInvoice,
  recordPayment,
  voidDocument,
} from "../../../server/accounting-actions";
import { ANY, DOCUMENT_STATUSES, type DocumentStatusFilter } from "../query";
import { dayDate } from "../day";
import { BooksDialog, BooksField, BooksNote } from "./books-dialog";

export type DocumentKind = "receivable" | "payable";

/** An invoice or a bill, as the table needs it: they differ only in whom they are with. */
export interface DocumentRow {
  id: string;
  number: string;
  party: string;
  issuedOn: string;
  dueOn: string;
  currency: string;
  amountMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  status: DocumentStatusFilter;
}

const METHODS = ["cash", "bank_transfer", "card"] as const;

/**
 * The customers' invoices or the suppliers' bills: what is owed, by whom, how
 * overdue, and what has been paid against it. Receivables and payables are the
 * same screen with the parties swapped, so they are one component.
 *
 * What is outstanding and what state a document is in come from the database,
 * derived from the document and what was paid; this only shows them. A payment
 * opens prefilled with what is still owed, today and the last method used by
 * nobody (there is no default method: a clerk who skips it is asked).
 */
export function DocumentsPanel({
  currencies,
  defaultCurrency,
  kind,
  maySave,
  organizationId,
  propertyId,
  rows,
  route,
  status,
  today,
}: {
  currencies: readonly string[];
  defaultCurrency: string;
  kind: DocumentKind;
  maySave: boolean;
  organizationId: string;
  propertyId: string;
  rows: readonly DocumentRow[];
  route: string;
  status: DocumentStatusFilter | undefined;
  today: string;
}) {
  const t = useTranslations("ledger");
  const locale = useLocale() as SupportedLocale;
  const statusLabels = usePickerLabels(t("status"));
  const day = (value: string) =>
    formatDate(dayDate(value), locale, { timeZone: "UTC" });
  const receivable = kind === "receivable";
  const tab = receivable ? "receivables" : "payables";
  const create = receivable ? recordInvoice : recordBill;

  return (
    <div className="mt-4 grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          action={route}
          aria-label={t("filtersLabel")}
          className="flex flex-wrap items-end gap-3"
          method="get"
        >
          <input name="property" type="hidden" value={propertyId} />
          <input name="tab" type="hidden" value={tab} />
          <Field htmlFor="documents-status" label={t("status")}>
            <Combobox
              defaultValue={status ?? ANY}
              id="documents-status"
              labels={statusLabels}
              name="status"
              options={[
                { value: ANY, label: t("allStatuses") },
                ...DOCUMENT_STATUSES.map((value) => ({
                  value,
                  label: t(`documentStatus.${value}`),
                })),
              ]}
            />
          </Field>
          <Button type="submit" variant="outline">
            {t("showReport")}
          </Button>
        </form>
        {maySave ? (
          <BooksDialog
            action={create}
            eyebrow={t(receivable ? "invoiceEyebrow" : "billEyebrow")}
            heading={t(receivable ? "invoiceNewTitle" : "billNewTitle")}
            hidden={{ organization: organizationId }}
            locale={locale}
            submit={t(receivable ? "invoiceCreate" : "billCreate")}
            submitting={t("saving")}
            trigger={t(receivable ? "invoiceNew" : "billNew")}
            triggerVariant="default"
          >
            <BooksField
              id={`${tab}-number`}
              maxLength={64}
              name="number"
              title={t(receivable ? "invoiceNumber" : "billNumber")}
            />
            <BooksField
              id={`${tab}-party`}
              maxLength={200}
              name="party"
              title={t(receivable ? "customer" : "supplier")}
            />
            <BooksField
              id={`${tab}-tax`}
              name="taxId"
              required={false}
              title={t("taxId")}
            />
            <BooksField
              id={`${tab}-amount`}
              inputMode="decimal"
              name="amount"
              title={t("amount")}
            />
            <BooksField
              defaultValue={defaultCurrency}
              id={`${tab}-currency`}
              maxLength={3}
              name="currency"
              title={t("currency")}
            />
            <BooksField
              defaultValue={today}
              id={`${tab}-issued`}
              name="issuedOn"
              title={t(receivable ? "issuedOn" : "billedOn")}
              type="date"
            />
            <BooksField
              id={`${tab}-due`}
              name="dueOn"
              title={t("dueOn")}
              type="date"
            />
            <BooksField
              id={`${tab}-description`}
              name="description"
              required={false}
              title={t("description")}
            />
          </BooksDialog>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState
          description={t(
            receivable ? "invoicesEmptyDescription" : "billsEmptyDescription",
          )}
          title={t(receivable ? "invoicesEmptyTitle" : "billsEmptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableCaption className="sr-only">
              {t(receivable ? "receivablesTab" : "payablesTab")}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t(receivable ? "invoiceNumber" : "billNumber")}
                </TableHead>
                <TableHead>{t(receivable ? "customer" : "supplier")}</TableHead>
                <TableHead>{t("dueOn")}</TableHead>
                <TableHead className="text-end">{t("amount")}</TableHead>
                <TableHead className="text-end">{t("paid")}</TableHead>
                <TableHead className="text-end">{t("outstanding")}</TableHead>
                <TableHead>{t("status")}</TableHead>
                {maySave ? <TableHead /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const money = (minor: number) =>
                  formatMoney(minor, row.currency, locale);
                const overdue = row.outstandingMinor > 0 && row.dueOn < today;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="tabular-nums">{row.number}</TableCell>
                    <TableCell>{row.party}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {day(row.dueOn)}
                      {overdue ? (
                        <span className="block text-step--1 font-medium text-destructive">
                          {t("overdue")}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(row.amountMinor)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {money(row.paidMinor)}
                    </TableCell>
                    <TableCell className="text-end font-medium tabular-nums">
                      {money(row.outstandingMinor)}
                    </TableCell>
                    <TableCell>{t(`documentStatus.${row.status}`)}</TableCell>
                    {maySave ? (
                      <TableCell className="text-end">
                        <div className="flex justify-end gap-2">
                          {row.outstandingMinor > 0 ? (
                            <BooksDialog
                              action={recordPayment}
                              eyebrow={t(
                                receivable ? "paymentReceived" : "paymentMade",
                              )}
                              heading={row.number}
                              hidden={{
                                document: row.id,
                                kind,
                                currency: row.currency,
                              }}
                              locale={locale}
                              submit={t("paymentSubmit")}
                              submitting={t("saving")}
                              trigger={t(
                                receivable ? "receivePayment" : "makePayment",
                              )}
                            >
                              <BooksField
                                defaultValue={typedBalance(
                                  row.outstandingMinor,
                                  row.currency,
                                  locale,
                                )}
                                hint={t("outstandingHint", {
                                  amount: money(row.outstandingMinor),
                                })}
                                id={`pay-amount-${row.id}`}
                                inputMode="decimal"
                                name="amount"
                                title={t("amount")}
                              />
                              <BooksField
                                defaultValue={today}
                                id={`pay-date-${row.id}`}
                                name="paidOn"
                                title={t("paidOn")}
                                type="date"
                              />
                              <DialogSection
                                labelFor={`pay-method-${row.id}`}
                                title={t("method")}
                              >
                                <MethodSelect id={`pay-method-${row.id}`} />
                              </DialogSection>
                              <BooksField
                                id={`pay-ref-${row.id}`}
                                name="reference"
                                required={false}
                                title={t("reference")}
                              />
                            </BooksDialog>
                          ) : null}
                          {row.paidMinor === 0 && row.status !== "voided" ? (
                            <BooksDialog
                              action={voidDocument}
                              art="/illustrations/dialogs/cancel-booking.svg"
                              eyebrow={t("voidEyebrow")}
                              heading={t("voidTitle", { number: row.number })}
                              hidden={{ document: row.id, kind }}
                              locale={locale}
                              submit={t("voidSubmit")}
                              submitting={t("saving")}
                              tone="danger"
                              trigger={t("void")}
                              triggerVariant="ghost"
                            >
                              <p className="m-0 text-sm text-muted-foreground">
                                {t("voidEffect")}
                              </p>
                              <BooksField
                                defaultValue={today}
                                id={`void-date-${row.id}`}
                                name="voidOn"
                                title={t("voidDate")}
                                type="date"
                              />
                              <BooksNote
                                hint={t("reasonHint")}
                                id={`void-reason-${row.id}`}
                                name="reason"
                                title={t("reason")}
                              />
                            </BooksDialog>
                          ) : null}
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {currencies.length > 1 ? (
        <p className="text-step--1 text-muted-foreground">
          {t("perCurrencyNote")}
        </p>
      ) : null}
    </div>
  );
}

/** The settlement method. No default: a clerk who skips it is asked, not recorded as having taken cash. */
function MethodSelect({ id }: { id: string }) {
  const t = useTranslations("ledger");
  const labels = usePickerLabels(t("method"));
  return (
    <Combobox
      id={id}
      labels={labels}
      name="method"
      options={METHODS.map((value) => ({
        value,
        label: t(`methods.${value}`),
      }))}
    />
  );
}

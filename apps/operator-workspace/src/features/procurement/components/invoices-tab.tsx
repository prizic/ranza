"use client";

import { useTranslations } from "next-intl";
import type {
  ProcurementAccess,
  PurchaseOrderSummary,
  SupplierInvoice,
} from "@ranza/adapter-procurement";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { invoiceAction } from "../../../server/procurement";
import { INVOICEABLE_STATUSES } from "../constants";
import { InlineAction } from "./shared";

export type InvoiceDialogRequest =
  | { type: "record-invoice"; orderId: string | null }
  | { type: "invoice-approve"; invoice: SupplierInvoice }
  | { type: "invoice-dispute"; invoice: SupplierInvoice }
  | { type: "invoice-void"; invoice: SupplierInvoice }
  | { type: "invoice-book"; invoice: SupplierInvoice };

/**
 * Words for how far an invoice is from the goods. A positive difference is the
 * supplier billing more than arrived; negative, less. Said in words as well as
 * signed, so the direction is never a matter of reading a minus sign.
 */
function Difference({
  invoice,
  locale,
}: {
  invoice: SupplierInvoice;
  locale: SupportedLocale;
}) {
  const t = useTranslations("procurement.invoices");
  const money = (amount: number) =>
    formatMoney(Math.abs(amount), invoice.currency, locale);
  if (invoice.varianceMinor === 0 && invoice.taxVarianceMinor === 0) {
    return <span>{t("inLine")}</span>;
  }
  return (
    <div className="grid gap-0.5 text-sm">
      {invoice.varianceMinor !== 0 ? (
        <span>
          {t(invoice.varianceMinor > 0 ? "over" : "under", {
            amount: money(invoice.varianceMinor),
          })}
        </span>
      ) : null}
      {invoice.taxVarianceMinor !== 0 ? (
        <span>
          {t(invoice.taxVarianceMinor > 0 ? "taxOver" : "taxUnder", {
            amount: money(invoice.taxVarianceMinor),
          })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The three-way match: for each invoice, the order, what arrived (net of
 * returns) and what was billed, side by side, with the difference said in
 * words. An invoice that agrees is approved in one press; one that does not is
 * approved only with a reason, which is kept with it.
 */
export function InvoicesTab({
  invoices,
  orders,
  access,
  locale,
  onOpen,
  onNotice,
}: {
  invoices: readonly SupplierInvoice[];
  orders: readonly PurchaseOrderSummary[];
  access: ProcurementAccess;
  locale: SupportedLocale;
  onOpen: (request: InvoiceDialogRequest) => void;
  onNotice: (message: string) => void;
}) {
  const t = useTranslations("procurement");
  const words = useTranslations("procurement.status.match");
  const invoiceable = orders.filter((order) =>
    INVOICEABLE_STATUSES.includes(order.status),
  );
  const record =
    access.mayManage && invoiceable.length > 0 ? (
      <Button onClick={() => onOpen({ type: "record-invoice", orderId: null })}>
        {t("invoices.record")}
      </Button>
    ) : null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="ms-auto">{record}</div>
      </div>
      {access.mayManage && invoiceable.length === 0 ? (
        <p className="text-step--1 text-muted-foreground">
          {t("invoices.needsOrders")}
        </p>
      ) : null}
      {invoices.length === 0 ? (
        <EmptyState
          action={record}
          description={t("invoices.emptyDescription")}
          title={t("invoices.emptyTitle")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("invoices.invoice")}</TableHead>
              <TableHead>{t("invoices.order")}</TableHead>
              <TableHead className="text-end">
                {t("invoices.ordered")}
              </TableHead>
              <TableHead className="text-end">
                {t("invoices.received")}
              </TableHead>
              <TableHead className="text-end">
                {t("invoices.invoiced")}
              </TableHead>
              <TableHead>{t("invoices.difference")}</TableHead>
              <TableHead>{t("invoices.status")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("orders.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoices.map((invoice) => {
              const state = invoice.matchStatus;
              const label = (name: string) =>
                `${name}: ${invoice.invoiceNumber}`;
              const open =
                state === "matched" || state === "variance_pending_approval";
              const reason = invoice.approvalReason ?? invoice.statusReason;
              return (
                <TableRow
                  className={
                    state === "voided" ? "text-muted-foreground" : undefined
                  }
                  key={invoice.id}
                >
                  <TableCell className="whitespace-nowrap font-medium tabular-nums">
                    {invoice.invoiceNumber}
                    <span className="block text-step--1 font-normal text-muted-foreground">
                      {formatDate(
                        new Date(`${invoice.invoiceDate}T00:00:00Z`),
                        locale,
                        { timeZone: "UTC" },
                      )}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {invoice.poNumber}
                    <span className="block text-step--1 text-muted-foreground">
                      {invoice.supplierName ?? ""}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-end tabular-nums">
                    {formatMoney(
                      invoice.poSubtotalMinor,
                      invoice.currency,
                      locale,
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-end tabular-nums">
                    {formatMoney(
                      invoice.receivedValueMinor,
                      invoice.currency,
                      locale,
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-end tabular-nums">
                    {formatMoney(
                      invoice.invoicedSubtotalMinor,
                      invoice.currency,
                      locale,
                    )}
                  </TableCell>
                  <TableCell>
                    <Difference invoice={invoice} locale={locale} />
                  </TableCell>
                  <TableCell>
                    {words(state)}
                    {invoice.apBillId ? (
                      <span className="block text-step--1 text-muted-foreground">
                        {t("invoices.booked")}
                      </span>
                    ) : null}
                    {reason ? (
                      <span className="block text-step--1 text-muted-foreground">
                        {t("invoices.reasonShown", { reason })}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-start justify-end gap-2">
                      {access.mayApprove && state === "matched" ? (
                        <InlineAction
                          action={invoiceAction}
                          ariaLabel={label(t("invoices.approve"))}
                          fields={{ invoiceId: invoice.id, kind: "approve" }}
                          label={t("invoices.approve")}
                          locale={locale}
                          onDone={() => onNotice(t("done"))}
                          variant="default"
                        />
                      ) : null}
                      {access.mayApprove &&
                      state === "variance_pending_approval" ? (
                        <Button
                          aria-label={label(t("invoices.approveWithReason"))}
                          onClick={() =>
                            onOpen({ type: "invoice-approve", invoice })
                          }
                          size="sm"
                        >
                          {t("invoices.approveWithReason")}
                        </Button>
                      ) : null}
                      {access.mayApprove &&
                      state === "approved_for_payment" &&
                      invoice.apBillId === null ? (
                        <Button
                          aria-label={label(t("invoices.book"))}
                          onClick={() =>
                            onOpen({ type: "invoice-book", invoice })
                          }
                          size="sm"
                        >
                          {t("invoices.book")}
                        </Button>
                      ) : null}
                      {access.mayManage &&
                      (open ||
                        (state === "approved_for_payment" &&
                          invoice.apBillId === null)) ? (
                        <Button
                          aria-label={label(t("invoices.dispute"))}
                          onClick={() =>
                            onOpen({ type: "invoice-dispute", invoice })
                          }
                          size="sm"
                          variant="outline"
                        >
                          {t("invoices.dispute")}
                        </Button>
                      ) : null}
                      {access.mayApprove && (open || state === "disputed") ? (
                        <Button
                          aria-label={label(t("invoices.voidInvoice"))}
                          onClick={() =>
                            onOpen({ type: "invoice-void", invoice })
                          }
                          size="sm"
                          variant="ghost"
                        >
                          {t("invoices.voidInvoice")}
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

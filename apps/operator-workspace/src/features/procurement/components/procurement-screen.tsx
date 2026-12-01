"use client";

import { useCallback, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type {
  PurchaseOrderStatus,
  PurchaseOrderSummary,
  RequisitionSummary,
  SupplierInvoice,
  SupplierSummary,
} from "@ranza/adapter-procurement";
import { calendarDay, formatMoney, type SupportedLocale } from "@ranza/i18n";
import { PageHeader, Tabs, TabsList, TabsTrigger } from "@ranza/ui";
import {
  invoiceAction,
  orderAction,
  requisitionAction,
} from "../../../server/procurement";
import type {
  ProcurementQuery,
  ProcurementScreen as Data,
} from "../../../server/procurement-screen";
import { INVOICEABLE_STATUSES, PROCUREMENT_TABS } from "../constants";
import { GoodsDialog, type GoodsKind } from "./goods-dialog";
import { InvoicesTab, type InvoiceDialogRequest } from "./invoices-tab";
import { NewOrderDialog } from "./new-order-dialog";
import { OrderDetailDialog } from "./order-detail-dialog";
import { OrdersTab, type OrderDialogRequest } from "./orders-tab";
import { ReceivingTab } from "./receiving-tab";
import { RecordInvoiceDialog } from "./record-invoice-dialog";
import { ConvertDialog, RequisitionDialog } from "./requisition-dialogs";
import {
  RequisitionsTab,
  type RequisitionDialogRequest,
} from "./requisitions-tab";
import { ConfirmDialog, ReasonDialog } from "./shared";
import { SupplierDialog, type SupplierLimits } from "./supplier-dialog";
import { SuppliersTab, type SupplierDialogRequest } from "./suppliers-tab";

type DialogRequest =
  | OrderDialogRequest
  | InvoiceDialogRequest
  | RequisitionDialogRequest
  | SupplierDialogRequest;

/** A request, numbered: each open mounts its dialog afresh, with its own state and key. */
type Dialog = DialogRequest & { token: number };

export interface ProcurementLimits extends SupplierLimits {
  note: number;
  deliveryNote: number;
  invoiceNumber: number;
}

/**
 * The Procurement screen: five tabs over one Property's buying.
 *
 * The tab and the order filter live in the address, so a view can be linked and
 * survives a reload, and the server reads only what the open tab shows. Every
 * change goes back through a server action whose writes the database gates;
 * `access` only decides which buttons are drawn.
 */
export function ProcurementScreen({
  data,
  query,
  locale,
  organizationId,
  propertyId,
  propertyName,
  timeZone,
  limits,
}: {
  data: Data;
  query: ProcurementQuery;
  locale: SupportedLocale;
  organizationId: string;
  propertyId: string;
  propertyName: string;
  timeZone: string;
  limits: ProcurementLimits;
}) {
  const t = useTranslations("procurement");
  const permissionNames = useTranslations("staff.permissions");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, startNavigation] = useTransition();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [token, setToken] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const { access } = data;

  const go = useCallback(
    (changes: Record<string, string | null>) =>
      startNavigation(() => {
        const next = new URLSearchParams(searchParams.toString());
        for (const [name, value] of Object.entries(changes)) {
          if (value === null) next.delete(name);
          else next.set(name, value);
        }
        const search = next.toString();
        router.replace(search === "" ? pathname : `${pathname}?${search}`, {
          scroll: false,
        });
      }),
    [pathname, router, searchParams],
  );

  const open = (next: DialogRequest) => {
    setToken((current) => current + 1);
    setDialog({ ...next, token });
  };
  const close = useCallback(() => setDialog(null), []);
  const saved = useCallback(() => setNotice(t("done")), [t]);

  const defaultCurrency =
    data.items[0]?.currency ?? data.suppliers[0]?.defaultCurrency ?? "TRY";
  const hasActiveSuppliers = data.suppliers.some(
    (supplier: SupplierSummary) => supplier.status === "active",
  );
  const hasItems = data.items.some((item) => item.isActive);

  const invoiceable = data.orders.filter((order: PurchaseOrderSummary) =>
    INVOICEABLE_STATUSES.includes(order.status),
  );

  const orderFields = (order: PurchaseOrderSummary, kind: string) => ({
    orderId: order.id,
    kind,
  });
  const invoiceFields = (invoice: SupplierInvoice, kind: string) => ({
    invoiceId: invoice.id,
    kind,
  });
  const requisitionFields = (
    requisition: RequisitionSummary,
    kind: string,
  ) => ({
    requisitionId: requisition.id,
    kind,
  });

  return (
    <div className="grid gap-6" data-busy={navigating}>
      <PageHeader>
        <p className="max-w-prose text-muted-foreground">
          {t("lead", { property: propertyName })}
        </p>
      </PageHeader>

      {!access.mayManage && !access.mayApprove && !access.mayReceive ? (
        <p className="text-step--1 text-muted-foreground">
          {t("readOnly", { permission: permissionNames("manageProcurement") })}
        </p>
      ) : null}
      {notice ? (
        <p className="text-step--1 text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}

      <Tabs
        onValueChange={(tab) =>
          go({ tab: tab === "orders" ? null : tab, status: null })
        }
        value={query.tab}
      >
        <TabsList aria-label={t("tabs.label")}>
          {PROCUREMENT_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {t(`tabs.${tab}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {query.tab === "orders" ? (
        <OrdersTab
          access={access}
          hasItems={hasItems}
          hasSuppliers={hasActiveSuppliers}
          locale={locale}
          onFilter={(status: PurchaseOrderStatus | null) => go({ status })}
          onNotice={setNotice}
          onOpen={open}
          orders={data.orders}
          status={query.status}
        />
      ) : null}

      {query.tab === "receiving" ? (
        <ReceivingTab
          access={access}
          locale={locale}
          onOpen={open}
          orders={data.orders}
          receipts={data.receipts}
          returns={data.returns}
          timeZone={timeZone}
        />
      ) : null}

      {query.tab === "invoices" ? (
        <InvoicesTab
          access={access}
          invoices={data.invoices}
          locale={locale}
          onNotice={setNotice}
          onOpen={open}
          orders={data.orders}
        />
      ) : null}

      {query.tab === "requisitions" ? (
        <RequisitionsTab
          access={access}
          hasItems={hasItems}
          locale={locale}
          onNotice={setNotice}
          onOpen={open}
          requisitions={data.requisitions}
        />
      ) : null}

      {query.tab === "suppliers" ? (
        <SuppliersTab
          access={access}
          defaultCurrency={defaultCurrency}
          locale={locale}
          onNotice={setNotice}
          onOpen={open}
          organizationId={organizationId}
          rules={data.rules}
          suppliers={data.suppliers}
        />
      ) : null}

      {dialog?.type === "new-order" ? (
        <NewOrderDialog
          defaultCurrency={defaultCurrency}
          items={data.items}
          key={dialog.token}
          limits={limits}
          locale={locale}
          onClose={close}
          onDone={saved}
          organizationId={organizationId}
          propertyId={propertyId}
          suppliers={data.suppliers}
        />
      ) : null}
      {dialog?.type === "order-detail" ? (
        <OrderDetailDialog
          key={dialog.token}
          locale={locale}
          onClose={close}
          order={dialog.order}
        />
      ) : null}
      {dialog?.type === "order-cancel" ? (
        <ReasonDialog
          action={orderAction}
          confirmLabel={t("orders.cancelConfirm")}
          description={t("orders.cancelDescription")}
          eyebrow={t("orders.detailTitle")}
          fields={orderFields(dialog.order, "cancel")}
          heading={t("orders.cancelHeading", { number: dialog.order.poNumber })}
          key={dialog.token}
          locale={locale}
          needsReason={t("orders.cancelNeedsReason")}
          onClose={close}
          onDone={saved}
          placeholder={t("orders.cancelReasonPlaceholder")}
          reasonLabel={t("orders.cancelReason")}
          tone="danger"
        />
      ) : null}
      {dialog?.type === "order-close" ? (
        <ReasonDialog
          action={orderAction}
          confirmLabel={t("orders.closeConfirm")}
          description={t("orders.closeDescription")}
          eyebrow={t("orders.detailTitle")}
          fields={orderFields(dialog.order, "close")}
          heading={t("orders.closeHeading", { number: dialog.order.poNumber })}
          key={dialog.token}
          locale={locale}
          needsReason=""
          onClose={close}
          onDone={saved}
          optionalReason
          placeholder=""
          reasonLabel={t("orders.closeReason")}
        />
      ) : null}
      {dialog?.type === "receive" || dialog?.type === "return" ? (
        <GoodsDialog
          key={dialog.token}
          kind={
            (dialog.type === "receive"
              ? "receive"
              : "return") satisfies GoodsKind
          }
          limits={limits}
          locale={locale}
          locations={data.locations}
          onClose={close}
          onDone={(kind) =>
            setNotice(
              t(
                kind === "receive"
                  ? "receiving.receivedNotice"
                  : "receiving.returnedNotice",
                { number: dialog.order.poNumber },
              ),
            )
          }
          order={dialog.order}
        />
      ) : null}

      {dialog?.type === "record-invoice" ? (
        <RecordInvoiceDialog
          key={dialog.token}
          limits={limits}
          locale={locale}
          onClose={close}
          onDone={saved}
          orders={invoiceable}
          presetOrderId={dialog.orderId}
          today={calendarDay(timeZone)}
        />
      ) : null}
      {dialog?.type === "invoice-approve" ? (
        <ReasonDialog
          action={invoiceAction}
          confirmLabel={t("invoices.approveConfirm")}
          description={t("invoices.approveVarianceDescription")}
          eyebrow={t("invoices.approveTitle")}
          fields={invoiceFields(dialog.invoice, "approve")}
          heading={t("invoices.approveHeading", {
            number: dialog.invoice.invoiceNumber,
          })}
          key={dialog.token}
          locale={locale}
          needsReason={t("invoices.approveNeedsReason")}
          onClose={close}
          onDone={saved}
          placeholder={t("invoices.approveReasonPlaceholder")}
          reasonLabel={t("invoices.approveReason")}
        />
      ) : null}
      {dialog?.type === "invoice-dispute" ? (
        <ReasonDialog
          action={invoiceAction}
          confirmLabel={t("invoices.disputeConfirm")}
          description={t("invoices.disputeDescription")}
          eyebrow={t("invoices.dispute")}
          fields={invoiceFields(dialog.invoice, "dispute")}
          heading={t("invoices.disputeHeading", {
            number: dialog.invoice.invoiceNumber,
          })}
          key={dialog.token}
          locale={locale}
          needsReason={t("invoices.approveNeedsReason")}
          onClose={close}
          onDone={saved}
          placeholder={t("invoices.disputeReasonPlaceholder")}
          reasonLabel={t("invoices.disputeReason")}
        />
      ) : null}
      {dialog?.type === "invoice-void" ? (
        <ReasonDialog
          action={invoiceAction}
          confirmLabel={t("invoices.voidConfirm")}
          description={t("invoices.voidDescription")}
          eyebrow={t("invoices.voidInvoice")}
          fields={invoiceFields(dialog.invoice, "void")}
          heading={t("invoices.voidHeading", {
            number: dialog.invoice.invoiceNumber,
          })}
          key={dialog.token}
          locale={locale}
          needsReason={t("invoices.approveNeedsReason")}
          onClose={close}
          onDone={saved}
          placeholder={t("invoices.voidReasonPlaceholder")}
          reasonLabel={t("invoices.voidReason")}
          tone="danger"
        />
      ) : null}
      {dialog?.type === "invoice-book" ? (
        <ConfirmDialog
          action={invoiceAction}
          confirmLabel={t("invoices.bookConfirm")}
          description={t("invoices.bookDescription", {
            amount: formatMoney(
              dialog.invoice.invoicedTotalMinor,
              dialog.invoice.currency,
              locale,
            ),
          })}
          eyebrow={t("invoices.book")}
          fields={invoiceFields(dialog.invoice, "book")}
          heading={t("invoices.bookHeading", {
            number: dialog.invoice.invoiceNumber,
          })}
          key={dialog.token}
          locale={locale}
          onClose={close}
          onDone={() => setNotice(t("invoices.bookedNotice"))}
          refusedMessage={t("invoices.bookNeedsFinance")}
        />
      ) : null}

      {dialog?.type === "new-requisition" ? (
        <RequisitionDialog
          defaultCurrency={defaultCurrency}
          items={data.items}
          key={dialog.token}
          limits={limits}
          locale={locale}
          onClose={close}
          onDone={saved}
          organizationId={organizationId}
          propertyId={propertyId}
        />
      ) : null}
      {dialog?.type === "requisition-reject" ? (
        <ReasonDialog
          action={requisitionAction}
          confirmLabel={t("requisitions.rejectConfirm")}
          description={t("requisitions.rejectDescription")}
          eyebrow={t("requisitions.formTitle")}
          fields={requisitionFields(dialog.requisition, "reject")}
          heading={t("requisitions.rejectHeading", {
            number: dialog.requisition.requisitionNumber,
          })}
          key={dialog.token}
          locale={locale}
          needsReason={t("requisitions.rejectNeedsReason")}
          onClose={close}
          onDone={saved}
          placeholder={t("requisitions.rejectReasonPlaceholder")}
          reasonLabel={t("requisitions.rejectReason")}
          tone="danger"
        />
      ) : null}
      {dialog?.type === "requisition-convert" ? (
        <ConvertDialog
          key={dialog.token}
          locale={locale}
          onClose={close}
          onDone={() => setNotice(t("requisitions.convertedNotice"))}
          requisition={dialog.requisition}
          suppliers={data.suppliers}
        />
      ) : null}

      {dialog?.type === "supplier" ? (
        <SupplierDialog
          defaultCurrency={defaultCurrency}
          key={dialog.token}
          limits={limits}
          locale={locale}
          onClose={close}
          onDone={saved}
          organizationId={organizationId}
          supplier={dialog.supplier}
        />
      ) : null}
    </div>
  );
}

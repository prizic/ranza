"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type {
  ApprovalRule,
  ProcurementAccess,
  SupplierSummary,
} from "@ranza/adapter-procurement";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  fieldClassName,
} from "@ranza/ui";
import {
  setApprovalThreshold,
  setSupplierStatus,
  type ProcurementOutcome,
} from "../../../server/procurement";
import { toTypedAmount } from "../../../lib/amount";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { InlineAction, OutcomeLine } from "./shared";

export type SupplierDialogRequest = {
  type: "supplier";
  supplier: SupplierSummary | null;
};

/**
 * The approval threshold for a currency: below it an order approves itself on
 * submit, at or above it a person with the right to approve must. Zero, the
 * state before anyone sets a figure, approves nothing automatically.
 */
function ThresholdForm({
  rules,
  defaultCurrency,
  organizationId,
  locale,
  onDone,
}: {
  rules: readonly ApprovalRule[];
  defaultCurrency: string;
  organizationId: string;
  locale: SupportedLocale;
  onDone: () => void;
}) {
  const t = useTranslations("procurement");
  const [outcome, act, pending] = useActionState<ProcurementOutcome, FormData>(
    setApprovalThreshold,
    { status: "idle" },
  );
  const [currency, setCurrency] = useState(defaultCurrency);
  const [amount, setAmount] = useState("");
  const [handled, setHandled] = useState<ProcurementOutcome | null>(null);

  useEffect(() => {
    if (outcome.status === "done" && handled !== outcome) {
      setHandled(outcome);
      setAmount("");
      onDone();
    }
  }, [outcome, handled, onDone]);

  const existing = rules.find((rule) => rule.currency === currency);

  return (
    <form className="grid max-w-xl gap-4" onSubmit={submitWithoutReset(act)}>
      <input name="locale" type="hidden" value={locale} />
      <input name="organizationId" type="hidden" value={organizationId} />
      <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto] sm:items-end">
        <div className="grid gap-1.5">
          <Label htmlFor="threshold-currency">
            {t("suppliers.thresholdCurrency")}
          </Label>
          <Input
            autoComplete="off"
            className={fieldClassName}
            id="threshold-currency"
            maxLength={3}
            name="currency"
            onChange={(event) => setCurrency(event.target.value.toUpperCase())}
            value={currency}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="threshold-amount">
            {t("suppliers.thresholdAmount")}
          </Label>
          <Input
            autoComplete="off"
            className={fieldClassName}
            id="threshold-amount"
            inputMode="decimal"
            name="threshold"
            onChange={(event) => setAmount(event.target.value)}
            placeholder={
              existing
                ? toTypedAmount(
                    existing.autoApproveBelowMinor,
                    existing.currency,
                  )
                : "0"
            }
            value={amount}
          />
        </div>
        <Button disabled={pending || amount.trim() === ""} type="submit">
          {t("suppliers.thresholdSave")}
        </Button>
      </div>
      <OutcomeLine outcome={outcome} />
    </form>
  );
}

/**
 * Who the Organization buys from, and the one rule that decides whether an order
 * waits for a person. A supplier is retired, never deleted, from the row.
 */
export function SuppliersTab({
  suppliers,
  rules,
  access,
  locale,
  organizationId,
  defaultCurrency,
  onOpen,
  onNotice,
}: {
  suppliers: readonly SupplierSummary[];
  rules: readonly ApprovalRule[];
  access: ProcurementAccess;
  locale: SupportedLocale;
  organizationId: string;
  defaultCurrency: string;
  onOpen: (request: SupplierDialogRequest) => void;
  onNotice: (message: string) => void;
}) {
  const t = useTranslations("procurement");
  const words = useTranslations("procurement.status.supplier");

  const add = access.mayManage ? (
    <Button onClick={() => onOpen({ type: "supplier", supplier: null })}>
      {t("suppliers.add")}
    </Button>
  ) : null;

  return (
    <div className="grid gap-10">
      <section aria-labelledby="suppliers-register" className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="m-0 text-step-1 font-medium" id="suppliers-register">
            {t("tabs.suppliers")}
          </h2>
          <div className="ms-auto">{add}</div>
        </div>
        {suppliers.length === 0 ? (
          <EmptyState
            action={add}
            description={t("suppliers.emptyDescription")}
            title={t("suppliers.emptyTitle")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("suppliers.code")}</TableHead>
                <TableHead>{t("suppliers.name")}</TableHead>
                <TableHead>{t("suppliers.contact")}</TableHead>
                <TableHead>{t("suppliers.terms")}</TableHead>
                <TableHead>{t("suppliers.status")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("orders.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {suppliers.map((supplier) => {
                const label = (name: string) => `${name}: ${supplier.name}`;
                return (
                  <TableRow
                    className={
                      supplier.status === "active"
                        ? undefined
                        : "text-muted-foreground"
                    }
                    key={supplier.id}
                  >
                    <TableCell className="whitespace-nowrap font-medium tabular-nums">
                      {supplier.code}
                    </TableCell>
                    <TableCell>{supplier.name}</TableCell>
                    <TableCell>
                      {supplier.contactName ?? ""}
                      {supplier.email ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {supplier.email}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {t("suppliers.termsDays", {
                        days: supplier.paymentTermsDays,
                      })}
                    </TableCell>
                    <TableCell>{words(supplier.status)}</TableCell>
                    <TableCell>
                      {access.mayManage ? (
                        <div className="flex flex-wrap items-start justify-end gap-2">
                          <Button
                            aria-label={label(t("suppliers.edit"))}
                            onClick={() =>
                              onOpen({ type: "supplier", supplier })
                            }
                            size="sm"
                            variant="outline"
                          >
                            {t("suppliers.edit")}
                          </Button>
                          {supplier.status === "active" ? (
                            <InlineAction
                              action={setSupplierStatus}
                              ariaLabel={label(t("suppliers.suspend"))}
                              fields={{
                                supplierId: supplier.id,
                                status: "suspended",
                              }}
                              label={t("suppliers.suspend")}
                              locale={locale}
                              onDone={() => onNotice(t("done"))}
                              variant="ghost"
                            />
                          ) : (
                            <InlineAction
                              action={setSupplierStatus}
                              ariaLabel={label(t("suppliers.reinstate"))}
                              fields={{
                                supplierId: supplier.id,
                                status: "active",
                              }}
                              label={t("suppliers.reinstate")}
                              locale={locale}
                              onDone={() => onNotice(t("done"))}
                              variant="ghost"
                            />
                          )}
                          {supplier.status !== "archived" ? (
                            <InlineAction
                              action={setSupplierStatus}
                              ariaLabel={label(t("suppliers.archive"))}
                              fields={{
                                supplierId: supplier.id,
                                status: "archived",
                              }}
                              label={t("suppliers.archive")}
                              locale={locale}
                              onDone={() => onNotice(t("done"))}
                              variant="ghost"
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>

      <section aria-labelledby="suppliers-rules" className="grid gap-4">
        <h2 className="m-0 text-step-1 font-medium" id="suppliers-rules">
          {t("suppliers.rulesTitle")}
        </h2>
        <p className="m-0 max-w-prose text-muted-foreground">
          {t("suppliers.rulesDescription")}
        </p>
        {rules.length === 0 ? (
          <p className="m-0 text-sm">{t("suppliers.rulesEmpty")}</p>
        ) : (
          <ul className="m-0 grid list-none gap-1 p-0 text-sm tabular-nums">
            {rules.map((rule) => (
              <li key={rule.currency}>
                {rule.autoApproveBelowMinor === 0
                  ? t("suppliers.thresholdZero", { currency: rule.currency })
                  : t("suppliers.thresholdNow", {
                      currency: rule.currency,
                      amount: formatMoney(
                        rule.autoApproveBelowMinor,
                        rule.currency,
                        locale,
                      ),
                    })}
              </li>
            ))}
          </ul>
        )}
        {access.mayApprove ? (
          <ThresholdForm
            defaultCurrency={defaultCurrency}
            locale={locale}
            onDone={() => onNotice(t("done"))}
            organizationId={organizationId}
            rules={rules}
          />
        ) : (
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("suppliers.needsApprove")}
          </p>
        )}
      </section>
    </div>
  );
}

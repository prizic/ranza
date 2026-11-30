"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type {
  ChargeItem,
  FolioLine,
  FolioSummary,
  PaymentMethod,
  TaxRule,
} from "@ranza/folios";
import { ChoiceGroup, DialogSection, fieldClassName } from "@ranza/ui";
import { formatMoney, isolate, type SupportedLocale } from "@ranza/i18n";
import { parseAmount, toTypedAmount } from "../../../lib/amount";
import { PAYMENT_METHODS } from "../../../lib/payment-methods";
import { previewTax } from "../../../lib/tax-preview";
import {
  openSplitFolio,
  postAdjustment,
  postTaxedCharge,
  refundPayment,
  reverseTransfer,
  transferCharge,
} from "../../../server/finance";
import { BillingDialog, TextSection } from "./billing-dialog";
import type { FolioSubject } from "./folio-forms";

/**
 * The billing actions beyond posting a plain charge and a payment (ADR 0072).
 * None decides whether the viewer may: the database does, and the page only
 * hides a button the policy would refuse.
 */

const selectClassName = `${fieldClassName} w-full`;

/** A charge off the catalogue, or typed in, with its tax read back first. */
export function CatalogueChargeDialog({
  folio,
  items,
  locale,
  rules,
}: {
  folio: FolioSubject;
  items: readonly ChargeItem[];
  locale: SupportedLocale;
  rules: readonly TaxRule[];
}) {
  const b = useTranslations("billing");
  const active = rules.filter((rule) => rule.isActive);
  return (
    <BillingDialog
      action={postTaxedCharge}
      currency={folio.currency}
      eyebrow={b("catalogue.title")}
      heading={isolate(folio.who)}
      hidden={{ folio: folio.folioId }}
      locale={locale}
      refused={b("catalogue.refused")}
      submit={b("catalogue.submit")}
      submitting={b("catalogue.submitting")}
      trigger={b("catalogue.title")}
    >
      <CatalogueFields
        currency={folio.currency}
        items={items.filter((item) => item.isActive)}
        locale={locale}
        rules={active}
      />
    </BillingDialog>
  );
}

function CatalogueFields({
  currency,
  items,
  locale,
  rules,
}: {
  currency: string;
  items: readonly ChargeItem[];
  locale: SupportedLocale;
  rules: readonly TaxRule[];
}) {
  const b = useTranslations("billing");
  const [itemId, setItemId] = useState("");
  const [ruleId, setRuleId] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");

  const choose = (id: string) => {
    setItemId(id);
    const item = items.find((candidate) => candidate.id === id);
    if (!item) return;
    setDescription(item.name);
    setAmount(toTypedAmount(item.defaultAmountMinor, currency));
    setRuleId(item.taxRuleId ?? "");
  };

  const rule = rules.find((candidate) => candidate.id === ruleId);
  const parsed = parseAmount(amount, currency, locale);
  const split =
    rule && parsed.ok && parsed.minor > 0
      ? previewTax(parsed.minor, rule.rateBps, rule.isInclusive)
      : null;
  const money = (minor: number) => formatMoney(minor, currency, locale);

  return (
    <>
      {items.length > 0 ? (
        <DialogSection labelFor="cat-item" title={b("catalogue.item")}>
          <select
            className={selectClassName}
            id="cat-item"
            name="item"
            onChange={(event) => choose(event.target.value)}
            value={itemId}
          >
            <option value="">{b("catalogue.custom")}</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </DialogSection>
      ) : (
        <input name="item" type="hidden" value="" />
      )}
      <DialogSection
        labelFor="cat-description"
        title={b("catalogue.description")}
      >
        <input
          className={fieldClassName}
          id="cat-description"
          maxLength={200}
          name="description"
          onChange={(event) => setDescription(event.target.value)}
          required
          value={description}
        />
      </DialogSection>
      <DialogSection labelFor="cat-amount" title={b("catalogue.amount")}>
        <input
          autoComplete="off"
          className={fieldClassName}
          id="cat-amount"
          inputMode="decimal"
          name="amount"
          onChange={(event) => setAmount(event.target.value)}
          required
          value={amount}
        />
      </DialogSection>
      <DialogSection
        hint={
          split && rule
            ? rule.isInclusive
              ? b("catalogue.previewInclusive", {
                  total: money(split.totalMinor),
                  tax: money(split.taxMinor),
                })
              : b("catalogue.previewExclusive", {
                  net: money(split.netMinor),
                  tax: money(split.taxMinor),
                  total: money(split.totalMinor),
                })
            : undefined
        }
        labelFor="cat-rule"
        title={b("catalogue.tax")}
      >
        <select
          className={selectClassName}
          id="cat-rule"
          name="taxRule"
          onChange={(event) => setRuleId(event.target.value)}
          value={ruleId}
        >
          <option value="">{b("catalogue.noTax")}</option>
          {rules.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name} ·{" "}
              {b(
                candidate.isInclusive
                  ? "catalogue.inclusiveRate"
                  : "catalogue.exclusiveRate",
                { rate: candidate.rateBps / 100 },
              )}
            </option>
          ))}
        </select>
      </DialogSection>
    </>
  );
}

/** A discount or a goodwill credit, with the reason it is kept with. */
export function AdjustmentDialog({
  charges,
  folio,
  locale,
}: {
  /** The open, uncancelled charges a discount can be tied to. */
  charges: readonly FolioLine[];
  folio: FolioSubject;
  locale: SupportedLocale;
}) {
  const b = useTranslations("billing");
  const [kind, setKind] = useState("discount");
  return (
    <BillingDialog
      action={postAdjustment}
      currency={folio.currency}
      eyebrow={b("adjust.title")}
      heading={isolate(folio.who)}
      hidden={{ folio: folio.folioId }}
      locale={locale}
      refused={b("adjust.refused")}
      submit={b("adjust.submit")}
      submitting={b("adjust.submitting")}
      trigger={b("adjust.title")}
    >
      <DialogSection title={b("adjust.kind")} titleId="adjust-kind">
        <ChoiceGroup
          labelledBy="adjust-kind"
          name="kind"
          onChange={setKind}
          options={[
            { label: b("adjust.discount"), value: "discount" },
            { label: b("adjust.credit"), value: "credit" },
          ]}
          required
          value={kind}
        />
      </DialogSection>
      <TextSection
        id="adjust-amount"
        inputMode="decimal"
        name="amount"
        required
        title={b("adjust.amount")}
      />
      <TextSection
        hint={b("adjust.reasonHint")}
        id="adjust-reason"
        maxLength={200}
        name="reason"
        required
        title={b("adjust.reason")}
      />
      {kind === "discount" && charges.length > 0 ? (
        <DialogSection labelFor="adjust-parent" title={b("adjust.appliesTo")}>
          <select
            className={selectClassName}
            defaultValue=""
            id="adjust-parent"
            name="parent"
          >
            <option value="">{b("adjust.wholeBill")}</option>
            {charges.map((line) => (
              <option key={line.lineId} value={line.lineId}>
                {line.description} ·{" "}
                {formatMoney(line.amountMinor, folio.currency, locale)}
              </option>
            ))}
          </select>
        </DialogSection>
      ) : (
        <input name="parent" type="hidden" value="" />
      )}
    </BillingDialog>
  );
}

/** Money back to the Guest, up to what was paid and is still held. */
export function RefundDialog({
  folio,
  locale,
  refundableMinor,
}: {
  folio: FolioSubject;
  locale: SupportedLocale;
  refundableMinor: number;
}) {
  const b = useTranslations("billing");
  const t = useTranslations();
  const [method, setMethod] = useState<PaymentMethod>("cash");
  return (
    <BillingDialog
      action={refundPayment}
      art="/illustrations/dialogs/reverse.svg"
      currency={folio.currency}
      disabled={refundableMinor <= 0}
      eyebrow={b("refund.title")}
      heading={isolate(folio.who)}
      hidden={{ folio: folio.folioId }}
      locale={locale}
      refused={b("refund.refused")}
      submit={b("refund.submit")}
      submitting={b("refund.submitting")}
      tone="danger"
      trigger={b("refund.title")}
    >
      <TextSection
        hint={b("refund.upTo", {
          amount: formatMoney(refundableMinor, folio.currency, locale),
        })}
        id="refund-amount"
        inputMode="decimal"
        name="amount"
        required
        title={b("refund.amount")}
      />
      <DialogSection title={b("refund.method")} titleId="refund-method">
        <ChoiceGroup
          labelledBy="refund-method"
          name="paymentMethod"
          onChange={(value) => setMethod(value as PaymentMethod)}
          options={PAYMENT_METHODS.map((value) => ({
            label: t(`paymentMethods.${value}`),
            value,
          }))}
          required
          value={method}
        />
      </DialogSection>
      <TextSection
        id="refund-reason"
        maxLength={180}
        name="reason"
        required
        title={b("refund.reason")}
      />
    </BillingDialog>
  );
}

/** A second bill for the same Stay, to a company or a person who pays part. */
export function SplitFolioDialog({
  locale,
  stayId,
  currency,
}: {
  currency: string;
  locale: SupportedLocale;
  stayId: string;
}) {
  const b = useTranslations("billing");
  return (
    <BillingDialog
      action={openSplitFolio}
      art="/illustrations/dialogs/new-booking.svg"
      currency={currency}
      eyebrow={b("split.title")}
      heading={b("split.heading")}
      hidden={{ stay: stayId }}
      locale={locale}
      refused={b("split.refused")}
      submit={b("split.submit")}
      submitting={b("split.submitting")}
      trigger={b("split.title")}
    >
      <TextSection
        id="split-label"
        maxLength={60}
        name="label"
        required
        title={b("split.label")}
      />
      <TextSection
        id="split-party"
        maxLength={120}
        name="party"
        required
        title={b("split.party")}
      />
      <TextSection
        hint={b("split.taxIdHint")}
        id="split-tax"
        maxLength={40}
        name="taxId"
        title={b("split.taxId")}
      />
    </BillingDialog>
  );
}

/** Moves one charge to another Folio of the same Stay, with its tax and discount. */
export function TransferDialog({
  charges,
  folio,
  locale,
  targets,
}: {
  charges: readonly FolioLine[];
  folio: FolioSubject;
  locale: SupportedLocale;
  targets: readonly FolioSummary[];
}) {
  const b = useTranslations("billing");
  return (
    <BillingDialog
      action={transferCharge}
      art="/illustrations/dialogs/move-guest.svg"
      currency={folio.currency}
      disabled={charges.length === 0 || targets.length === 0}
      eyebrow={b("transfer.title")}
      heading={isolate(folio.who)}
      hidden={{ folio: folio.folioId }}
      locale={locale}
      refused={b("transfer.refused")}
      submit={b("transfer.submit")}
      submitting={b("transfer.submitting")}
      trigger={b("transfer.title")}
    >
      <DialogSection labelFor="transfer-line" title={b("transfer.charge")}>
        <select
          className={selectClassName}
          id="transfer-line"
          name="line"
          required
        >
          {charges.map((line) => (
            <option key={line.lineId} value={line.lineId}>
              {line.description} ·{" "}
              {formatMoney(line.amountMinor, folio.currency, locale)}
            </option>
          ))}
        </select>
      </DialogSection>
      <DialogSection labelFor="transfer-target" title={b("transfer.target")}>
        <select
          className={selectClassName}
          id="transfer-target"
          name="target"
          required
        >
          {targets.map((target) => (
            <option key={target.folioId} value={target.folioId}>
              {target.billingPartyName ?? target.folioLabel}
              {target.isPrimary ? ` · ${b("switcher.primary")}` : ""}
            </option>
          ))}
        </select>
      </DialogSection>
      <TextSection
        id="transfer-reason"
        maxLength={140}
        name="reason"
        required
        title={b("transfer.reason")}
      />
    </BillingDialog>
  );
}

/** Undoes a move as the pair it was. */
export function UndoTransferDialog({
  folio,
  locale,
  transferPairId,
}: {
  folio: FolioSubject;
  locale: SupportedLocale;
  transferPairId: string;
}) {
  const b = useTranslations("billing");
  return (
    <BillingDialog
      action={reverseTransfer}
      art="/illustrations/dialogs/undo-check-in.svg"
      currency={folio.currency}
      eyebrow={b("undoTransfer.title")}
      heading={isolate(folio.who)}
      hidden={{ pair: transferPairId }}
      locale={locale}
      refused={b("undoTransfer.refused")}
      submit={b("undoTransfer.submit")}
      submitting={b("undoTransfer.submitting")}
      trigger={b("undoTransfer.title")}
      triggerVariant="ghost"
    >
      <TextSection
        id="undo-transfer-reason"
        maxLength={140}
        name="reason"
        required
        title={b("transfer.reason")}
      />
    </BillingDialog>
  );
}

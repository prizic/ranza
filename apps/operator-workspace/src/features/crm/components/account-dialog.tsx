"use client";

import { useTranslations } from "next-intl";
import { ACCOUNT_STATUSES, ACCOUNT_TYPES } from "../../../lib/crm-vocabulary";
import type { AccountRow } from "@ranza/crm";
import type { SupportedLocale } from "@ranza/i18n";
import { toTypedAmount } from "../../../lib/amount";
import { saveAccount } from "../../../server/crm-actions";
import { CrmDialog, CrmField, CrmNote, CrmSelect } from "./crm-dialog";

/** The percentage a basis-point figure is, without a float: 1250 is "12.5". */
function percentOf(bps: number): string {
  const whole = Math.trunc(bps / 100);
  const fraction = bps % 100;
  if (fraction === 0) return String(whole);
  return `${whole}.${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}

/**
 * Opens an account, or changes one. The same form for both: an account is a
 * short list of facts, and the only thing that differs is whether it already
 * has a status to change.
 */
export function AccountDialog({
  account,
  currencyHint,
  locale,
  organizationId,
}: {
  account?: AccountRow | undefined;
  /** The currency the Organization mostly trades in, to prefill a new account. */
  currencyHint: string;
  locale: SupportedLocale;
  organizationId: string;
}) {
  const t = useTranslations("crm");
  const editing = account !== undefined;

  return (
    <CrmDialog
      action={saveAccount}
      art="/illustrations/dialogs/new-booking.svg"
      eyebrow={t("account.eyebrow")}
      heading={editing ? t("account.editTitle") : t("account.newTitle")}
      hidden={{
        organization: organizationId,
        ...(editing ? { account: account.id } : {}),
      }}
      locale={locale}
      size="large"
      submit={editing ? t("account.saveChanges") : t("account.create")}
      submitting={t("saving")}
      trigger={editing ? t("account.edit") : t("account.new")}
      triggerVariant={editing ? "outline" : "default"}
    >
      <CrmSelect
        defaultValue={account?.accountType ?? "corporate"}
        id="account-type"
        name="accountType"
        options={ACCOUNT_TYPES.map((value) => ({
          value,
          label: t(`account.types.${value}`),
        }))}
        title={t("account.type")}
      />
      <CrmField
        defaultValue={account?.name}
        id="account-name"
        maxLength={200}
        name="name"
        required
        title={t("account.name")}
      />
      {editing ? (
        <CrmSelect
          defaultValue={account.status}
          hint={t("account.statusHint")}
          id="account-status"
          name="status"
          options={ACCOUNT_STATUSES.map((value) => ({
            value,
            label: t(`account.statuses.${value}`),
          }))}
          title={t("account.status")}
        />
      ) : null}
      <CrmField
        defaultValue={account?.taxId ?? undefined}
        id="account-tax"
        maxLength={64}
        name="taxId"
        title={t("account.taxId")}
      />
      <CrmField
        defaultValue={account?.contactName ?? undefined}
        id="account-contact"
        maxLength={200}
        name="contactName"
        title={t("account.contactName")}
      />
      <CrmField
        defaultValue={account?.contactEmail ?? undefined}
        id="account-email"
        inputMode="email"
        maxLength={254}
        name="contactEmail"
        title={t("account.contactEmail")}
        type="email"
      />
      <CrmField
        defaultValue={account?.contactPhone ?? undefined}
        id="account-phone"
        inputMode="tel"
        maxLength={40}
        name="contactPhone"
        title={t("account.contactPhone")}
        type="tel"
      />
      <CrmNote
        defaultValue={account?.billingAddress}
        id="account-address"
        maxLength={500}
        name="billingAddress"
        rows={2}
        title={t("account.billingAddress")}
      />
      <CrmField
        defaultValue={account ? percentOf(account.negotiatedDiscountBps) : ""}
        hint={t("account.discountHint")}
        id="account-discount"
        inputMode="decimal"
        name="discountPercent"
        title={t("account.discount")}
      />
      <CrmField
        defaultValue={account?.currency ?? currencyHint}
        id="account-currency"
        maxLength={3}
        name="currency"
        title={t("account.currency")}
      />
      <CrmField
        defaultValue={
          account?.creditLimitMinor && account.currency
            ? toTypedAmount(Number(account.creditLimitMinor), account.currency)
            : ""
        }
        hint={t("account.creditLimitHint")}
        id="account-limit"
        inputMode="decimal"
        name="creditLimit"
        title={t("account.creditLimit")}
      />
      <CrmNote
        defaultValue={account?.notes}
        id="account-notes"
        name="notes"
        title={t("account.notes")}
      />
    </CrmDialog>
  );
}

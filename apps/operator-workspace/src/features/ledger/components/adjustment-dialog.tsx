"use client";

import { useTranslations } from "next-intl";
import { Combobox, DialogSection } from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import { usePickerLabels } from "../../../lib/picker-labels";
import { postAdjustment } from "../../../server/accounting-actions";
import { accountLabel, useAccountNames } from "../account-names";
import { BooksDialog, BooksField, BooksNote } from "./books-dialog";

/**
 * A manual adjusting entry between two accounts: the common case of the
 * books' own corrections. Dated today and in the currency the ledger is
 * mostly kept in, so what is left to say is which accounts, how much and why.
 * An entry with more than two lines is posted by the same command and has no
 * screen yet.
 */
export function AdjustmentDialog({
  accounts,
  currency,
  locale,
  organizationId,
  today,
}: {
  accounts: readonly { id: string; code: string; name: string }[];
  currency: string;
  locale: SupportedLocale;
  organizationId: string;
  today: string;
}) {
  const t = useTranslations("ledger");
  const names = useAccountNames();
  const labels = usePickerLabels(t("pickAccount"));
  const options = accounts.map((account) => ({
    value: account.id,
    label: `${account.code} · ${accountLabel(account, names)}`,
  }));

  return (
    <BooksDialog
      action={postAdjustment}
      art="/illustrations/dialogs/reverse.svg"
      eyebrow={t("adjustEyebrow")}
      heading={t("adjustTitle")}
      hidden={{ organization: organizationId }}
      locale={locale}
      submit={t("adjustSubmit")}
      submitting={t("saving")}
      trigger={t("adjustTrigger")}
    >
      <DialogSection labelFor="adjust-debit" title={t("adjustDebit")}>
        <Combobox
          id="adjust-debit"
          labels={labels}
          name="debitAccount"
          options={options}
        />
      </DialogSection>
      <DialogSection labelFor="adjust-credit" title={t("adjustCredit")}>
        <Combobox
          id="adjust-credit"
          labels={labels}
          name="creditAccount"
          options={options}
        />
      </DialogSection>
      <BooksField
        id="adjust-amount"
        inputMode="decimal"
        name="amount"
        title={t("amount")}
      />
      <BooksField
        defaultValue={currency}
        id="adjust-currency"
        maxLength={3}
        name="currency"
        title={t("currency")}
      />
      <BooksField
        defaultValue={today}
        id="adjust-date"
        name="entryDate"
        title={t("adjustDate")}
        type="date"
      />
      <BooksNote
        hint={t("adjustMemoHint")}
        id="adjust-memo"
        name="memo"
        title={t("adjustMemo")}
      />
    </BooksDialog>
  );
}

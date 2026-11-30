"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import { reverseEntry } from "../../../server/accounting-actions";
import { BooksDialog, BooksField, BooksNote } from "./books-dialog";

/**
 * Reversing an adjusting or payroll entry, on the entry itself. Prefilled with
 * today as the reversal's date; the reason is the only thing left to write.
 * The reversal is the exact mirror and the pair stays in the journal, so this
 * says what will be posted rather than offering to delete anything.
 */
export function ReverseDialog({
  entryId,
  locale,
  today,
}: {
  entryId: string;
  locale: SupportedLocale;
  today: string;
}) {
  const t = useTranslations("ledger");
  return (
    <BooksDialog
      action={reverseEntry}
      art="/illustrations/dialogs/reverse.svg"
      eyebrow={t("reverseEyebrow")}
      heading={t("reverseTitle")}
      hidden={{ entry: entryId }}
      locale={locale}
      submit={t("reverseSubmit")}
      submitting={t("saving")}
      tone="danger"
      trigger={t("reverseTrigger")}
    >
      <p className="m-0 text-sm text-muted-foreground">{t("reverseEffect")}</p>
      <BooksField
        defaultValue={today}
        id="reverse-date"
        name="entryDate"
        title={t("reverseDate")}
        type="date"
      />
      <BooksNote
        hint={t("reasonHint")}
        id="reverse-reason"
        name="reason"
        title={t("reason")}
      />
    </BooksDialog>
  );
}

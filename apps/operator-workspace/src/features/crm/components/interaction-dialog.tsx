"use client";

import { useTranslations } from "next-intl";
import { INTERACTION_KINDS } from "../../../lib/crm-vocabulary";
import type { SupportedLocale } from "@ranza/i18n";
import { recordInteraction } from "../../../server/crm-actions";
import { CrmDialog, CrmNote, CrmSelect } from "./crm-dialog";

/**
 * A call, a meeting, a contract or a note, written once and kept as history:
 * an interaction cannot be edited afterwards, only erased under KVKK with the
 * Guest it was about.
 */
export function InteractionDialog({
  accountId,
  guestId,
  locale,
}: {
  accountId?: string | undefined;
  guestId?: string | undefined;
  locale: SupportedLocale;
}) {
  const t = useTranslations("crm");
  return (
    <CrmDialog
      action={recordInteraction}
      art="/illustrations/dialogs/bell.svg"
      eyebrow={t("interaction.eyebrow")}
      heading={t("interaction.title")}
      hidden={{
        ...(accountId ? { account: accountId } : {}),
        ...(guestId ? { guest: guestId } : {}),
      }}
      locale={locale}
      submit={t("interaction.submit")}
      submitting={t("saving")}
      trigger={t("interaction.trigger")}
    >
      <CrmSelect
        defaultValue="note"
        id="interaction-kind"
        name="kind"
        options={INTERACTION_KINDS.map((value) => ({
          value,
          label: t(`interaction.kinds.${value}`),
        }))}
        title={t("interaction.kind")}
      />
      <CrmNote
        hint={t("interaction.summaryHint")}
        id="interaction-summary"
        name="summary"
        required
        title={t("interaction.summary")}
      />
    </CrmDialog>
  );
}

"use client";

import { useTranslations } from "next-intl";
import { CONSENT_CHANNELS } from "../../../lib/crm-vocabulary";
import type { ConsentChannel } from "@ranza/crm";
import type { SupportedLocale } from "@ranza/i18n";
import { recordConsent } from "../../../server/crm-actions";
import { CrmDialog, CrmField, CrmSelect } from "./crm-dialog";

/**
 * Records that a Guest agreed to be written to on a channel, or withdrew. The
 * record is a new row, never an edit: what the Guest said, when and how stays
 * in the log, and the latest row is what a campaign obeys.
 */
export function ConsentDialog({
  channel,
  granted,
  guestId,
  locale,
}: {
  channel?: ConsentChannel | undefined;
  granted: boolean;
  guestId: string;
  locale: SupportedLocale;
}) {
  const t = useTranslations("crm");
  return (
    <CrmDialog
      action={recordConsent}
      art="/illustrations/dialogs/bell.svg"
      eyebrow={t("consent.eyebrow")}
      heading={granted ? t("consent.grantTitle") : t("consent.withdrawTitle")}
      hidden={{ guest: guestId, granted: granted ? "yes" : "no" }}
      locale={locale}
      submit={granted ? t("consent.grantSubmit") : t("consent.withdrawSubmit")}
      submitting={t("saving")}
      tone={granted ? undefined : "danger"}
      trigger={granted ? t("consent.grant") : t("consent.withdraw")}
      triggerVariant={granted ? "default" : "outline"}
    >
      <CrmSelect
        defaultValue={channel ?? "email"}
        id={`consent-channel-${granted ? "yes" : "no"}`}
        name="channel"
        options={CONSENT_CHANNELS.map((value) => ({
          value,
          label: t(`consent.channels.${value}`),
        }))}
        title={t("consent.channel")}
      />
      <CrmField
        defaultValue={granted ? "front_desk_form" : "guest_request"}
        hint={t("consent.sourceHint")}
        id={`consent-source-${granted ? "yes" : "no"}`}
        maxLength={80}
        name="source"
        required
        title={t("consent.source")}
      />
    </CrmDialog>
  );
}

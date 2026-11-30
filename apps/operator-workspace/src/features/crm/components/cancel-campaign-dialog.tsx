"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import { cancelCampaign } from "../../../server/crm-actions";
import { CrmDialog } from "./crm-dialog";

/** Withdraws a draft that will not be sent. A sent campaign cannot be cancelled. */
export function CancelCampaignDialog({
  campaignId,
  campaignName,
  locale,
}: {
  campaignId: string;
  campaignName: string;
  locale: SupportedLocale;
}) {
  const t = useTranslations("crm");
  return (
    <CrmDialog
      action={cancelCampaign}
      art="/illustrations/dialogs/cancel-booking.svg"
      eyebrow={t("campaign.eyebrow")}
      heading={t("campaign.cancelTitle", { name: campaignName })}
      hidden={{ campaign: campaignId }}
      locale={locale}
      submit={t("campaign.cancelSubmit")}
      submitting={t("saving")}
      tone="danger"
      trigger={t("campaign.cancel")}
      triggerVariant="ghost"
    >
      <p className="py-3 text-sm">{t("campaign.cancelBody")}</p>
    </CrmDialog>
  );
}

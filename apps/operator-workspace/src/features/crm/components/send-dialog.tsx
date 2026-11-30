"use client";

import { useTranslations } from "next-intl";
import { AUDIENCE_BUCKETS } from "../../../lib/crm-vocabulary";
import type { AudiencePreview } from "@ranza/crm";
import type { SupportedLocale } from "@ranza/i18n";
import { sendCampaign } from "../../../server/crm-actions";
import { campaignLanguage } from "../query";
import { CrmDialog } from "./crm-dialog";

/**
 * Sending is the one act here that cannot be taken back, so it is a confirm and
 * not a click: it says who the campaign will reach, who it will not and why,
 * and in which language, before the button that sends.
 */
export function SendDialog({
  campaignId,
  campaignName,
  hasWords,
  language,
  locale,
  preview,
}: {
  campaignId: string;
  campaignName: string;
  /** Whether the campaign has words in the language it will be sent in. */
  hasWords: boolean;
  language: string;
  locale: SupportedLocale;
  preview: AudiencePreview | null;
}) {
  const t = useTranslations("crm");
  const languageName = t(`campaign.languages.${campaignLanguage(language)}`);
  return (
    <CrmDialog
      action={sendCampaign}
      art="/illustrations/dialogs/bell.svg"
      eyebrow={t("send.eyebrow")}
      heading={t("send.title", { name: campaignName })}
      hidden={{ campaign: campaignId }}
      locale={locale}
      submit={t("send.submit")}
      submitting={t("send.sending")}
      trigger={t("send.trigger")}
      triggerVariant="default"
    >
      <p className="py-3 text-sm">
        {t("send.language", { language: languageName })}
      </p>
      {!hasWords ? (
        <p className="pb-3 text-sm text-destructive">
          {t("send.noWords", { language: languageName })}
        </p>
      ) : null}
      {preview === null ? (
        <p className="pb-3 text-sm text-muted-foreground">
          {t("send.previewDenied")}
        </p>
      ) : (
        <dl className="grid gap-3 pb-3 sm:grid-cols-2">
          {AUDIENCE_BUCKETS.map((bucket) => (
            <div key={bucket}>
              <dt className="text-sm text-muted-foreground">
                {t(`audience.${bucket}`)}
              </dt>
              <dd className="text-step-1 font-semibold tabular-nums">
                {preview.totals[bucket]}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="pb-3 text-sm text-muted-foreground">{t("audience.rule")}</p>
      <p className="pb-3 text-sm font-medium">{t("send.final")}</p>
    </CrmDialog>
  );
}

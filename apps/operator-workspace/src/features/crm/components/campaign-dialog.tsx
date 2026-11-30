"use client";

import { useTranslations } from "next-intl";
import { CONSENT_CHANNELS } from "../../../lib/crm-vocabulary";
import type { CampaignRow, SegmentRow } from "@ranza/crm";
import type { SupportedLocale } from "@ranza/i18n";
import { saveCampaign } from "../../../server/crm-actions";
import { campaignLanguage } from "../query";
import { CrmDialog, CrmField, CrmNote, CrmSelect } from "./crm-dialog";

const LOCALES = ["tr", "en", "ar"] as const;
const SUFFIX = { tr: "Tr", en: "En", ar: "Ar" } as const;

/**
 * A campaign: a channel, who it is for and the words, written in as many
 * languages as the Organization wants to be able to send in. It is sent in the
 * Organization's own language, so the form says which language that is and
 * asks for it first; a campaign with no words in that language cannot be sent.
 */
export function CampaignDialog({
  campaign,
  locale,
  organizationId,
  organizationLocale,
  propertyId,
  scopeOptions,
  segments,
}: {
  campaign?: CampaignRow | undefined;
  locale: SupportedLocale;
  organizationId: string;
  organizationLocale: string;
  propertyId: string;
  scopeOptions: readonly ("organization" | "property")[];
  segments: readonly SegmentRow[];
}) {
  const t = useTranslations("crm");
  const editing = campaign !== undefined;
  const ordered = [
    ...LOCALES.filter((language) => language === organizationLocale),
    ...LOCALES.filter((language) => language !== organizationLocale),
  ];

  return (
    <CrmDialog
      action={saveCampaign}
      art="/illustrations/dialogs/bell.svg"
      eyebrow={t("campaign.eyebrow")}
      heading={editing ? t("campaign.editTitle") : t("campaign.newTitle")}
      hidden={{
        organization: organizationId,
        ...(editing ? { campaign: campaign.id } : {}),
        ...(editing && campaign.propertyId
          ? { property: campaign.propertyId }
          : {}),
      }}
      locale={locale}
      size="large"
      submit={editing ? t("campaign.saveChanges") : t("campaign.create")}
      submitting={t("saving")}
      trigger={editing ? t("campaign.edit") : t("campaign.new")}
      triggerVariant={editing ? "ghost" : "default"}
    >
      <CrmField
        defaultValue={campaign?.name}
        id="campaign-name"
        maxLength={120}
        name="name"
        required
        title={t("campaign.name")}
      />
      <CrmSelect
        defaultValue={campaign?.channel ?? "email"}
        id="campaign-channel"
        name="channel"
        options={CONSENT_CHANNELS.map((value) => ({
          value,
          label: t(`consent.channels.${value}`),
        }))}
        title={t("campaign.channel")}
      />
      <CrmSelect
        defaultValue={campaign?.segmentId ?? ""}
        hint={t("campaign.segmentHint")}
        id="campaign-segment"
        name="segment"
        options={[
          { value: "", label: t("campaign.everyone") },
          ...segments
            .filter((segment) => !segment.archived)
            .map((segment) => ({ value: segment.id, label: segment.name })),
        ]}
        title={t("campaign.segment")}
      />
      {!editing && scopeOptions.length > 1 ? (
        <CrmSelect
          defaultValue=""
          id="campaign-scope"
          name="property"
          options={[
            { value: "", label: t("segment.scopeOrganization") },
            { value: propertyId, label: t("segment.scopeProperty") },
          ]}
          title={t("segment.scope")}
        />
      ) : !editing && scopeOptions[0] === "property" ? (
        <input name="property" type="hidden" value={propertyId} />
      ) : null}
      <p className="text-sm text-muted-foreground">
        {t("campaign.sendLanguage", {
          language: t(
            `campaign.languages.${campaignLanguage(organizationLocale)}`,
          ),
        })}
      </p>
      {ordered.map((language) => (
        <div key={language}>
          <CrmField
            defaultValue={campaign?.subjects[language] ?? undefined}
            id={`campaign-subject-${language}`}
            maxLength={200}
            name={`subject${SUFFIX[language]}`}
            title={t("campaign.subjectIn", {
              language: t(`campaign.languages.${language}`),
            })}
          />
          <CrmNote
            defaultValue={campaign?.bodies[language]}
            id={`campaign-body-${language}`}
            maxLength={5000}
            name={`body${SUFFIX[language]}`}
            rows={4}
            title={t("campaign.bodyIn", {
              language: t(`campaign.languages.${language}`),
            })}
          />
        </div>
      ))}
    </CrmDialog>
  );
}

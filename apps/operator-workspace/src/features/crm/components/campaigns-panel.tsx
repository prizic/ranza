import { getTranslations } from "next-intl/server";
import type {
  AudiencePreview,
  CampaignDelivery,
  CampaignRow,
  SegmentRow,
} from "@ranza/crm";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import {
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { campaignLanguage } from "../query";
import { CampaignDialog } from "./campaign-dialog";
import { CancelCampaignDialog } from "./cancel-campaign-dialog";
import { SendDialog } from "./send-dialog";

/**
 * Campaigns and what became of each: who was written to, and for every Guest
 * who was not, why.
 *
 * A campaign writes only to a Guest whose latest consent on its channel is a
 * grant and who has not been erased. The counts here come from the send ledger,
 * not from the messages, so they say what was decided even for the Guests who
 * were never written to. Sending asks for the permission to send, which is a
 * separate permission from the one to draft.
 */
export async function CampaignsPanel({
  campaigns,
  deliveries,
  locale,
  mayManageOrganization,
  mayManageProperty,
  maySendOrganization,
  maySendProperty,
  organizationId,
  organizationLocale,
  previews,
  propertyId,
  segments,
}: {
  campaigns: readonly CampaignRow[];
  deliveries: Readonly<Record<string, CampaignDelivery>>;
  locale: SupportedLocale;
  mayManageOrganization: boolean;
  mayManageProperty: boolean;
  maySendOrganization: boolean;
  maySendProperty: boolean;
  organizationId: string;
  organizationLocale: string;
  previews: Readonly<Record<string, AudiencePreview | null>>;
  propertyId: string;
  segments: readonly SegmentRow[];
}) {
  const t = await getTranslations("crm");
  const scopeOptions = [
    ...(mayManageOrganization ? (["organization"] as const) : []),
    ...(mayManageProperty ? (["property"] as const) : []),
  ];
  const manageable = (campaign: CampaignRow) =>
    campaign.propertyId
      ? mayManageProperty && campaign.propertyId === propertyId
      : mayManageOrganization;
  const sendable = (campaign: CampaignRow) =>
    campaign.propertyId
      ? maySendProperty && campaign.propertyId === propertyId
      : maySendOrganization;

  return (
    <section aria-labelledby="crm-campaigns" className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="crm-campaigns">
            {t("campaign.heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("campaign.subheading")}
          </p>
        </div>
        {scopeOptions.length > 0 ? (
          <CampaignDialog
            locale={locale}
            organizationId={organizationId}
            organizationLocale={organizationLocale}
            propertyId={propertyId}
            scopeOptions={scopeOptions}
            segments={segments}
          />
        ) : null}
      </div>

      {campaigns.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            description={t("campaign.emptyDescription")}
            title={t("campaign.emptyTitle")}
          />
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("campaign.columns.name")}</TableHead>
                <TableHead>{t("campaign.columns.audience")}</TableHead>
                <TableHead>{t("campaign.columns.status")}</TableHead>
                <TableHead className="text-end">
                  {t("audience.dispatched")}
                </TableHead>
                <TableHead className="text-end">
                  {t("audience.skipped_no_consent")}
                </TableHead>
                <TableHead className="text-end">
                  {t("audience.skipped_anonymized")}
                </TableHead>
                <TableHead className="text-end">
                  {t("audience.failed")}
                </TableHead>
                <TableHead>
                  <span className="sr-only">
                    {t("campaign.columns.actions")}
                  </span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((campaign) => {
                const delivery = deliveries[campaign.id];
                const draft = campaign.status === "draft";
                return (
                  <TableRow key={campaign.id}>
                    <TableCell className="font-medium">
                      {campaign.name}
                      <p className="text-xs font-normal text-muted-foreground">
                        {t(`consent.channels.${campaign.channel}`)}
                        {campaign.propertyId
                          ? ` · ${t("segment.scopeProperty")}`
                          : ""}
                      </p>
                    </TableCell>
                    <TableCell>
                      {campaign.segmentName ?? t("campaign.everyone")}
                    </TableCell>
                    <TableCell>
                      {t(`campaign.statuses.${campaign.status}`)}
                      {campaign.sentAt ? (
                        <p className="text-xs text-muted-foreground">
                          {formatDate(new Date(campaign.sentAt), locale, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      ) : null}
                      {delivery && delivery.delivery.length > 0 ? (
                        <p className="text-xs text-muted-foreground">
                          {delivery.delivery
                            .map((row) => `${row.status} ${row.count}`)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </TableCell>
                    {(
                      [
                        "dispatched",
                        "skipped_no_consent",
                        "skipped_anonymized",
                        "failed",
                      ] as const
                    ).map((bucket) => (
                      <TableCell className="text-end tabular-nums" key={bucket}>
                        {campaign.status === "sent"
                          ? campaign.counts[bucket]
                          : "—"}
                      </TableCell>
                    ))}
                    <TableCell className="text-end">
                      {draft ? (
                        <div className="flex flex-wrap justify-end gap-2">
                          {manageable(campaign) ? (
                            <CampaignDialog
                              campaign={campaign}
                              locale={locale}
                              organizationId={organizationId}
                              organizationLocale={organizationLocale}
                              propertyId={propertyId}
                              scopeOptions={scopeOptions}
                              segments={segments}
                            />
                          ) : null}
                          {manageable(campaign) ? (
                            <CancelCampaignDialog
                              campaignId={campaign.id}
                              campaignName={campaign.name}
                              locale={locale}
                            />
                          ) : null}
                          {sendable(campaign) ? (
                            <SendDialog
                              campaignId={campaign.id}
                              campaignName={campaign.name}
                              hasWords={
                                (campaign.bodies[
                                  campaignLanguage(organizationLocale)
                                ] ?? "") !== ""
                              }
                              language={organizationLocale}
                              locale={locale}
                              preview={previews[campaign.id] ?? null}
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
        </div>
      )}
    </section>
  );
}

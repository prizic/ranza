import { notFound } from "next/navigation";
import { localizeHref, isSupportedLocale } from "@ranza/i18n";
import type { AudiencePreview, CampaignDelivery } from "@ranza/crm";
import { setRequestLocale } from "next-intl/server";
import { AccountsPanel } from "../../../../features/crm/components/accounts-panel";
import { CampaignsPanel } from "../../../../features/crm/components/campaigns-panel";
import { ConsentPanel } from "../../../../features/crm/components/consent-panel";
import { CrmTabs } from "../../../../features/crm/components/crm-tabs";
import { FeedbackPanel } from "../../../../features/crm/components/feedback-panel";
import { SegmentsPanel } from "../../../../features/crm/components/segments-panel";
import { crmHref, readCrmSearch } from "../../../../features/crm/query";
import { gateOf } from "../../../../lib/screens";
import { propertyCurrency } from "../../../../server/accounting";
import {
  crmAbilities,
  crmAccountDetail,
  crmAccounts,
  crmCampaignDelivery,
  crmCampaigns,
  crmFeedback,
  crmGuestConsent,
  crmGuestSearch,
  crmPreview,
  crmSegments,
} from "../../../../server/crm";
import { guestProfile } from "../../../../server/guest-360";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";
import { ScreenDenied } from "../screen-denied";

const SEGMENT = "crm";

/** How many drafts and sent campaigns are enriched on one page; the rest show without. */
const ENRICHED = 10;

/**
 * Customers (blueprint 5.12, ADR 0080): accounts, consent, segments, campaigns
 * and guest feedback.
 *
 * The rows are the Organization's, not a Property's, so `?property=` says which
 * Organization these are and which Property the feedback, and a campaign for
 * one Property, belong to. Nothing is filtered again here: the permission, the
 * reach and the capability are asked by the read policies inside each read, and
 * a viewer who may not read something is told so rather than shown a zero.
 *
 * A campaign writes only to a Guest whose consent is on record and who has not
 * been erased. That rule is the database's and no setting on this page can
 * loosen it; the page only shows it working.
 */
export default async function CrmPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const raw = await searchParams;
  const gate = gateOf(SEGMENT);
  const route = localizeHref(locale, SEGMENT);
  const properties = await screenProperties(gate);
  const property = await frontDeskProperty(properties, raw, route);

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(
          gate,
          typeof raw.property === "string" ? raw.property : undefined,
        )}
        locale={locale}
      />
    );
  }

  const search = readCrmSearch(raw);
  const organizationId = property.organizationId;
  const propertyId = property.propertyId;
  const abilities = await crmAbilities(organizationId, propertyId);

  const tabs = (
    <div className="mt-4">
      <CrmTabs
        current={search.tab}
        hrefs={{
          accounts: crmHref(route, propertyId, {}),
          consent: crmHref(route, propertyId, { tab: "consent" }),
          campaigns: crmHref(route, propertyId, { tab: "campaigns" }),
          feedback: crmHref(route, propertyId, { tab: "feedback" }),
        }}
      />
    </div>
  );
  const heading = (
    <p className="text-sm text-muted-foreground">
      {/* Which Organization, and the Property the feedback and campaigns below are at. */}
      {property.organizationName} · {property.propertyName}
    </p>
  );

  if (search.tab === "feedback") {
    const feedback = await crmFeedback(organizationId, propertyId);
    return (
      <>
        {heading}
        {tabs}
        <FeedbackPanel
          locale={locale}
          mayManage={abilities.property.manage}
          propertyId={propertyId}
          rows={feedback.rows}
          summary={feedback.summary}
        />
      </>
    );
  }

  if (search.tab === "campaigns") {
    const [campaigns, segments] = await Promise.all([
      crmCampaigns(organizationId),
      crmSegments(organizationId),
    ]);
    const previews: Record<string, AudiencePreview | null> = {};
    const deliveries: Record<string, CampaignDelivery> = {};
    await Promise.all([
      ...campaigns
        .filter((campaign) => campaign.status === "draft")
        .slice(0, ENRICHED)
        .map(async (campaign) => {
          const segment = segments.find((row) => row.id === campaign.segmentId);
          previews[campaign.id] = await crmPreview(
            organizationId,
            campaign.propertyId,
            segment?.criteria ?? {},
            campaign.channel,
          );
        }),
      ...campaigns
        .filter((campaign) => campaign.status === "sent")
        .slice(0, ENRICHED)
        .map(async (campaign) => {
          deliveries[campaign.id] = await crmCampaignDelivery(campaign.id);
        }),
    ]);
    return (
      <>
        {heading}
        {tabs}
        <CampaignsPanel
          campaigns={campaigns}
          deliveries={deliveries}
          locale={locale}
          mayManageOrganization={abilities.organization.manage}
          mayManageProperty={abilities.property.manage}
          maySendOrganization={abilities.organization.send}
          maySendProperty={abilities.property.send}
          organizationId={organizationId}
          organizationLocale={abilities.organizationLocale}
          previews={previews}
          propertyId={propertyId}
          segments={segments}
        />
      </>
    );
  }

  if (search.tab === "consent") {
    const segments = await crmSegments(organizationId);
    const previewed = segments.find((row) => row.id === search.segment) ?? null;
    const preview = previewed
      ? await crmPreview(
          organizationId,
          previewed.propertyId,
          previewed.criteria,
          search.channel,
        )
      : null;
    const matches = await crmGuestSearch(organizationId, search.q);
    const consent = search.guest ? await crmGuestConsent(search.guest) : null;
    const profile = search.guest ? await guestProfile(search.guest) : null;
    return (
      <>
        {heading}
        {tabs}
        <SegmentsPanel
          channel={search.channel}
          locale={locale}
          mayManageOrganization={abilities.organization.manage}
          mayManageProperty={abilities.property.manage}
          organization={abilities.organization}
          organizationId={organizationId}
          preview={preview}
          previewed={previewed}
          propertyId={propertyId}
          route={route}
          segments={segments}
        />
        <ConsentPanel
          consent={consent}
          guestId={search.guest}
          guestName={profile?.profile.fullName ?? null}
          locale={locale}
          matches={matches}
          mayManage={abilities.organization.manage}
          propertyId={propertyId}
          query={search.q}
          route={route}
        />
      </>
    );
  }

  const accounts = abilities.organization.view
    ? await crmAccounts(organizationId)
    : [];
  const openAccount = search.account
    ? (accounts.find((account) => account.id === search.account) ?? null)
    : null;
  const detail = openAccount ? await crmAccountDetail(openAccount.id) : null;
  const guestMatches = openAccount
    ? await crmGuestSearch(organizationId, search.q)
    : [];

  return (
    <>
      {heading}
      {tabs}
      <AccountsPanel
        accounts={accounts}
        currencyHint={await propertyCurrency(propertyId)}
        detail={detail}
        guestMatches={guestMatches}
        guestQuery={search.q}
        locale={locale}
        openAccount={openAccount}
        organization={abilities.organization}
        organizationId={organizationId}
        propertyId={propertyId}
        route={route}
        wholeOrganization={abilities.wholeOrganization}
      />
    </>
  );
}

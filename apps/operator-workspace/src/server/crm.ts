import { withOrganizationContext } from "@ranza/db";
import {
  type AccountGuestRow,
  type AccountProduction,
  type AccountRow,
  type AudiencePreview,
  type CampaignDelivery,
  type CampaignRow,
  type ConsentChannel,
  type ConsentHistoryRow,
  type ConsentState,
  type FeedbackRow,
  type FeedbackSummary,
  type InteractionRow,
  type SegmentCriteria,
  type SegmentRow,
} from "@ranza/crm";
import { getComposition } from "./composition";
import { guestDirectory } from "./guest-360";
import { currentViewer } from "./viewer";

/**
 * CRM, read for its screen (blueprint 5.12, ADR 0080).
 *
 * The same funnel as every read here (ADR 0007): the acting user's context, and
 * the policies decide what comes back. Nothing is filtered again in this file,
 * so a viewer who may not read something gets an empty answer and never rows
 * narrowed by a second check. Whether to *offer* a control is a different
 * question, asked once per page by `crmAbilities`; each command asks again, for
 * real.
 *
 * "Not allowed" is not "none": where a read can be refused its reader is built
 * to say so (`null`), so a screen never draws a zero for a figure it was not
 * permitted to read.
 */

export interface CrmReach {
  view: boolean;
  manage: boolean;
  send: boolean;
}

export interface CrmAbilities {
  /** Accounts, consent and Organization-wide segments and campaigns. */
  organization: CrmReach;
  /** The one Property the screen is open at: its feedback, segments and campaigns. */
  property: CrmReach;
  /** The viewer reaches every Property of the Organization. */
  wholeOrganization: boolean;
  /** What a campaign is sent in: the Organization's own language. */
  organizationLocale: string;
}

const NOBODY: CrmAbilities = {
  organization: { view: false, manage: false, send: false },
  property: { view: false, manage: false, send: false },
  wholeOrganization: false,
  organizationLocale: "en",
};

export async function crmAbilities(
  organizationId: string,
  propertyId: string,
): Promise<CrmAbilities> {
  const viewer = await currentViewer();
  if (!viewer) return NOBODY;
  const rows = await withOrganizationContext(
    getComposition().db,
    { userId: viewer.userId },
    (tx) =>
      tx.$queryRaw<
        {
          orgView: boolean;
          orgManage: boolean;
          orgSend: boolean;
          propView: boolean;
          propManage: boolean;
          propSend: boolean;
          whole: boolean;
          locale: string | null;
        }[]
      >`
        select app.crm_reaches(${organizationId}::uuid, null, 'crm.view')            as "orgView",
               app.crm_reaches(${organizationId}::uuid, null, 'crm.manage')          as "orgManage",
               app.crm_reaches(${organizationId}::uuid, null, 'crm.send_campaigns')  as "orgSend",
               app.crm_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'crm.view')            as "propView",
               app.crm_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'crm.manage')          as "propManage",
               app.crm_reaches(${organizationId}::uuid, ${propertyId}::uuid, 'crm.send_campaigns')  as "propSend",
               app.has_organization_wide_reach(${organizationId}::uuid) as whole,
               (select organization.default_locale from public.organizations as organization
                 where organization.id = ${organizationId}::uuid) as locale
      `,
  );
  const row = rows[0];
  if (!row) return NOBODY;
  return {
    organization: {
      view: row.orgView,
      manage: row.orgManage,
      send: row.orgSend,
    },
    property: {
      view: row.propView,
      manage: row.propManage,
      send: row.propSend,
    },
    wholeOrganization: row.whole,
    organizationLocale: row.locale ?? "en",
  };
}

async function asViewer<T>(
  fallback: T,
  read: (userId: string) => Promise<T>,
): Promise<T> {
  const viewer = await currentViewer();
  return viewer ? read(viewer.userId) : fallback;
}

export const crmAccounts = (organizationId: string): Promise<AccountRow[]> =>
  asViewer([], (userId) =>
    getComposition().crm.listAccounts(userId, organizationId),
  );

export interface AccountDetail {
  guests: AccountGuestRow[];
  production: AccountProduction[];
  interactions: InteractionRow[];
}

export const crmAccountDetail = (accountId: string): Promise<AccountDetail> =>
  asViewer({ guests: [], production: [], interactions: [] }, async (userId) => {
    const crm = getComposition().crm;
    const [guests, production, interactions] = await Promise.all([
      crm.accountGuests(userId, accountId),
      crm.accountProduction(userId, accountId),
      crm.interactions(userId, { accountId }),
    ]);
    return { guests, production, interactions };
  });

export interface GuestConsent {
  states: ConsentState[];
  history: ConsentHistoryRow[];
  interactions: InteractionRow[];
}

export const crmGuestConsent = (guestId: string): Promise<GuestConsent> =>
  asViewer({ states: [], history: [], interactions: [] }, async (userId) => {
    const crm = getComposition().crm;
    const [consent, interactions] = await Promise.all([
      crm.consentOf(userId, guestId),
      crm.interactions(userId, { guestId }),
    ]);
    return { ...consent, interactions };
  });

export const crmSegments = (organizationId: string): Promise<SegmentRow[]> =>
  asViewer([], (userId) =>
    getComposition().crm.listSegments(userId, organizationId),
  );

export const crmCampaigns = (organizationId: string): Promise<CampaignRow[]> =>
  asViewer([], (userId) =>
    getComposition().crm.listCampaigns(userId, organizationId),
  );

export const crmCampaignDelivery = (
  campaignId: string,
): Promise<CampaignDelivery> =>
  asViewer({ ledger: [], delivery: [] }, (userId) =>
    getComposition().crm.campaignDelivery(userId, campaignId),
  );

/**
 * The audience a segment would reach on a channel, counted the way a send
 * counts it. Null when the viewer may not preview it: the answer to "who would
 * this reach" must not be a table of zeros.
 */
export async function crmPreview(
  organizationId: string,
  propertyId: string | null,
  criteria: SegmentCriteria,
  channel: ConsentChannel,
): Promise<AudiencePreview | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  try {
    return await getComposition().crm.previewAudience(
      viewer.userId,
      organizationId,
      propertyId,
      criteria,
      channel,
    );
  } catch (error) {
    if (error instanceof Error && error.name === "CrmRefusedError") return null;
    throw error;
  }
}

export const crmFeedback = (
  organizationId: string,
  propertyId: string | null,
): Promise<{ rows: FeedbackRow[]; summary: FeedbackSummary }> =>
  asViewer(
    { rows: [], summary: { count: 0, averageTenths: null, answered: 0 } },
    (userId) =>
      getComposition().crm.listFeedback(userId, organizationId, propertyId),
  );

/** Guests whose name, email or telephone matches what was typed, for a picker. */
export async function crmGuestSearch(
  organizationId: string,
  text: string,
): Promise<{ guestId: string; fullName: string; anonymized: boolean }[]> {
  if (text.trim() === "") return [];
  const page = await guestDirectory({
    organizationId,
    text: text.trim(),
    status: "active",
  });
  return page.entries.map((entry) => ({
    guestId: entry.guestId,
    fullName: entry.fullName,
    anonymized: entry.anonymized,
  }));
}

import { withOrganizationContext } from "@ranza/db";
import {
  AUDIENCE_BUCKETS,
  type AccountGuestRow,
  type AccountProduction,
  type AccountRow,
  type AudienceBucket,
  type AudiencePreview,
  type CampaignDelivery,
  type CampaignLocale,
  type CampaignRow,
  type ConsentChannel,
  type ConsentHistoryRow,
  type ConsentState,
  type FeedbackRow,
  type FeedbackSummary,
  type InteractionRow,
  type RecipientStatus,
  type SegmentCriteria,
  type SegmentRow,
  type SendResult,
} from "./contracts";
import type { CrmDeps, CrmTransaction } from "./ports";
import { refusal } from "./refusals";

/** The fields of an account a form carries. Empty text is no value. */
export interface AccountInput {
  accountType: string;
  name: string;
  taxId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  billingAddress: string | null;
  negotiatedDiscountBps: number;
  /** Whole minor units, as text so a large limit is not rounded. */
  creditLimitMinor: string | null;
  currency: string | null;
  notes: string | null;
}

/** The words of a campaign, by language; a language left null is not offered. */
export interface CampaignWords {
  subjects: Record<CampaignLocale, string | null>;
  bodies: Record<CampaignLocale, string | null>;
}

const NO_COUNTS = (): Record<AudienceBucket, number> =>
  Object.fromEntries(AUDIENCE_BUCKETS.map((bucket) => [bucket, 0])) as Record<
    AudienceBucket,
    number
  >;

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

/**
 * CRM: accounts, consent, segments, campaigns, interactions and feedback
 * (blueprint 5.12, ADR 0080).
 *
 * Every read runs under the acting user's request context, so the policies
 * decide what comes back; every write is one `app.*` command that asks all
 * five gates itself and records its own audit entry and event. Nothing here
 * checks a permission in front of them, because an application check would be
 * the weaker of the two.
 */
export function createCrmModule(deps: CrmDeps) {
  const inContext = <T>(
    userId: string,
    work: (tx: CrmTransaction) => Promise<T>,
  ): Promise<T> => withOrganizationContext(deps.db, { userId }, work);

  /**
   * Runs a command and turns what it refuses into this module's error.
   *
   * A command that returns `void` is run with `$executeRaw`: `$queryRaw` runs
   * it, cannot read its column, and fails after the work was done, which rolls
   * the transaction back.
   */
  async function command<T>(
    userId: string,
    work: (tx: CrmTransaction) => Promise<T>,
  ): Promise<T> {
    try {
      return await inContext(userId, work);
    } catch (error) {
      throw refusal(error);
    }
  }

  // ------------------------------------------------------------------ reads

  async function listAccounts(
    userId: string,
    organizationId: string,
  ): Promise<AccountRow[]> {
    return inContext(
      userId,
      (tx) =>
        tx.$queryRaw<AccountRow[]>`
        select account.id,
               account.organization_id         as "organizationId",
               account.account_type            as "accountType",
               account.name,
               account.tax_id                  as "taxId",
               account.contact_name            as "contactName",
               account.contact_email           as "contactEmail",
               account.contact_phone           as "contactPhone",
               account.billing_address         as "billingAddress",
               account.negotiated_discount_bps as "negotiatedDiscountBps",
               account.credit_limit_minor::text as "creditLimitMinor",
               btrim(account.currency)         as currency,
               account.status,
               account.notes,
               (select count(*)::int from public.crm_account_guests as link
                 where link.account_id = account.id) as "guestCount",
               (select count(*)::int from public.crm_account_booking_groups as link
                 where link.account_id = account.id) as "groupCount"
          from public.crm_accounts as account
         where account.organization_id = ${organizationId}::uuid
         order by lower(account.name), account.id
      `,
    );
  }

  async function accountGuests(
    userId: string,
    accountId: string,
  ): Promise<AccountGuestRow[]> {
    return inContext(
      userId,
      (tx) =>
        tx.$queryRaw<AccountGuestRow[]>`
        select link.guest_id    as "guestId",
               guest.full_name  as "fullName",
               link.role_label  as "roleLabel",
               coalesce(guest.anonymized_at is not null, false) as anonymized
          from public.crm_account_guests as link
          left join public.guests as guest on guest.id = link.guest_id
         where link.account_id = ${accountId}::uuid
         order by lower(coalesce(guest.full_name, '')), link.id
      `,
    );
  }

  async function accountProduction(
    userId: string,
    accountId: string,
  ): Promise<AccountProduction[]> {
    return inContext(userId, async (tx) => {
      const rows = await tx.$queryRaw<
        {
          currency: string | null;
          stays: number;
          roomNights: number;
          billedMinor: string | null;
        }[]
      >`
        select out_currency          as currency,
               out_stays             as stays,
               out_room_nights       as "roomNights",
               out_billed_minor::text as "billedMinor"
          from app.crm_account_production(${accountId}::uuid)
      `;
      return rows.map((row) => ({
        currency: row.currency ?? "",
        stays: row.stays,
        roomNights: row.roomNights,
        billedMinor: row.billedMinor,
      }));
    });
  }

  async function interactions(
    userId: string,
    subject: { accountId: string } | { guestId: string },
  ): Promise<InteractionRow[]> {
    const accountId = "accountId" in subject ? subject.accountId : null;
    const guestId = "guestId" in subject ? subject.guestId : null;
    const rows = await inContext(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<InteractionRow, "occurredAt"> & { occurredAt: Date })[]
        >`
        select id, account_id as "accountId", guest_id as "guestId", kind,
               summary, occurred_at as "occurredAt"
          from public.crm_interactions
         where (${accountId}::uuid is not null and account_id = ${accountId}::uuid)
            or (${guestId}::uuid is not null and guest_id = ${guestId}::uuid)
         order by occurred_at desc, id desc
         limit 50
      `,
    );
    return rows.map((row) => ({
      ...row,
      occurredAt: iso(row.occurredAt) ?? "",
    }));
  }

  /** What a Guest has said yes to now, and every row that got them there. */
  async function consentOf(
    userId: string,
    guestId: string,
  ): Promise<{ states: ConsentState[]; history: ConsentHistoryRow[] }> {
    const history = await inContext(
      userId,
      (tx) =>
        tx.$queryRaw<
          (Omit<ConsentHistoryRow, "recordedAt"> & { recordedAt: Date })[]
        >`
        select id, channel, granted, source, recorded_at as "recordedAt"
          from public.guest_marketing_consents
         where guest_id = ${guestId}::uuid
         order by recorded_at desc, id desc
         limit 50
      `,
    );
    const rows = history.map((row) => ({
      ...row,
      recordedAt: iso(row.recordedAt) ?? "",
    }));
    const states = (["email", "sms"] as const).map((channel): ConsentState => {
      const latest = rows.find((row) => row.channel === channel);
      return {
        channel,
        granted: latest?.granted ?? false,
        source: latest?.source ?? null,
        recordedAt: latest?.recordedAt ?? null,
      };
    });
    return { states, history: rows };
  }

  async function listSegments(
    userId: string,
    organizationId: string,
  ): Promise<SegmentRow[]> {
    return inContext(
      userId,
      (tx) =>
        tx.$queryRaw<SegmentRow[]>`
        select id, property_id as "propertyId", name, description,
               criteria_json as criteria, archived_at is not null as archived
          from public.crm_segments
         where organization_id = ${organizationId}::uuid
         order by archived_at is not null, lower(name), id
      `,
    );
  }

  async function previewAudience(
    userId: string,
    organizationId: string,
    propertyId: string | null,
    criteria: SegmentCriteria,
    channel: ConsentChannel,
  ): Promise<AudiencePreview> {
    const rows = await command(
      userId,
      (tx) =>
        tx.$queryRaw<
          {
            bucket: AudienceBucket;
            total: number;
            guestId: string | null;
            fullName: string | null;
          }[]
        >`
        select out_bucket as bucket, out_total as total,
               out_guest_id as "guestId", out_full_name as "fullName"
          from app.preview_crm_audience(
                 ${organizationId}::uuid, ${propertyId}::uuid,
                 ${JSON.stringify(criteria)}::jsonb, ${channel}, 8)
      `,
    );
    const totals = NO_COUNTS();
    const sample: AudiencePreview["sample"] = [];
    for (const row of rows) {
      totals[row.bucket] = row.total;
      if (row.guestId !== null && row.fullName !== null) {
        sample.push({
          bucket: row.bucket,
          guestId: row.guestId,
          fullName: row.fullName,
        });
      }
    }
    return { totals, sample };
  }

  async function listCampaigns(
    userId: string,
    organizationId: string,
  ): Promise<CampaignRow[]> {
    const rows = await inContext(
      userId,
      (tx) =>
        tx.$queryRaw<
          {
            id: string;
            propertyId: string | null;
            segmentId: string | null;
            segmentName: string | null;
            name: string;
            channel: ConsentChannel;
            status: CampaignRow["status"];
            subjectTr: string | null;
            subjectEn: string | null;
            subjectAr: string | null;
            bodyTr: string | null;
            bodyEn: string | null;
            bodyAr: string | null;
            sentAt: Date | null;
            dispatched: number;
            failed: number;
            skippedNoConsent: number;
            skippedAnonymized: number;
          }[]
        >`
        select campaign.id, campaign.property_id as "propertyId",
               campaign.segment_id as "segmentId", segment.name as "segmentName",
               campaign.name, campaign.channel, campaign.status,
               campaign.subject_tr as "subjectTr", campaign.subject_en as "subjectEn",
               campaign.subject_ar as "subjectAr", campaign.body_tr as "bodyTr",
               campaign.body_en as "bodyEn", campaign.body_ar as "bodyAr",
               campaign.sent_at as "sentAt",
               count(recipient.id) filter (where recipient.status = 'dispatched')::int as dispatched,
               count(recipient.id) filter (where recipient.status = 'failed')::int as failed,
               count(recipient.id) filter (where recipient.status = 'skipped_no_consent')::int as "skippedNoConsent",
               count(recipient.id) filter (where recipient.status = 'skipped_anonymized')::int as "skippedAnonymized"
          from public.crm_campaigns as campaign
          left join public.crm_segments as segment on segment.id = campaign.segment_id
          left join public.crm_campaign_recipients as recipient
            on recipient.campaign_id = campaign.id
         where campaign.organization_id = ${organizationId}::uuid
         group by campaign.id, segment.name
         order by campaign.created_at desc, campaign.id
      `,
    );
    return rows.map((row) => ({
      id: row.id,
      propertyId: row.propertyId,
      segmentId: row.segmentId,
      segmentName: row.segmentName,
      name: row.name,
      channel: row.channel,
      status: row.status,
      subjects: { tr: row.subjectTr, en: row.subjectEn, ar: row.subjectAr },
      bodies: { tr: row.bodyTr, en: row.bodyEn, ar: row.bodyAr },
      sentAt: iso(row.sentAt),
      counts: {
        dispatched: row.dispatched,
        failed: row.failed,
        skipped_no_consent: row.skippedNoConsent,
        skipped_anonymized: row.skippedAnonymized,
      },
    }));
  }

  async function campaignDelivery(
    userId: string,
    campaignId: string,
  ): Promise<CampaignDelivery> {
    const rows = await command(
      userId,
      (tx) =>
        tx.$queryRaw<{ source: string; status: string; count: number }[]>`
        select out_source as source, out_status as status, out_count as count
          from app.crm_campaign_delivery(${campaignId}::uuid)
      `,
    );
    return {
      ledger: rows
        .filter((row) => row.source === "ledger")
        .map((row) => ({
          status: row.status as RecipientStatus,
          count: row.count,
        })),
      delivery: rows
        .filter((row) => row.source === "delivery")
        .map((row) => ({ status: row.status, count: row.count })),
    };
  }

  async function listFeedback(
    userId: string,
    organizationId: string,
    propertyId: string | null,
  ): Promise<{ rows: FeedbackRow[]; summary: FeedbackSummary }> {
    return inContext(userId, async (tx) => {
      const rows = await tx.$queryRaw<
        (Omit<FeedbackRow, "respondedAt" | "createdAt"> & {
          respondedAt: Date | null;
          createdAt: Date;
        })[]
      >`
        select feedback.id, feedback.property_id as "propertyId",
               feedback.stay_id as "stayId", feedback.guest_id as "guestId",
               guest.full_name as "guestName", feedback.rating::int as rating,
               feedback.category, feedback.comment, feedback.response,
               feedback.responded_at as "respondedAt",
               feedback.created_at as "createdAt"
          from public.crm_feedback as feedback
          left join public.guests as guest on guest.id = feedback.guest_id
         where feedback.organization_id = ${organizationId}::uuid
           and (${propertyId}::uuid is null or feedback.property_id = ${propertyId}::uuid)
         order by feedback.created_at desc, feedback.id
         limit 100
      `;
      const [summary] = await tx.$queryRaw<
        { count: number; averageTenths: number | null; answered: number }[]
      >`
        select count(*)::int as count,
               round(avg(rating) * 10)::int as "averageTenths",
               count(*) filter (where response is not null)::int as answered
          from public.crm_feedback
         where organization_id = ${organizationId}::uuid
           and (${propertyId}::uuid is null or property_id = ${propertyId}::uuid)
      `;
      return {
        rows: rows.map((row) => ({
          ...row,
          respondedAt: iso(row.respondedAt),
          createdAt: iso(row.createdAt) ?? "",
        })),
        summary: summary ?? { count: 0, averageTenths: null, answered: 0 },
      };
    });
  }

  // --------------------------------------------------------------- commands

  async function createAccount(
    userId: string,
    organizationId: string,
    input: AccountInput,
  ): Promise<string> {
    const [row] = await command(
      userId,
      (tx) =>
        tx.$queryRaw<{ id: string }[]>`
        select app.create_crm_account(
          ${organizationId}::uuid, ${input.accountType}, ${input.name},
          ${input.taxId}, ${input.contactName}, ${input.contactEmail},
          ${input.contactPhone}, ${input.billingAddress},
          ${input.negotiatedDiscountBps}::int, ${input.creditLimitMinor}::bigint,
          ${input.currency}, ${input.notes}) as id
      `,
    );
    return row?.id ?? "";
  }

  async function updateAccount(
    userId: string,
    accountId: string,
    status: string,
    input: AccountInput,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$queryRaw`
        select app.update_crm_account(
          ${accountId}::uuid, ${input.accountType}, ${input.name},
          ${input.taxId}, ${input.contactName}, ${input.contactEmail},
          ${input.contactPhone}, ${input.billingAddress},
          ${input.negotiatedDiscountBps}::int, ${input.creditLimitMinor}::bigint,
          ${input.currency}, ${status}, ${input.notes})
      `,
    );
  }

  async function linkGuest(
    userId: string,
    accountId: string,
    guestId: string,
    roleLabel: string | null,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$queryRaw`select app.link_crm_account_guest(
        ${accountId}::uuid, ${guestId}::uuid, ${roleLabel})`,
    );
  }

  async function unlinkGuest(
    userId: string,
    accountId: string,
    guestId: string,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$queryRaw`select app.unlink_crm_account_guest(
        ${accountId}::uuid, ${guestId}::uuid)`,
    );
  }

  async function recordConsent(
    userId: string,
    guestId: string,
    channel: ConsentChannel,
    granted: boolean,
    source: string,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$queryRaw`select app.record_guest_marketing_consent(
        ${guestId}::uuid, ${channel}, ${granted}, ${source})`,
    );
  }

  async function recordInteraction(
    userId: string,
    subject: { accountId: string } | { guestId: string },
    kind: string,
    summary: string,
  ): Promise<void> {
    const accountId = "accountId" in subject ? subject.accountId : null;
    const guestId = "guestId" in subject ? subject.guestId : null;
    await command(
      userId,
      (tx) =>
        tx.$queryRaw`select app.record_crm_interaction(
        ${accountId}::uuid, ${guestId}::uuid, ${kind}, ${summary}, null)`,
    );
  }

  async function createSegment(
    userId: string,
    organizationId: string,
    propertyId: string | null,
    name: string,
    description: string | null,
    criteria: SegmentCriteria,
  ): Promise<string> {
    const [row] = await command(
      userId,
      (tx) =>
        tx.$queryRaw<{ id: string }[]>`
        select app.create_crm_segment(
          ${organizationId}::uuid, ${propertyId}::uuid, ${name}, ${description},
          ${JSON.stringify(criteria)}::jsonb) as id
      `,
    );
    return row?.id ?? "";
  }

  async function updateSegment(
    userId: string,
    segmentId: string,
    name: string,
    description: string | null,
    criteria: SegmentCriteria,
    archived: boolean,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$executeRaw`select app.update_crm_segment(
        ${segmentId}::uuid, ${name}, ${description},
        ${JSON.stringify(criteria)}::jsonb, ${archived})`,
    );
  }

  async function createCampaign(
    userId: string,
    organizationId: string,
    propertyId: string | null,
    segmentId: string | null,
    name: string,
    channel: ConsentChannel,
    words: CampaignWords,
  ): Promise<string> {
    const [row] = await command(
      userId,
      (tx) =>
        tx.$queryRaw<{ id: string }[]>`
        select app.create_crm_campaign(
          ${organizationId}::uuid, ${propertyId}::uuid, ${segmentId}::uuid,
          ${name}, ${channel},
          ${words.subjects.tr}, ${words.subjects.en}, ${words.subjects.ar},
          ${words.bodies.tr}, ${words.bodies.en}, ${words.bodies.ar}) as id
      `,
    );
    return row?.id ?? "";
  }

  async function updateCampaign(
    userId: string,
    campaignId: string,
    segmentId: string | null,
    name: string,
    channel: ConsentChannel,
    words: CampaignWords,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$executeRaw`select app.update_crm_campaign(
        ${campaignId}::uuid, ${segmentId}::uuid, ${name}, ${channel},
        ${words.subjects.tr}, ${words.subjects.en}, ${words.subjects.ar},
        ${words.bodies.tr}, ${words.bodies.en}, ${words.bodies.ar})`,
    );
  }

  async function cancelCampaign(
    userId: string,
    campaignId: string,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$executeRaw`select app.cancel_crm_campaign(${campaignId}::uuid)`,
    );
  }

  async function sendCampaign(
    userId: string,
    campaignId: string,
  ): Promise<SendResult> {
    const [row] = await command(
      userId,
      (tx) =>
        tx.$queryRaw<SendResult[]>`
        select out_dispatched as dispatched,
               out_skipped_no_consent as "skippedNoConsent",
               out_skipped_anonymized as "skippedAnonymized",
               out_failed as failed
          from app.send_crm_campaign(${campaignId}::uuid)
      `,
    );
    return (
      row ?? {
        dispatched: 0,
        skippedNoConsent: 0,
        skippedAnonymized: 0,
        failed: 0,
      }
    );
  }

  async function recordFeedback(
    userId: string,
    propertyId: string,
    stayId: string | null,
    guestId: string | null,
    rating: number,
    category: string,
    comment: string | null,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$queryRaw`select app.record_crm_feedback(
        ${propertyId}::uuid, ${stayId}::uuid, ${guestId}::uuid,
        ${rating}::int, ${category}, ${comment})`,
    );
  }

  async function respondToFeedback(
    userId: string,
    feedbackId: string,
    response: string,
  ): Promise<void> {
    await command(
      userId,
      (tx) =>
        tx.$executeRaw`select app.respond_to_crm_feedback(
        ${feedbackId}::uuid, ${response})`,
    );
  }

  return {
    listAccounts,
    accountGuests,
    accountProduction,
    interactions,
    consentOf,
    listSegments,
    previewAudience,
    listCampaigns,
    campaignDelivery,
    listFeedback,
    createAccount,
    updateAccount,
    linkGuest,
    unlinkGuest,
    recordConsent,
    recordInteraction,
    createSegment,
    updateSegment,
    createCampaign,
    updateCampaign,
    cancelCampaign,
    sendCampaign,
    recordFeedback,
    respondToFeedback,
  };
}

export type CrmModule = ReturnType<typeof createCrmModule>;

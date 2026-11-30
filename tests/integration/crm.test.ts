/**
 * CRM through its module against a real database (ADR 0080, docs/features/crm).
 *
 * Every call is `createCrmModule({ db })` as `ranza_app` under the policies, so
 * who may do what, and what a send does with a Guest who has not agreed, are
 * the database's answers. The pgTAP suite proves the same rules inside SQL;
 * this one proves the module reaches them and turns a refusal into its own
 * error without a check in front that could be the weaker of the two.
 *
 * Fixtures are new every run (names carry a run id): the consent log is
 * append-only, so nothing here can be tidied away.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  CrmRefusedError,
  createCrmModule,
  type AccountInput,
  type CampaignWords,
} from "../../packages/ranza/crm/src";

const ORG = "ae200002-0000-4000-8000-000000000001";
const OTHER_ORG = "ae200002-0000-4000-8000-000000000002";
const OWNER = "ae200001-0000-4000-8000-000000000001";
const VIEWER = "ae200001-0000-4000-8000-000000000002";
const NO_SEND = "ae200001-0000-4000-8000-000000000003";
const OUTSIDER = "ae200001-0000-4000-8000-000000000004";
const HOUSEKEEPER = "ae200001-0000-4000-8000-000000000005";
const ROLE_SCOPE = ORG;

const run = randomUUID().slice(0, 8);
const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const crm = createCrmModule({ db: prisma });

const exec = (sql: string, ...values: unknown[]) =>
  owner.$executeRawUnsafe(sql, ...values);

const guests: Record<string, string> = {};

const account = (
  name: string,
  over: Partial<AccountInput> = {},
): AccountInput => ({
  accountType: "corporate",
  name: `${name} ${run}`,
  taxId: null,
  contactName: null,
  contactEmail: null,
  contactPhone: null,
  billingAddress: null,
  negotiatedDiscountBps: 0,
  creditLimitMinor: null,
  currency: null,
  notes: null,
  ...over,
});

const words: CampaignWords = {
  subjects: { tr: "Merhaba", en: "Hello", ar: null },
  bodies: { tr: "Metin", en: "Body", ar: null },
};

async function addGuest(
  key: string,
  fields: { email?: string | null; phone?: string | null; flag?: boolean },
): Promise<void> {
  const id = randomUUID();
  guests[key] = id;
  await exec(
    `insert into public.guests (id, organization_id, full_name, email, phone, marketing_consent)
     values ($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    id,
    ORG,
    `${key} ${run}`,
    fields.email ?? null,
    fields.phone ?? null,
    fields.flag ?? false,
  );
}

async function refusalOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof CrmRefusedError) return error.reason;
    throw error;
  }
  return "allowed";
}

beforeAll(async () => {
  await exec(
    `insert into public.users (id, email) values
       ($1, 'crm-owner@example.test'), ($2, 'crm-viewer@example.test'),
       ($3, 'crm-nosend@example.test'), ($4, 'crm-outsider@example.test'),
       ($5, 'crm-housekeeper@example.test') on conflict (id) do nothing`,
    OWNER,
    VIEWER,
    NO_SEND,
    OUTSIDER,
    HOUSEKEEPER,
  );
  await exec(
    `insert into public.organizations (id, name, status, default_locale) values
       ($1, 'CRM Integration', 'active', 'en'), ($2, 'CRM Elsewhere', 'active', 'tr')
     on conflict (id) do nothing`,
    ORG,
    OTHER_ORG,
  );
  for (const org of [ORG, OTHER_ORG]) {
    await exec(
      `insert into public.subscriptions (organization_id, status) values ($1, 'active')
       on conflict (organization_id) do nothing`,
      org,
    );
    await exec(
      `insert into public.entitlements (organization_id, module_key, status)
       values ($1::uuid, 'crm', 'active') on conflict (organization_id, module_key) do nothing`,
      org,
    );
  }
  await exec(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
       ($1::uuid, 'crm_viewer', $1::uuid, 'CRM reader', array['crm.view']),
       ($1::uuid, 'crm_no_send', $1::uuid, 'CRM without sending', array['crm.view', 'crm.manage'])
     on conflict do nothing`,
    ROLE_SCOPE,
  );
  await exec(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1, $3, 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($1, $4, 'crm_viewer', $1, 'organization_wide'),
       ($1, $5, 'crm_no_send', $1, 'organization_wide'),
       ($1, $7, 'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($2, $6, 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    OTHER_ORG,
    OWNER,
    VIEWER,
    NO_SEND,
    OUTSIDER,
    HOUSEKEEPER,
  );
  const property = randomUUID();
  await exec(
    `insert into public.properties (id, organization_id, name, currency) values ($1::uuid, $2::uuid, 'CRM P', 'TRY')`,
    property,
    ORG,
  );
  await exec(
    `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $2::uuid, 'crm', true)`,
    property,
    ORG,
  );

  await addGuest("agreed", { email: `agreed-${run}@example.test`, flag: true });
  await addGuest("flag_only", {
    email: `flag-${run}@example.test`,
    flag: true,
  });
  await addGuest("withdrew", {
    email: `withdrew-${run}@example.test`,
    flag: true,
  });
  await addGuest("erased", { email: `erased-${run}@example.test`, flag: true });
  await addGuest("no_address", { flag: true });
  const asOwner = (sql: string, ...v: unknown[]) => exec(sql, ...v);
  for (const [key, granted, ago] of [
    ["agreed", true, 30],
    ["withdrew", true, 30],
    ["withdrew", false, 10],
    ["erased", true, 30],
    ["no_address", true, 30],
  ] as const) {
    await asOwner(
      `insert into public.guest_marketing_consents
         (organization_id, guest_id, channel, granted, source, recorded_at)
       values ($1::uuid, $2::uuid, 'email', $3, 'front_desk_form', now() - ($4 || ' days')::interval)`,
      ORG,
      guests[key],
      granted,
      String(ago),
    );
  }
  await exec(
    `update public.guests set anonymized_at = now(), email = null, phone = null, gender = null,
            marketing_consent = false, full_name = 'Anonymized Guest #' || left(id::text, 8)
      where id = $1::uuid`,
    guests.erased,
  );
}, 120_000);

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("accounts", () => {
  it("an_owner_creates_one_and_the_name_is_taken_the_second_time", async () => {
    const id = await crm.createAccount(OWNER, ORG, account("Acme"));
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(
      await refusalOf(crm.createAccount(OWNER, ORG, account("Acme"))),
    ).toBe("name_taken");
    const listed = await crm.listAccounts(OWNER, ORG);
    expect(listed.some((row) => row.id === id && row.guestCount === 0)).toBe(
      true,
    );
  });

  it("a_reader_reads_and_may_not_write", async () => {
    expect((await crm.listAccounts(VIEWER, ORG)).length).toBeGreaterThan(0);
    expect(
      await refusalOf(crm.createAccount(VIEWER, ORG, account("ByViewer"))),
    ).toBe("not_permitted");
  });

  it("another_organizations_owner_neither_reads_nor_writes_here", async () => {
    expect(await crm.listAccounts(OUTSIDER, ORG)).toEqual([]);
    expect(
      await refusalOf(crm.createAccount(OUTSIDER, ORG, account("Foreign"))),
    ).toBe("not_permitted");
  });

  it("a_role_without_crm_gets_nothing_not_an_empty_list_it_may_mistake_for_none", async () => {
    expect(await crm.listAccounts(HOUSEKEEPER, ORG)).toEqual([]);
    expect(
      await refusalOf(
        crm.createAccount(HOUSEKEEPER, ORG, account("ByHousekeeper")),
      ),
    ).toBe("not_permitted");
  });

  it("a_guest_is_linked_once_and_an_erased_guest_cannot_be_linked", async () => {
    const id = await crm.createAccount(OWNER, ORG, account("Linked"));
    await crm.linkGuest(OWNER, id, guests.agreed!, "Travel manager");
    expect((await crm.accountGuests(OWNER, id)).map((g) => g.guestId)).toEqual([
      guests.agreed,
    ]);
    expect(
      await refusalOf(crm.linkGuest(OWNER, id, guests.erased!, null)),
    ).toBe("guest_erased");
    await crm.unlinkGuest(OWNER, id, guests.agreed!);
    expect(await crm.accountGuests(OWNER, id)).toEqual([]);
  });
});

describe("consent decides, and the log is history", () => {
  it("the_latest_row_wins_and_a_withdrawal_is_kept_beside_the_grant", async () => {
    const { states, history } = await crm.consentOf(OWNER, guests.withdrew!);
    expect(states.find((s) => s.channel === "email")?.granted).toBe(false);
    expect(history.map((row) => row.granted)).toEqual([false, true]);
  });

  it("a_reader_may_not_record_consent", async () => {
    expect(
      await refusalOf(
        crm.recordConsent(
          VIEWER,
          guests.agreed!,
          "email",
          false,
          "guest_request",
        ),
      ),
    ).toBe("not_permitted");
  });

  it("consent_for_an_erased_guest_is_refused", async () => {
    expect(
      await refusalOf(
        crm.recordConsent(
          OWNER,
          guests.erased!,
          "email",
          true,
          "front_desk_form",
        ),
      ),
    ).toBe("guest_erased");
  });
});

describe("a send obeys the rule that a guest who has not agreed is not written to", () => {
  it("reaches_only_the_guest_who_agreed_and_says_why_for_each_of_the_rest", async () => {
    const segment = await crm.createSegment(
      OWNER,
      ORG,
      null,
      `Everyone ${run}`,
      null,
      {},
    );
    const campaign = await crm.createCampaign(
      OWNER,
      ORG,
      null,
      segment,
      `Spring ${run}`,
      "email",
      words,
    );
    const result = await crm.sendCampaign(OWNER, campaign);
    // agreed: sent. flag_only: profile says yes, the log says nothing. withdrew:
    // the latest row says no. erased: skipped as erased, though the log says yes.
    // no_address: agreed and has nowhere to be written to.
    expect(result.dispatched).toBeGreaterThanOrEqual(1);
    const delivery = await crm.campaignDelivery(OWNER, campaign);
    const count = (status: string) =>
      delivery.ledger.find((row) => row.status === status)?.count ?? 0;
    expect(count("dispatched")).toBe(result.dispatched);
    expect(count("skipped_anonymized")).toBe(result.skippedAnonymized);
    expect(count("skipped_no_consent")).toBe(result.skippedNoConsent);
    expect(result.skippedAnonymized).toBeGreaterThanOrEqual(1);
    expect(result.skippedNoConsent).toBeGreaterThanOrEqual(2);
    expect(result.failed).toBeGreaterThanOrEqual(1);
  }, 60_000);

  it("a_sent_campaign_is_not_sent_twice_or_cancelled", async () => {
    const campaign = await crm.createCampaign(
      OWNER,
      ORG,
      null,
      null,
      `Once ${run}`,
      "email",
      words,
    );
    await crm.sendCampaign(OWNER, campaign);
    expect(await refusalOf(crm.sendCampaign(OWNER, campaign))).toBe(
      "campaign_not_draft",
    );
    expect(await refusalOf(crm.cancelCampaign(OWNER, campaign))).toBe(
      "campaign_not_draft",
    );
  }, 60_000);

  it("a_role_that_manages_but_may_not_send_is_refused_the_send", async () => {
    const campaign = await crm.createCampaign(
      NO_SEND,
      ORG,
      null,
      null,
      `NoSend ${run}`,
      "email",
      words,
    );
    expect(await refusalOf(crm.sendCampaign(NO_SEND, campaign))).toBe(
      "not_permitted",
    );
  });

  it("a_campaign_with_no_words_in_the_language_it_would_send_in_is_refused", async () => {
    const campaign = await crm.createCampaign(
      OWNER,
      ORG,
      null,
      null,
      `Silent ${run}`,
      "email",
      {
        subjects: { tr: null, en: null, ar: "مرحبا" },
        bodies: { tr: null, en: null, ar: "نص" },
      },
    );
    expect(await refusalOf(crm.sendCampaign(OWNER, campaign))).toBe(
      "no_words_in_language",
    );
  });

  it("editing_a_draft_and_a_segment_persists_it", async () => {
    const segment = await crm.createSegment(
      OWNER,
      ORG,
      null,
      `Edit ${run}`,
      null,
      {},
    );
    await crm.updateSegment(
      OWNER,
      segment,
      `Edited ${run}`,
      "why",
      { minStays: 2 },
      false,
    );
    expect(
      (await crm.listSegments(OWNER, ORG)).find((s) => s.id === segment)?.name,
    ).toBe(`Edited ${run}`);
    const campaign = await crm.createCampaign(
      OWNER,
      ORG,
      null,
      null,
      `Draft ${run}`,
      "email",
      words,
    );
    await crm.updateCampaign(
      OWNER,
      campaign,
      null,
      `Redrafted ${run}`,
      "email",
      words,
    );
    expect(
      (await crm.listCampaigns(OWNER, ORG)).find((c) => c.id === campaign)
        ?.name,
    ).toBe(`Redrafted ${run}`);
  });

  it("a_cancelled_draft_cannot_then_be_sent", async () => {
    const campaign = await crm.createCampaign(
      OWNER,
      ORG,
      null,
      null,
      `Cancelled ${run}`,
      "email",
      words,
    );
    await crm.cancelCampaign(OWNER, campaign);
    expect(
      (await crm.listCampaigns(OWNER, ORG)).find((c) => c.id === campaign)
        ?.status,
    ).toBe("cancelled");
    expect(await refusalOf(crm.sendCampaign(OWNER, campaign))).toBe(
      "campaign_not_draft",
    );
  });
});

describe("feedback", () => {
  it("is_answered_once", async () => {
    const [propertyRow] = await owner.$queryRawUnsafe<{ id: string }[]>(
      `select id from public.properties where organization_id = $1::uuid limit 1`,
      ORG,
    );
    await crm.recordFeedback(
      OWNER,
      propertyRow!.id,
      null,
      guests.agreed!,
      4,
      "overall",
      "Good",
    );
    const { rows, summary } = await crm.listFeedback(OWNER, ORG, null);
    const row = rows.find((f) => f.guestId === guests.agreed);
    expect(row?.rating).toBe(4);
    expect(summary.count).toBeGreaterThanOrEqual(1);
    await crm.respondToFeedback(OWNER, row!.id, "Thank you");
    expect(
      await refusalOf(crm.respondToFeedback(OWNER, row!.id, "Again")),
    ).toBe("already_answered");
    expect(
      (await crm.listFeedback(OWNER, ORG, null)).summary.answered,
    ).toBeGreaterThanOrEqual(1);
  });
});

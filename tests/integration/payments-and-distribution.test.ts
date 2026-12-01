/**
 * Online payments and Distribution through their modules against a real
 * database (ADR 0084, docs/features/payments-distribution).
 *
 * Every call is a module as `ranza_app` under the policies, and every webhook is
 * the real handler on `ranza_worker`, so who may do what, and what a delivery
 * does to a Folio, are the database's answers. The pgTAP suite proves the same
 * rules inside SQL; this one proves the modules reach them, that a signature is
 * really checked before anything is believed, and that two deliveries racing on
 * two connections still leave exactly one payment on the Folio.
 *
 * Fixtures are new every run (the audit trail and the webhook log are
 * append-only), and every date is relative to the Property's own today.
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  calculateStayQuote,
  createDistributionModule,
  createIcalFeedAdapter,
  DistributionRefusedError,
  type StayQuote,
} from "../../packages/ranza/distribution/src";
import {
  createPaymentsModule,
  createPaymentWebhookHandler,
  createResilientFetch,
  createSandboxFetch,
  createSecretCipher,
  createStripeGateway,
  PaymentRefusedError,
  signStripePayload,
} from "../../packages/ranza/payments/src";

const ORG = "ae5c0002-0000-4000-8000-000000000001";
const OTHER_ORG = "ae5c0002-0000-4000-8000-000000000002";
const OWNER = "ae5c0001-0000-4000-8000-000000000001";
const VIEWER = "ae5c0001-0000-4000-8000-000000000002";
const OUTSIDER = "ae5c0001-0000-4000-8000-000000000003";
const NIL = "00000000-0000-0000-0000-000000000000";

const run = randomUUID().slice(0, 8);
const app = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const workerA = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const workerB = createPrismaClient(process.env.WORKER_DATABASE_URL!);

const SECRET_KEY = `sk_test_${randomBytes(8).toString("hex")}`;
const WEBHOOK_SECRET = `whsec_${randomBytes(12).toString("hex")}`;
const cipher = createSecretCipher(new Map([[1, randomBytes(32)]]), 1);
const gateways = [
  createStripeGateway({
    fetch: createResilientFetch({ fetch: createSandboxFetch() }),
  }),
];

const payments = createPaymentsModule({ db: app, cipher, gateways });
const handlerA = createPaymentWebhookHandler({ db: workerA, cipher, gateways });
const handlerB = createPaymentWebhookHandler({ db: workerB, cipher, gateways });

let icsBody = "BEGIN:VCALENDAR\nEND:VCALENDAR";
const distribution = createDistributionModule({
  db: app,
  adapters: [
    createIcalFeedAdapter({
      fetch: () =>
        Promise.resolve({ status: 200, text: () => Promise.resolve(icsBody) }),
    }),
  ],
});

const exec = (sql: string, ...values: unknown[]) =>
  owner.$executeRawUnsafe(sql, ...values);
const rows = <T>(sql: string, ...values: unknown[]) =>
  owner.$queryRawUnsafe<T[]>(sql, ...values);

let propertyId = "";
let folioId = "";
let gatewayId = "";
let today = "";

const plusDays = (days: number): string => {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

async function refusalOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof PaymentRefusedError) return error.reason;
    if (error instanceof DistributionRefusedError) return error.reason;
    throw error;
  }
  return "allowed";
}

async function paymentLines(folio = folioId): Promise<number> {
  const [row] = await rows<{ count: number }>(
    `select count(*)::int as count from public.folio_lines
      where folio_id = $1::uuid and line_type = 'payment'`,
    folio,
  );
  return row!.count;
}

async function openFolio(
  stayStatus: "in_house" | "departed" = "in_house",
): Promise<string> {
  const unit = randomUUID();
  const stay = randomUUID();
  const folio = randomUUID();
  await exec(
    `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2, 'available')`,
    unit,
    propertyId,
    ORG,
    `F-${run}-${folio.slice(0, 4)}`,
  );
  await exec(
    `insert into public.stays (id, property_id, organization_id, accommodation_unit_id, stay_type, status, starts_on, ends_on)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'guest', $7, $5::date, $6::date)`,
    stay,
    propertyId,
    ORG,
    unit,
    plusDays(-5),
    plusDays(stayStatus === "departed" ? -3 : 2),
    stayStatus,
  );
  await exec(
    `insert into public.folios (id, property_id, organization_id, stay_id, currency, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'TRY', 'open')`,
    folio,
    propertyId,
    ORG,
    stay,
  );
  return folio;
}

async function newIntent(
  folio = folioId,
  amountMinor = "50000",
): Promise<string> {
  const result = await payments.collect(OWNER, {
    folioId: folio,
    gatewayConfigId: gatewayId,
    amountMinor,
    idempotencyKey: randomUUID(),
    successUrl: "https://workspace.example.test/ok",
    cancelUrl: "https://workspace.example.test/no",
    description: "Integration deposit",
    locale: "en",
  });
  return result.intentId;
}

/** A Stripe delivery for an intent, signed the way Stripe signs it. */
function delivery(
  intentId: string,
  over: {
    eventId?: string;
    amountMinor?: number;
    secret?: string;
    type?: string;
  } = {},
) {
  const rawBody = JSON.stringify({
    id: over.eventId ?? `evt_${randomUUID()}`,
    type: over.type ?? "checkout.session.completed",
    data: {
      object: {
        id: `cs_test_${intentId.slice(0, 8)}`,
        client_reference_id: intentId,
        payment_status: "paid",
        amount_total: over.amountMinor ?? 50000,
        currency: "try",
        metadata: { ranza_intent_id: intentId },
      },
    },
  });
  const signature = signStripePayload(
    rawBody,
    over.secret ?? WEBHOOK_SECRET,
    Math.floor(Date.now() / 1000),
  );
  return { rawBody, headers: new Headers({ "stripe-signature": signature }) };
}

beforeAll(async () => {
  await exec(
    `insert into public.users (id, email) values
       ($1, 'pd-owner@example.test'), ($2, 'pd-viewer@example.test'), ($3, 'pd-outsider@example.test')
     on conflict (id) do nothing`,
    OWNER,
    VIEWER,
    OUTSIDER,
  );
  await exec(
    `insert into public.organizations (id, name, status, default_locale) values
       ($1, 'PD Integration', 'active', 'en'), ($2, 'PD Elsewhere', 'active', 'tr')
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
    for (const module of ["payments", "distribution", "front_office"]) {
      await exec(
        `insert into public.entitlements (organization_id, module_key) values ($1::uuid, $2)
         on conflict (organization_id, module_key) do nothing`,
        org,
        module,
      );
    }
  }
  await exec(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
       ($1::uuid, 'pd_viewer', $1::uuid, 'Payments reader', array['payments.view', 'distribution.view'])
     on conflict do nothing`,
    ORG,
  );
  await exec(
    `insert into public.organization_memberships (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1, $3, 'owner', $6::uuid, 'organization_wide'),
       ($1, $4, 'pd_viewer', $1, 'organization_wide'),
       ($2, $5, 'owner', $6::uuid, 'organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    OTHER_ORG,
    OWNER,
    VIEWER,
    OUTSIDER,
    NIL,
  );

  propertyId = randomUUID();
  await exec(
    `insert into public.properties (id, organization_id, name, currency) values ($1::uuid, $2::uuid, $3, 'TRY')`,
    propertyId,
    ORG,
    `PD P ${run}`,
  );
  for (const capability of ["payments", "distribution", "front_desk"]) {
    await exec(
      `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
       values ($1::uuid, $2::uuid, $3, true)`,
      propertyId,
      ORG,
      capability,
    );
  }
  await exec(
    `insert into public.property_rates (organization_id, property_id, unit_type, amount_minor)
     values ($1::uuid, $2::uuid, 'room', 100000)`,
    ORG,
    propertyId,
  );
  for (const [name, status] of [
    ["101", "available"],
    ["102", "available"],
    ["103", "out_of_service"],
  ] as const) {
    await exec(
      `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity, status)
       values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2, $5)`,
      randomUUID(),
      propertyId,
      ORG,
      `${name}-${run}`,
      status,
    );
  }
  const [day] = await rows<{ today: string }>(
    `select to_char(app.property_today($1::uuid), 'YYYY-MM-DD') as today`,
    propertyId,
  );
  today = day!.today;
  folioId = await openFolio();

  gatewayId = await payments.configureGateway(OWNER, propertyId, {
    provider: "stripe",
    mode: "sandbox",
    displayLabel: `Stripe ${run}`,
    publicKey: "pk_test_integration",
    merchantId: null,
    secretKey: SECRET_KEY,
    webhookSecret: WEBHOOK_SECRET,
    enabled: true,
  });
}, 120_000);

afterAll(async () => {
  await Promise.all([
    app.$disconnect(),
    owner.$disconnect(),
    workerA.$disconnect(),
    workerB.$disconnect(),
  ]);
});

describe("a gateway's keys", () => {
  it("are_stored_encrypted_and_never_come_back", async () => {
    const listed = await payments.listGateways(OWNER, propertyId);
    const mine = listed.find((row) => row.id === gatewayId)!;
    expect(mine.secretsStored).toBe(true);
    expect(JSON.stringify(listed)).not.toContain(SECRET_KEY);
    expect(JSON.stringify(listed)).not.toContain(WEBHOOK_SECRET);

    const stored = await rows<{
      secret_key_encrypted: string;
      webhook_secret_encrypted: string;
    }>(
      `select secret_key_encrypted, webhook_secret_encrypted
         from public.payment_gateway_secrets where config_id = $1::uuid`,
      gatewayId,
    );
    expect(stored).toHaveLength(1);
    expect(stored[0]!.secret_key_encrypted).toMatch(/^v1\./);
    expect(stored[0]!.secret_key_encrypted).not.toContain(SECRET_KEY);
    expect(cipher.decrypt(stored[0]!.secret_key_encrypted)).toBe(SECRET_KEY);
  });

  it("a_reader_may_look_at_the_gateway_and_not_set_one_up", async () => {
    expect(
      (await payments.listGateways(VIEWER, propertyId)).length,
    ).toBeGreaterThan(0);
    expect(
      await refusalOf(
        payments.configureGateway(VIEWER, propertyId, {
          provider: "stripe",
          mode: "sandbox",
          displayLabel: "no",
          publicKey: null,
          merchantId: null,
          secretKey: "x",
          webhookSecret: "y",
          enabled: true,
        }),
      ),
    ).toBe("not_permitted");
  });

  it("another_organizations_owner_neither_reads_nor_collects_here", async () => {
    expect(await payments.listGateways(OUTSIDER, propertyId)).toEqual([]);
    expect(
      await refusalOf(
        payments.collect(OUTSIDER, {
          folioId,
          gatewayConfigId: gatewayId,
          amountMinor: "100",
          idempotencyKey: randomUUID(),
          successUrl: "https://x.test/a",
          cancelUrl: "https://x.test/b",
          description: "x",
          locale: "en",
        }),
      ),
    ).toBe("not_permitted");
  });
});

describe("collecting online", () => {
  it("makes_a_link_and_posts_nothing_to_the_folio", async () => {
    const before = await paymentLines();
    const key = randomUUID();
    const input = {
      folioId,
      gatewayConfigId: gatewayId,
      amountMinor: "75000",
      idempotencyKey: key,
      successUrl: "https://workspace.example.test/ok",
      cancelUrl: "https://workspace.example.test/no",
      description: "Deposit",
      locale: "en" as const,
    };
    const first = await payments.collect(OWNER, input);
    expect(first.created).toBe(true);
    expect(first.checkoutUrl).toMatch(/^https:\/\//);
    expect(await paymentLines()).toBe(before);

    const again = await payments.collect(OWNER, input);
    expect(again.created).toBe(false);
    expect(again.intentId).toBe(first.intentId);
  });

  it("is_refused_on_a_closed_folio", async () => {
    const closed = await openFolio("departed");
    await exec(
      `update public.folios set status = 'closed', closed_at = now() where id = $1::uuid`,
      closed,
    );
    expect(
      await refusalOf(
        payments.collect(OWNER, {
          folioId: closed,
          gatewayConfigId: gatewayId,
          amountMinor: "100",
          idempotencyKey: randomUUID(),
          successUrl: "https://x.test/a",
          cancelUrl: "https://x.test/b",
          description: "x",
          locale: "en",
        }),
      ),
    ).toBe("folio_closed");
  });
});

describe("a provider's notification", () => {
  it("posts_exactly_one_payment_however_often_it_is_delivered", async () => {
    const folio = await openFolio();
    const intentId = await newIntent(folio);
    const first = delivery(intentId);

    const accepted = await handlerA({
      gatewayConfigId: gatewayId,
      provider: "stripe",
      ...first,
    });
    expect(accepted.httpStatus).toBe(200);
    expect(await paymentLines(folio)).toBe(1);

    const replay = await handlerA({
      gatewayConfigId: gatewayId,
      provider: "stripe",
      ...first,
    });
    expect(replay.httpStatus).toBe(200);
    expect(await paymentLines(folio)).toBe(1);

    // The same payment reported again under a new event id is still one payment.
    const renamed = await handlerA({
      gatewayConfigId: gatewayId,
      provider: "stripe",
      ...delivery(intentId),
    });
    expect(renamed.httpStatus).toBe(200);
    expect(await paymentLines(folio)).toBe(1);

    const [line] = await rows<{
      amount_minor: string;
      idempotency_key: string;
    }>(
      `select amount_minor::text, idempotency_key from public.folio_lines
        where folio_id = $1::uuid and line_type = 'payment'`,
      folio,
    );
    expect(line!.amount_minor).toBe("-50000");
    expect(line!.idempotency_key).toBe(`pi:${intentId}`);
  });

  it("two_deliveries_racing_on_two_connections_leave_one_payment", async () => {
    const folio = await openFolio();
    const intentId = await newIntent(folio);
    const body = delivery(intentId);

    const answers = await Promise.all(
      [handlerA, handlerB, handlerA, handlerB, handlerA, handlerB].map(
        (handle) =>
          handle({ gatewayConfigId: gatewayId, provider: "stripe", ...body }),
      ),
    );

    expect(answers.every((answer) => answer.httpStatus === 200)).toBe(true);
    expect(await paymentLines(folio)).toBe(1);
    const [events] = await rows<{ verified: number }>(
      `select count(*)::int as verified from public.payment_webhook_events
        where gateway_config_id = $1::uuid and signature_verified
          and external_event_id = $2`,
      gatewayId,
      JSON.parse(body.rawBody).id as string,
    );
    expect(events!.verified).toBe(1);
  });

  it("different_events_for_one_intent_racing_on_two_connections_leave_one_payment", async () => {
    // The same event racing is settled by the dedupe index. Two events the
    // provider sent for one payment pass it, and only the intent's own row
    // lock and the Folio line's idempotency key stand between them and a second
    // payment.
    const folio = await openFolio();
    const intentId = await newIntent(folio);

    const answers = await Promise.all(
      [handlerA, handlerB, handlerA, handlerB].map((handle) =>
        handle({
          gatewayConfigId: gatewayId,
          provider: "stripe",
          ...delivery(intentId),
        }),
      ),
    );

    expect(answers.every((answer) => answer.httpStatus === 200)).toBe(true);
    expect(await paymentLines(folio)).toBe(1);
  });

  it("with_a_wrong_signature_is_recorded_and_does_nothing", async () => {
    const folio = await openFolio();
    const intentId = await newIntent(folio);
    const forged = delivery(intentId, { secret: "whsec_not_the_one" });

    const answer = await handlerA({
      gatewayConfigId: gatewayId,
      provider: "stripe",
      ...forged,
    });
    expect(answer.httpStatus).toBe(400);
    expect(await paymentLines(folio)).toBe(0);
    const [intent] = await rows<{ status: string }>(
      `select status from public.payment_intents where id = $1::uuid`,
      intentId,
    );
    expect(intent!.status).not.toBe("succeeded");
  });

  it("naming_an_amount_the_intent_was_not_for_posts_nothing", async () => {
    const folio = await openFolio();
    const intentId = await newIntent(folio);
    await handlerA({
      gatewayConfigId: gatewayId,
      provider: "stripe",
      ...delivery(intentId, { amountMinor: 1 }),
    });
    expect(await paymentLines(folio)).toBe(0);
  });

  it("for_a_gateway_that_is_not_there_or_is_another_provider_s_is_a_404", async () => {
    const stray = delivery(randomUUID());
    expect(
      (
        await handlerA({
          gatewayConfigId: randomUUID(),
          provider: "stripe",
          ...stray,
        })
      ).httpStatus,
    ).toBe(404);
    expect(
      (
        await handlerA({
          gatewayConfigId: gatewayId,
          provider: "iyzico",
          ...stray,
        })
      ).httpStatus,
    ).toBe(404);
  });
});

describe("the quote", () => {
  it("is_the_same_in_the_database_and_in_the_screen's_arithmetic", async () => {
    const planId = await distribution.savePlan(OWNER, propertyId, {
      id: null,
      code: `BB${run}`,
      name: "Bed and breakfast",
      mealBasis: "bed_and_breakfast",
      cancellationPolicy: "moderate",
      adjustmentBps: -1250,
      isActive: true,
    });
    await distribution.saveRule(OWNER, planId, {
      id: null,
      unitType: "room",
      name: "Weekend",
      startsOn: plusDays(10),
      endsOn: plusDays(20),
      daysOfWeek: [5, 6],
      ruleKind: "percent_bps",
      valueAmount: "1500",
      priority: 10,
      isActive: true,
    });
    await distribution.saveRule(OWNER, planId, {
      id: null,
      unitType: null,
      name: "Fixed week",
      startsOn: plusDays(30),
      endsOn: plusDays(36),
      daysOfWeek: null,
      ruleKind: "override_minor",
      valueAmount: "88888",
      priority: 5,
      isActive: true,
    });
    await distribution.saveRule(OWNER, planId, {
      id: null,
      unitType: "room",
      name: "Promo",
      startsOn: plusDays(12),
      endsOn: plusDays(14),
      daysOfWeek: null,
      ruleKind: "delta_minor",
      valueAmount: "-7777",
      priority: 10,
      isActive: true,
    });
    await distribution.saveRestriction(OWNER, propertyId, {
      id: null,
      ratePlanId: planId,
      unitType: "room",
      startsOn: plusDays(40),
      endsOn: plusDays(42),
      stopSell: true,
      minStayNights: null,
      maxStayNights: null,
      closedToArrival: false,
      closedToDeparture: false,
    });
    await distribution.saveRestriction(OWNER, propertyId, {
      id: null,
      ratePlanId: null,
      unitType: "room",
      startsOn: plusDays(50),
      endsOn: plusDays(60),
      stopSell: false,
      minStayNights: 3,
      maxStayNights: 5,
      closedToArrival: true,
      closedToDeparture: false,
    });

    const plans = await distribution.listPlans(OWNER, propertyId);
    const plan = plans.find((row) => row.id === planId)!;
    const rules = (await distribution.listRules(OWNER, propertyId)).filter(
      (row) => row.ratePlanId === planId,
    );
    const restrictions = (
      await distribution.listRestrictions(OWNER, propertyId)
    ).filter((row) => row.ratePlanId === null || row.ratePlanId === planId);

    const stays: [string, string][] = [
      [plusDays(8), plusDays(11)],
      [plusDays(10), plusDays(17)],
      [plusDays(11), plusDays(15)],
      [plusDays(29), plusDays(31)],
      [plusDays(34), plusDays(38)],
      [plusDays(39), plusDays(41)],
      [plusDays(50), plusDays(52)],
      [plusDays(51), plusDays(53)],
      [plusDays(55), plusDays(62)],
    ];
    for (const [checkIn, checkOut] of stays) {
      const database: StayQuote = await distribution.quote(
        OWNER,
        propertyId,
        planId,
        "room",
        checkIn,
        checkOut,
      );
      const arithmetic = calculateStayQuote({
        currency: "TRY",
        baseMinor: 100000n,
        planAdjustmentBps: plan.adjustmentBps,
        planActive: plan.isActive,
        unitType: "room",
        checkIn,
        checkOut,
        rules,
        restrictions,
      });
      expect(
        {
          total: database.totalMinor,
          bookable: database.bookable,
          nights: database.nights.map((n) => n.amountMinor),
          violations: database.violations.map((v) => v.code).sort(),
        },
        `${checkIn} → ${checkOut}`,
      ).toEqual({
        total: arithmetic.totalMinor,
        bookable: arithmetic.bookable,
        nights: arithmetic.nights.map((n) => n.amountMinor),
        violations: arithmetic.violations.map((v) => v.code).sort(),
      });
    }
  });

  it("an_unpriced_unit_type_has_no_price_never_a_zero", async () => {
    const quote = await distribution.quote(
      OWNER,
      propertyId,
      null,
      "suite",
      plusDays(5),
      plusDays(7),
    );
    expect(quote.totalMinor).toBeNull();
    expect(quote.bookable).toBe(false);
    expect(quote.violations.map((v) => v.code)).toContain("no_base_rate");
  });

  it("a_reader_quotes_and_may_not_change_what_the_quote_rests_on", async () => {
    expect(
      (await distribution.listPlans(VIEWER, propertyId)).length,
    ).toBeGreaterThan(0);
    expect(
      await refusalOf(
        distribution.saveRestriction(VIEWER, propertyId, {
          id: null,
          ratePlanId: null,
          unitType: null,
          startsOn: plusDays(1),
          endsOn: plusDays(2),
          stopSell: true,
          minStayNights: null,
          maxStayNights: null,
          closedToArrival: false,
          closedToDeparture: false,
        }),
      ),
    ).toBe("not_permitted");
    expect(await distribution.listPlans(OUTSIDER, propertyId)).toEqual([]);
  });
});

describe("the forecast", () => {
  it("counts_what_is_on_the_books_over_the_units_that_can_be_sold", async () => {
    const forecast = await distribution.forecast(OWNER, propertyId, today);
    expect(forecast.map((row) => row.horizonDays)).toEqual([30, 60, 90]);
    const thirty = forecast[0]!;
    // Two rooms to sell here plus those the other tests' folios made: never the out-of-service one.
    expect(thirty.availableNights % 30).toBe(0);
    expect(thirty.availableNights).toBeGreaterThanOrEqual(60);
    expect(thirty.bookedNights).toBeLessThanOrEqual(thirty.availableNights);
    expect(forecast[2]!.availableNights).toBe(
      (thirty.availableNights / 30) * 90,
    );
  });
});

describe("a channel's bookings", () => {
  const ics = (...events: [string, string, string, string][]) =>
    [
      "BEGIN:VCALENDAR",
      ...events.flatMap(([uid, from, to, who]) => [
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `DTSTART;VALUE=DATE:${from}`,
        `DTEND;VALUE=DATE:${to}`,
        `SUMMARY:${who}`,
        "END:VEVENT",
      ]),
      "END:VCALENDAR",
    ].join("\n");
  const compact = (date: string) => date.replaceAll("-", "");
  let connectionId = "";

  it("become_one_reservation_once_and_a_conflict_says_why", async () => {
    connectionId = await distribution.saveConnection(OWNER, propertyId, {
      id: null,
      channelCode: "ical_feed",
      externalPropertyId: `feed-${run}`,
      feedUrl: "https://calendar.example.test/feed.ics",
      defaultRatePlanId: null,
      syncMode: "pull_only",
    });
    // A stop-sell makes the second booking impossible; the first falls outside it.
    await distribution.saveRestriction(OWNER, propertyId, {
      id: null,
      ratePlanId: null,
      unitType: "room",
      startsOn: plusDays(80),
      endsOn: plusDays(82),
      stopSell: true,
      minStayNights: null,
      maxStayNights: null,
      closedToArrival: false,
      closedToDeparture: false,
    });
    icsBody = ics(
      [`ok-${run}`, compact(plusDays(70)), compact(plusDays(72)), "Ayse Demir"],
      [
        `blocked-${run}`,
        compact(plusDays(80)),
        compact(plusDays(82)),
        "Mehmet Kaya",
      ],
    );

    const first = await distribution.syncChannel(OWNER, connectionId);
    expect(first).toMatchObject({
      outcome: "partial",
      records: 2,
      imported: 1,
      conflicts: 1,
    });

    const imports = await distribution.listImports(OWNER, propertyId);
    const mine = imports.filter((row) => row.connectionId === connectionId);
    expect(
      mine.find((row) => row.externalBookingId === `ok-${run}`)?.status,
    ).toBe("imported");
    const conflict = mine.find(
      (row) => row.externalBookingId === `blocked-${run}`,
    );
    expect(conflict?.status).toBe("conflict");
    expect(conflict?.conflictReason).toBe("stop_sell");

    const [guests] = await rows<{ count: number }>(
      `select count(*)::int as count from public.guests where organization_id = $1::uuid and full_name = 'Mehmet Kaya'`,
      ORG,
    );
    expect(guests!.count).toBe(0);
  });

  it("are_not_taken_twice_when_the_feed_is_read_again", async () => {
    const [before] = await rows<{ count: number }>(
      `select count(*)::int as count from public.reservations where organization_id = $1::uuid`,
      ORG,
    );
    await distribution.syncChannel(OWNER, connectionId);
    const [after] = await rows<{ count: number }>(
      `select count(*)::int as count from public.reservations where organization_id = $1::uuid`,
      ORG,
    );
    expect(after!.count).toBe(before!.count);
  });

  it("a_feed_that_fails_is_a_row_in_the_log_not_an_absence", async () => {
    const failing = createDistributionModule({
      db: app,
      adapters: [
        createIcalFeedAdapter({
          fetch: () =>
            Promise.resolve({ status: 503, text: () => Promise.resolve("") }),
        }),
      ],
    });
    const result = await failing.syncChannel(OWNER, connectionId);
    expect(result.outcome).toBe("failed");
    const log = await distribution.listSyncLogs(OWNER, propertyId);
    expect(
      log.some(
        (row) => row.connectionId === connectionId && row.outcome === "failed",
      ),
    ).toBe(true);
  });
});

// A signature this file builds by hand, so the test does not trust the helper it is testing.
describe("the signature scheme", () => {
  it("is_the_one_stripe_documents", () => {
    const body = '{"id":"evt_1"}';
    const t = 1_700_000_000;
    const expected = createHmac("sha256", "secret")
      .update(`${t}.${body}`)
      .digest("hex");
    expect(signStripePayload(body, "secret", t)).toBe(`t=${t},v1=${expected}`);
  });
});

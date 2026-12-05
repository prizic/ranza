/**
 * Loyalty, bookable resources, the public API and encrypted webhook secrets,
 * through their modules against a real database (ADR 0085,
 * docs/features/loyalty-resources-api).
 *
 * The pgTAP suite proves what the functions do inside SQL. This proves what only
 * a real connection can: that a refusal raised by the database arrives through
 * Prisma as the typed reason every screen words its copy from; that two
 * connections racing for one slot or one balance end as the constraint says;
 * that a call the rate limit refuses is still counted; and that a signing secret
 * stored encrypted is read back, used to sign, and refused cleanly when the key
 * is missing, wrong or the text was changed.
 *
 * Fixtures are new every run (ids are random): the ledger is append-only, so
 * nothing here can be tidied away.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "../../packages/db/src";
import {
  IntegrationsRefusedError,
  createApiKeyCommands,
  createIntegrationsModule,
  createPublicApi,
  createWebhookDelivery,
  createWebhookKeyRotation,
  createWebhookKeyring,
  decryptWebhookSecret,
  hashApiKey,
  secretKeyVersion,
  singleKeyKeyring,
  verifyDelivery,
} from "../../packages/ranza/integrations/src";
import {
  LoyaltyRefusedError,
  OFFER_CATEGORIES,
  createLoyaltyModule,
} from "../../packages/ranza/loyalty/src";
import {
  RESOURCE_KINDS,
  ResourceRefusedError,
  createResourcesModule,
} from "../../packages/ranza/resources/src";
import {
  createOutboxDispatcher,
  publishWithin,
  type OutboxWriteClient,
} from "../../packages/platform/outbox/src";
import { withOrganizationContext } from "../../packages/db/src";
import { subscriptions } from "../../apps/worker/src/outbox/subscriptions";

const ORG = randomUUID();
const OTHER_ORG = randomUUID();
const PROPERTY = randomUUID();
const OTHER_PROPERTY = randomUUID();
const OWNER = randomUUID();
const FRONT_DESK = randomUUID();
const OTHER_OWNER = randomUUID();
const GUEST = randomUUID();
const STAY_USER = randomUUID();

const prisma = createPrismaClient(process.env.DATABASE_URL!);
// A second pool is a second connection: the races need two sessions that do not
// share a transaction or an advisory lock by accident.
const secondPrisma = createPrismaClient(process.env.DATABASE_URL!);
const workerDb = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

const loyalty = createLoyaltyModule({ db: prisma });
const loyaltyOnSecondConnection = createLoyaltyModule({ db: secondPrisma });
const resources = createResourcesModule({ db: prisma });
const resourcesOnSecondConnection = createResourcesModule({ db: secondPrisma });
const apiKeys = createApiKeyCommands({ db: prisma });
const publicApi = createPublicApi({ db: prisma });

const ENCRYPTED_SECRET_PREFIX = "enc:v1:";
const RAW_KEY = randomBytes(32);
const NEXT_RAW_KEY = randomBytes(32);
const ENCRYPTION_KEY = singleKeyKeyring(RAW_KEY);
const WRONG_KEY = singleKeyKeyring(randomBytes(32));
const integrations = createIntegrationsModule({
  db: prisma,
  encryptionKeyring: ENCRYPTION_KEY,
});
const dispatcher = createOutboxDispatcher({ db: workerDb });
const deliveryWithKey = createWebhookDelivery({
  db: workerDb,
  allowLoopbackHttp: true,
  encryptionKeyring: ENCRYPTION_KEY,
});
const deliveryWithoutKey = createWebhookDelivery({
  db: workerDb,
  allowLoopbackHttp: true,
});
const deliveryWithWrongKey = createWebhookDelivery({
  db: workerDb,
  allowLoopbackHttp: true,
  encryptionKeyring: WRONG_KEY,
});

const exec = (sql: string, ...values: unknown[]) =>
  owner.$executeRawUnsafe(sql, ...values);

const query = <T>(sql: string, ...values: unknown[]) =>
  owner.$queryRawUnsafe<T[]>(sql, ...values);

interface Received {
  headers: IncomingHttpHeaders;
  body: string;
  path: string;
}

const received: Received[] = [];
let receiver: Server;
let receiverOrigin: string;

function startReceiver(): Promise<void> {
  receiver = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      received.push({
        headers: request.headers,
        body: Buffer.concat(chunks).toString("utf8"),
        path: request.url ?? "",
      });
      response.writeHead(200);
      response.end("");
    });
  });
  return new Promise((resolve) => {
    receiver.listen(0, "127.0.0.1", () => {
      receiverOrigin = `http://127.0.0.1:${(receiver.address() as AddressInfo).port}`;
      resolve();
    });
  });
}

async function seed(): Promise<void> {
  const stamp = randomUUID().slice(0, 8);
  await exec(
    `insert into public.users (id, email) values
       ($1::uuid, $5::text), ($2::uuid, $6::text), ($3::uuid, $7::text), ($4::uuid, $8::text)`,
    OWNER,
    FRONT_DESK,
    OTHER_OWNER,
    STAY_USER,
    `ly-int-owner-${stamp}@example.test`,
    `ly-int-desk-${stamp}@example.test`,
    `ly-int-other-${stamp}@example.test`,
    `ly-int-resident-${stamp}@example.test`,
  );
  await exec(
    `insert into public.organizations (id, name, status) values
       ($1::uuid, 'Integration Org A', 'active'), ($2::uuid, 'Integration Org B', 'active')`,
    ORG,
    OTHER_ORG,
  );
  await exec(
    `insert into public.properties (id, organization_id, name, timezone, currency) values
       ($1::uuid, $2::uuid, 'Integration Hotel A', 'Europe/Istanbul', 'TRY'),
       ($3::uuid, $4::uuid, 'Integration Hotel B', 'Europe/Istanbul', 'TRY')`,
    PROPERTY,
    ORG,
    OTHER_PROPERTY,
    OTHER_ORG,
  );
  await exec(
    `insert into public.subscriptions (organization_id, status) values
       ($1::uuid, 'active'), ($2::uuid, 'active')`,
    ORG,
    OTHER_ORG,
  );
  await exec(
    `insert into public.entitlements (organization_id, module_key, status)
     select organization_id, module_key, 'active'
       from (values ($1::uuid), ($2::uuid)) as o (organization_id)
      cross join (values ('platform_core'), ('front_office'), ('billing_folios'),
                         ('loyalty'), ('resources')) as m (module_key)`,
    ORG,
    OTHER_ORG,
  );
  await exec(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     select property_id, organization_id, capability_key, true
       from (values ($1::uuid, $2::uuid), ($3::uuid, $4::uuid)) as p (property_id, organization_id)
      cross join (values ('integrations'), ('loyalty'), ('resources')) as c (capability_key)`,
    PROPERTY,
    ORG,
    OTHER_PROPERTY,
    OTHER_ORG,
  );
  await exec(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1::uuid, $2::uuid, 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($1::uuid, $3::uuid, 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
       ($4::uuid, $5::uuid, 'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide')`,
    ORG,
    OWNER,
    FRONT_DESK,
    OTHER_ORG,
    OTHER_OWNER,
  );
  await exec(
    `insert into public.guests (id, organization_id, full_name) values ($1::uuid, $2::uuid, 'Ada Integration')`,
    GUEST,
    ORG,
  );
}

beforeAll(async () => {
  await startReceiver();
  await seed();
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve) => receiver.close(() => resolve()));
  await prisma.$disconnect();
  await secondPrisma.$disconnect();
  await workerDb.$disconnect();
  await owner.$disconnect();
});

const earn = (key: string, points: number) => ({
  guestId: GUEST,
  propertyId: PROPERTY,
  entryKind: "earn" as const,
  pointsDelta: points,
  reason: "Integration earn",
  idempotencyKey: key,
});

const redeem = (key: string, points: number) => ({
  guestId: GUEST,
  propertyId: PROPERTY,
  entryKind: "redeem" as const,
  pointsDelta: -points,
  reason: "Integration redeem",
  idempotencyKey: key,
});

describe("the module's words are the database's (LY-S2, LY-S3)", () => {
  it("LY-S2-33: every offer category the module and the screens offer is one the database accepts, and no other", async () => {
    const [{ definition }] = await query<{ definition: string }>(
      `select pg_get_constraintdef(oid) as definition
         from pg_constraint
        where conrelid = 'public.upsell_offers'::regclass
          and conname = 'upsell_offers_category_known'`,
    );
    const accepted = [...definition.matchAll(/'([a-z_]+)'::text/g)].map(
      (match) => match[1],
    );
    expect([...OFFER_CATEGORIES].sort()).toEqual([...accepted].sort());
  });

  it("LY-S3-33: every resource kind the module and the screens offer is one the database accepts, and no other", async () => {
    const [{ definition }] = await query<{ definition: string }>(
      `select pg_get_constraintdef(oid) as definition
         from pg_constraint
        where conrelid = 'public.bookable_resources'::regclass
          and conname = 'bookable_resources_kind_known'`,
    );
    const accepted = [...definition.matchAll(/'([a-z_]+)'::text/g)].map(
      (match) => match[1],
    );
    expect([...RESOURCE_KINDS].sort()).toEqual([...accepted].sort());
  });
});

describe("a refusal raised by the database arrives as its typed reason (LY-S1, LY-S3, LY-S4)", () => {
  it("LY-S1-14: redeeming more than the balance is insufficient_points", async () => {
    await loyalty.recordPoints(OWNER, earn(`int-earn-${randomUUID()}`, 100));
    const refusal = await loyalty
      .recordPoints(OWNER, redeem(`int-over-${randomUUID()}`, 1_000_000))
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(LoyaltyRefusedError);
    expect((refusal as LoyaltyRefusedError).reason).toBe("insufficient_points");
  });

  it("LY-S1-12: the same key with different facts is key_conflict", async () => {
    const key = `int-key-${randomUUID()}`;
    await loyalty.recordPoints(OWNER, earn(key, 7));
    const refusal = await loyalty
      .recordPoints(OWNER, earn(key, 8))
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(LoyaltyRefusedError);
    expect((refusal as LoyaltyRefusedError).reason).toBe("key_conflict");
  });

  it("LY-S1-05: the front desk is not_permitted, and so is somebody else's Organization", async () => {
    const desk = await loyalty
      .recordPoints(FRONT_DESK, earn(`int-desk-${randomUUID()}`, 5))
      .catch((error: unknown) => error);
    expect((desk as LoyaltyRefusedError).reason).toBe("not_permitted");
    const other = await loyalty
      .recordPoints(OTHER_OWNER, earn(`int-other-${randomUUID()}`, 5))
      .catch((error: unknown) => error);
    expect((other as LoyaltyRefusedError).reason).toBe("not_permitted");
  });

  it("LY-S3-07: a booking over a taken slot is slot_taken, and leaves no row behind", async () => {
    const resourceId = await resources.saveResource(OWNER, {
      propertyId: PROPERTY,
      code: `room_${randomUUID().slice(0, 6)}`,
      name: "Refusal room",
      resourceKind: "meeting_room",
      capacity: 8,
      hourlyRateMinor: 0,
      currency: "TRY",
      status: "active",
    });
    const startsAt = new Date(Date.now() + 3 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);
    const slot = {
      resourceId,
      bookedForName: "First",
      startsAt,
      endsAt,
      stayId: null,
      note: null,
    };
    await resources.book(OWNER, slot);
    const refusal = await resources
      .book(OWNER, { ...slot, bookedForName: "Second" })
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(ResourceRefusedError);
    expect((refusal as ResourceRefusedError).reason).toBe("slot_taken");
    const [count] = await query<{ n: number }>(
      `select count(*)::int as n from public.resource_bookings where resource_id = $1::uuid`,
      resourceId,
    );
    expect(count?.n).toBe(1);
  });

  it("LY-S4-08: the front desk cannot issue a key", async () => {
    const refusal = await apiKeys
      .create(FRONT_DESK, {
        organizationId: ORG,
        name: "Desk key",
        scopes: ["properties:read"],
        expiresAt: null,
      })
      .catch((error: unknown) => error);
    expect((refusal as Error).name).toBe("ApiKeyRefusedError");
    expect((refusal as { reason: string }).reason).toBe("not_permitted");
  });
});

describe("two connections racing (LY-S1, LY-S3)", () => {
  it("LY-S3-22: eight bookings of one slot, from two connections, end with exactly one confirmed", async () => {
    const resourceId = await resources.saveResource(OWNER, {
      propertyId: PROPERTY,
      code: `race_${randomUUID().slice(0, 6)}`,
      name: "Race room",
      resourceKind: "meeting_room",
      capacity: 8,
      hourlyRateMinor: 0,
      currency: "TRY",
      status: "active",
    });
    const startsAt = new Date(Date.now() + 5 * 86_400_000);
    const endsAt = new Date(startsAt.getTime() + 3_600_000);
    const attempts = Array.from({ length: 8 }, (_, index) =>
      (index % 2 === 0 ? resources : resourcesOnSecondConnection).book(OWNER, {
        resourceId,
        bookedForName: `Racer ${index}`,
        startsAt,
        endsAt,
        stayId: null,
        note: null,
      }),
    );
    const settled = await Promise.allSettled(attempts);
    expect(
      settled.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    for (const result of settled) {
      if (result.status === "rejected") {
        expect(result.reason).toBeInstanceOf(ResourceRefusedError);
        expect((result.reason as ResourceRefusedError).reason).toBe(
          "slot_taken",
        );
      }
    }
    const [count] = await query<{ n: number }>(
      `select count(*)::int as n from public.resource_bookings
        where resource_id = $1::uuid and status = 'confirmed'`,
      resourceId,
    );
    expect(count?.n).toBe(1);
  });

  it("LY-S1-26: two redemptions of 80 against a balance of 100 leave one entry and a balance of 20", async () => {
    const racer = randomUUID();
    const racerGuest = randomUUID();
    await exec(
      `insert into public.guests (id, organization_id, full_name) values ($1::uuid, $2::uuid, 'Redemption Racer')`,
      racerGuest,
      ORG,
    );
    const input = (key: string, points: number, kind: "earn" | "redeem") => ({
      guestId: racerGuest,
      propertyId: PROPERTY,
      entryKind: kind,
      pointsDelta: kind === "earn" ? points : -points,
      reason: `Race ${racer.slice(0, 4)}`,
      idempotencyKey: key,
    });
    await loyalty.recordPoints(OWNER, input(`race-seed-${racer}`, 100, "earn"));

    const settled = await Promise.allSettled([
      loyalty.recordPoints(OWNER, input(`race-a-${racer}`, 80, "redeem")),
      loyaltyOnSecondConnection.recordPoints(
        OWNER,
        input(`race-b-${racer}`, 80, "redeem"),
      ),
    ]);
    expect(
      settled.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const refused = settled.find((result) => result.status === "rejected");
    expect((refused as PromiseRejectedResult).reason).toBeInstanceOf(
      LoyaltyRefusedError,
    );
    expect(
      ((refused as PromiseRejectedResult).reason as LoyaltyRefusedError).reason,
    ).toBe("insufficient_points");

    const [row] = await query<{
      balance: bigint;
      entries: number;
      lowest: bigint;
    }>(
      `select sum(delta) as balance, count(*)::int as entries, min(running) as lowest
         from (select points_delta as delta,
                      sum(points_delta) over (order by created_at, id) as running
                 from public.loyalty_point_ledger where guest_id = $1::uuid) as steps`,
      racerGuest,
    );
    expect(Number(row?.balance)).toBe(20);
    expect(row?.entries).toBe(2);
    expect(Number(row?.lowest)).toBeGreaterThanOrEqual(0);
  });
});

describe("the public API's rate limit and reach (LY-S4)", () => {
  it("LY-S4-21: a call the limit refuses is counted, though no reader ever ran", async () => {
    const created = await apiKeys.create(OWNER, {
      organizationId: ORG,
      name: "Writer",
      scopes: ["reservations:write"],
      expiresAt: null,
    });
    const hash = hashApiKey(created.rawKey);
    const outcomes: string[] = [];
    for (let call = 0; call < 32; call += 1) {
      const { outcome } = await publicApi.authenticate(
        hash,
        "reservations:write",
        "write",
      );
      outcomes.push(outcome);
    }
    expect(outcomes.filter((outcome) => outcome === "ok")).toHaveLength(30);
    expect(outcomes.slice(30)).toEqual(["rate_limited", "rate_limited"]);

    const [total] = await query<{ calls: bigint }>(
      `select sum(request_count) as calls from public.public_api_rate_limits
        where key_id = $1::uuid and bucket = 'write'`,
      created.id,
    );
    expect(Number(total?.calls)).toBe(32);
  });

  it("LY-S4-30: a key reads the Properties of its own Organization and no other, whatever it asks for", async () => {
    const created = await apiKeys.create(OWNER, {
      organizationId: ORG,
      name: "Reader",
      scopes: ["properties:read"],
      expiresAt: null,
    });
    const hash = hashApiKey(created.rawKey);
    expect(
      (await publicApi.authenticate(hash, "properties:read", "read")).outcome,
    ).toBe("ok");
    const seen = await publicApi.properties(hash);
    expect(seen.map((property) => property.propertyId)).toEqual([PROPERTY]);
    expect(JSON.stringify(seen)).not.toContain(OTHER_PROPERTY);
  });

  it("LY-S4-14: a revoked key is invalid on its very next call, and the raw key is stored nowhere", async () => {
    const created = await apiKeys.create(OWNER, {
      organizationId: ORG,
      name: "Short-lived",
      scopes: ["properties:read"],
      expiresAt: null,
    });
    const hash = hashApiKey(created.rawKey);
    expect(
      (await publicApi.authenticate(hash, "properties:read", "read")).outcome,
    ).toBe("ok");
    await apiKeys.revoke(OWNER, created.id);
    expect(
      (await publicApi.authenticate(hash, "properties:read", "read")).outcome,
    ).toBe("invalid");

    const [stored] = await query<{ holds: number }>(
      `select count(*)::int as holds from public.public_api_keys
        where key_hash = $1 and key_hash <> $2`,
      hash,
      created.rawKey,
    );
    expect(stored?.holds).toBe(1);
    const [anywhere] = await query<{ holds: number }>(
      `select count(*)::int as holds from public.public_api_keys
        where to_jsonb(public_api_keys)::text like '%' || $1 || '%'`,
      created.rawKey,
    );
    expect(anywhere?.holds).toBe(0);
  });
});

describe("a webhook secret encrypted at rest (ADR 0085)", () => {
  async function endpointToReceiver(path: string) {
    const registered = await integrations.registerEndpoint(OWNER, {
      organizationId: ORG,
      name: `Encrypted ${path}`,
      url: `https://hooks.example.test/${randomUUID()}`,
      eventTypes: ["reservation.created"],
    });
    await exec(
      `update public.webhook_endpoints set url = $2 where id = $1::uuid`,
      registered.endpointId,
      `${receiverOrigin}${path}`,
    );
    return registered;
  }

  async function publishReservationEvent(): Promise<string> {
    const reservationId = randomUUID();
    const unitId = randomUUID();
    await exec(
      `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
       values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
      unitId,
      PROPERTY,
      ORG,
      `LYI-${unitId.slice(0, 8)}`,
    );
    await exec(
      `insert into public.reservations
         (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'guest', 'confirmed',
               app.property_today($3::uuid), app.property_today($3::uuid) + 2)`,
      reservationId,
      ORG,
      PROPERTY,
      unitId,
      GUEST,
    );
    return withOrganizationContext(prisma, { userId: OWNER }, async (tx) => {
      const { eventId } = await publishWithin(
        tx as unknown as OutboxWriteClient,
        {
          organizationId: ORG,
          eventType: "reservation.created",
          payload: {
            reservationId,
            guestId: GUEST,
            propertyId: PROPERTY,
            accommodationUnitId: unitId,
          },
        },
      );
      return eventId;
    });
  }

  async function drain(): Promise<void> {
    for (let pass = 0; pass < 50; pass += 1) {
      const report = await dispatcher.dispatch(subscriptions);
      if (report.claimed === 0) return;
    }
    throw new Error("the outbox still had work after 50 passes");
  }

  async function deliveryRow(endpointId: string, eventId: string) {
    const [row] = await query<{
      status: string;
      lastFailure: string | null;
    }>(
      `select status, last_failure as "lastFailure" from public.webhook_deliveries
        where endpoint_id = $1::uuid and event_id = $2::uuid`,
      endpointId,
      eventId,
    );
    return row;
  }

  async function makeDue(endpointId: string): Promise<void> {
    await exec(
      `update public.webhook_deliveries
          set next_attempt_at = now(), claimed_until = null, lease_id = null
        where endpoint_id = $1::uuid and status in ('pending', 'retrying')`,
      endpointId,
    );
  }

  async function storedSecret(endpointId: string): Promise<string> {
    const [row] = await query<{ secret: string }>(
      `select secret from public.webhook_endpoint_secrets where endpoint_id = $1::uuid`,
      endpointId,
    );
    return row?.secret ?? "";
  }

  it("LY-S5-01: the stored secret is the envelope, the owner sees it once, and it signs the delivery", async () => {
    received.length = 0;
    const { endpointId, secret } = await endpointToReceiver("/encrypted");
    const stored = await storedSecret(endpointId);
    expect(stored.startsWith(ENCRYPTED_SECRET_PREFIX)).toBe(true);
    expect(stored).not.toContain(secret);

    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithKey.processDueDeliveries();

    expect((await deliveryRow(endpointId, eventId))?.status).toBe("delivered");
    const request = received.find((entry) => entry.path === "/encrypted");
    expect(request).toBeDefined();
    expect(
      verifyDelivery(
        secret,
        String(request?.headers["x-ranza-timestamp"]),
        request?.body ?? "",
        String(request?.headers["x-ranza-signature"]),
      ),
    ).toBe(true);
  });

  it("LY-S5-04: a worker without the key sends nothing and records secret_unreadable", async () => {
    received.length = 0;
    const { endpointId } = await endpointToReceiver("/no-key");
    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithoutKey.processDueDeliveries();

    expect(received.filter((entry) => entry.path === "/no-key")).toHaveLength(
      0,
    );
    const row = await deliveryRow(endpointId, eventId);
    expect(row?.lastFailure).toBe("secret_unreadable");
    expect(row?.status).not.toBe("delivered");
  });

  it("LY-S5-05: a worker with the wrong key does the same", async () => {
    received.length = 0;
    const { endpointId } = await endpointToReceiver("/wrong-key");
    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithWrongKey.processDueDeliveries();

    expect(
      received.filter((entry) => entry.path === "/wrong-key"),
    ).toHaveLength(0);
    expect((await deliveryRow(endpointId, eventId))?.lastFailure).toBe(
      "secret_unreadable",
    );
  });

  it("LY-S5-06: stored text that was changed fails cleanly and nothing is sent", async () => {
    received.length = 0;
    const { endpointId } = await endpointToReceiver("/tampered");
    const stored = await storedSecret(endpointId);
    const parts = stored.slice(ENCRYPTED_SECRET_PREFIX.length).split(":");
    const ciphertext = Buffer.from(parts[2] ?? "", "base64url");
    ciphertext[0] = (ciphertext[0] ?? 0) ^ 0xff;
    parts[2] = ciphertext.toString("base64url");
    await exec(
      `update public.webhook_endpoint_secrets set secret = $2 where endpoint_id = $1::uuid`,
      endpointId,
      `${ENCRYPTED_SECRET_PREFIX}${parts.join(":")}`,
    );
    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithKey.processDueDeliveries();

    expect(received.filter((entry) => entry.path === "/tampered")).toHaveLength(
      0,
    );
    expect((await deliveryRow(endpointId, eventId))?.lastFailure).toBe(
      "secret_unreadable",
    );
  });

  it("LY-S5-03: a secret stored before encryption was configured is still read, with the key on", async () => {
    received.length = 0;
    const { endpointId } = await endpointToReceiver("/legacy");
    const legacy = `whsec_${randomBytes(32).toString("base64url")}`;
    await exec(
      `update public.webhook_endpoint_secrets set secret = $2 where endpoint_id = $1::uuid`,
      endpointId,
      legacy,
    );
    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithKey.processDueDeliveries();

    expect((await deliveryRow(endpointId, eventId))?.status).toBe("delivered");
    const request = received.find((entry) => entry.path === "/legacy");
    expect(request).toBeDefined();
    expect(
      verifyDelivery(
        legacy,
        String(request?.headers["x-ranza-timestamp"]),
        request?.body ?? "",
        String(request?.headers["x-ranza-signature"]),
      ),
    ).toBe(true);
  });

  // An Organization holds ten endpoints, and these tests make several: each
  // one is removed as its test ends, so the cap is not what ends the suite.
  const madeHere: string[] = [];
  afterEach(async () => {
    for (const endpointId of madeHere.splice(0)) {
      await integrations.removeEndpoint(OWNER, endpointId);
    }
  });

  /** A new endpoint with a known https address, pointed at the receiver afterwards. */
  async function scopedEndpoint(path: string) {
    const address = `https://hooks.example.test/${randomUUID()}`;
    const registered = await integrations.registerEndpoint(OWNER, {
      organizationId: ORG,
      name: `Scoped ${path}`,
      url: address,
      eventTypes: ["reservation.created"],
    });
    madeHere.push(registered.endpointId);
    const repoint = () =>
      exec(
        `update public.webhook_endpoints set url = $2 where id = $1::uuid`,
        registered.endpointId,
        `${receiverOrigin}${path}`,
      );
    return { ...registered, address, repoint };
  }

  it("INT-DEF-02: a rotated secret signs beside the previous one for a day, and only the new one after", async () => {
    received.length = 0;
    const {
      endpointId,
      secret: first,
      address,
      repoint,
    } = await scopedEndpoint("/rotated");
    const rotated = await integrations.rotateSecret(OWNER, endpointId);
    expect(rotated.secret).not.toBe(first);
    expect(rotated.previousValidUntil.getTime()).toBeGreaterThan(
      Date.now() + 23 * 3_600_000,
    );
    expect(address).toContain("hooks.example.test");
    await repoint();

    const [listed] = (
      await integrations.endpoints(OWNER, ORG)
    ).endpoints.filter((endpoint) => endpoint.id === endpointId);
    expect(listed?.previousValidUntil).toBeInstanceOf(Date);

    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithKey.processDueDeliveries();
    expect((await deliveryRow(endpointId, eventId))?.status).toBe("delivered");
    const during = received.find((entry) => entry.path === "/rotated");
    const signatures = String(during?.headers["x-ranza-signature"]);
    expect(signatures.split(",")).toHaveLength(2);
    for (const secret of [rotated.secret, first]) {
      expect(
        verifyDelivery(
          secret,
          String(during?.headers["x-ranza-timestamp"]),
          during?.body ?? "",
          signatures,
        ),
      ).toBe(true);
    }

    await exec(
      `update public.webhook_endpoint_secrets
          set previous_secret_expires_at = now() - interval '1 minute'
        where endpoint_id = $1::uuid`,
      endpointId,
    );
    received.length = 0;
    const later = await publishReservationEvent();
    await drain();
    await makeDue(endpointId);
    await deliveryWithKey.processDueDeliveries();
    expect((await deliveryRow(endpointId, later))?.status).toBe("delivered");
    const after = received.find((entry) => entry.path === "/rotated");
    const only = String(after?.headers["x-ranza-signature"]);
    expect(only.split(",")).toHaveLength(1);
    expect(
      verifyDelivery(
        rotated.secret,
        String(after?.headers["x-ranza-timestamp"]),
        after?.body ?? "",
        only,
      ),
    ).toBe(true);
    expect(
      verifyDelivery(
        first,
        String(after?.headers["x-ranza-timestamp"]),
        after?.body ?? "",
        only,
      ),
    ).toBe(false);
  });

  it("INT-DEF-02: the front desk cannot rotate, and an unknown endpoint is refused the same way", async () => {
    const { endpointId } = await scopedEndpoint("/not-rotated");
    for (const [user, target] of [
      [FRONT_DESK, endpointId],
      [OTHER_OWNER, endpointId],
      [OWNER, randomUUID()],
    ] as const) {
      const refusal = await integrations
        .rotateSecret(user, target)
        .catch((error: unknown) => error);
      expect(refusal).toBeInstanceOf(IntegrationsRefusedError);
      expect((refusal as IntegrationsRefusedError).reason).toBe(
        "not_permitted",
      );
    }
  });

  it("LY-DEF-05: a pass under a new current key rewrites an old and a plain secret, and the new key alone then signs", async () => {
    received.length = 0;
    const old = await scopedEndpoint("/rewritten");
    const plain = await scopedEndpoint("/rewritten-plain");
    const plainSecret = `whsec_${randomBytes(32).toString("base64url")}`;
    await exec(
      `update public.webhook_endpoint_secrets set secret = $2 where endpoint_id = $1::uuid`,
      plain.endpointId,
      plainSecret,
    );
    await old.repoint();
    await plain.repoint();
    expect(secretKeyVersion(await storedSecret(old.endpointId))).toBe(1);

    const nextOnly = createWebhookKeyring(new Map([[2, NEXT_RAW_KEY]]), 2);
    const both = createWebhookKeyring(
      new Map([
        [1, RAW_KEY],
        [2, NEXT_RAW_KEY],
      ]),
      2,
    );
    const pass = await createWebhookKeyRotation({
      db: workerDb,
      encryptionKeyring: both,
    }).reencryptStaleSecrets();
    expect(pass.rewritten).toBeGreaterThanOrEqual(2);

    for (const [endpointId, secret] of [
      [old.endpointId, old.secret],
      [plain.endpointId, plainSecret],
    ] as const) {
      const stored = await storedSecret(endpointId);
      expect(secretKeyVersion(stored)).toBe(2);
      expect(stored).not.toContain(secret);
      expect(decryptWebhookSecret(stored, nextOnly)).toBe(secret);
    }

    const eventId = await publishReservationEvent();
    await drain();
    await makeDue(old.endpointId);
    await createWebhookDelivery({
      db: workerDb,
      allowLoopbackHttp: true,
      encryptionKeyring: nextOnly,
    }).processDueDeliveries();
    expect((await deliveryRow(old.endpointId, eventId))?.status).toBe(
      "delivered",
    );
    const request = received.find((entry) => entry.path === "/rewritten");
    expect(
      verifyDelivery(
        old.secret,
        String(request?.headers["x-ranza-timestamp"]),
        request?.body ?? "",
        String(request?.headers["x-ranza-signature"]),
      ),
    ).toBe(true);

    const again = await createWebhookKeyRotation({
      db: workerDb,
      encryptionKeyring: both,
    }).reencryptStaleSecrets();
    expect(again.rewritten).toBe(0);
  });

  it("INT-DEF-01, INT-DEF-06: an endpoint reports for one Property, and switched off it is sent nothing", async () => {
    const hook = await scopedEndpoint("/scoped");
    const elsewhere = randomUUID();
    await exec(
      `insert into public.properties (id, organization_id, name, timezone, currency)
       values ($1::uuid, $2::uuid, 'Integration Hotel A2', 'Europe/Istanbul', 'TRY')`,
      elsewhere,
      ORG,
    );
    const edit = (propertyId: string | null, enabled: boolean) =>
      integrations.updateEndpoint(OWNER, {
        endpointId: hook.endpointId,
        name: "Scoped endpoint",
        url: hook.address,
        eventTypes: ["reservation.created"],
        propertyId,
        enabled,
      });

    await edit(elsewhere, true);
    await hook.repoint();
    const missed = await publishReservationEvent();
    await drain();
    expect(await deliveryRow(hook.endpointId, missed)).toBeUndefined();

    await edit(PROPERTY, true);
    const reached = await publishReservationEvent();
    await drain();
    expect(await deliveryRow(hook.endpointId, reached)).toBeDefined();

    await edit(PROPERTY, false);
    const held = await publishReservationEvent();
    await drain();
    expect(await deliveryRow(hook.endpointId, held)).toBeUndefined();

    const [listed] = (
      await integrations.endpoints(OWNER, ORG)
    ).endpoints.filter((endpoint) => endpoint.id === hook.endpointId);
    expect(listed?.propertyId).toBe(PROPERTY);
    expect(listed?.enabled).toBe(false);
  });

  it("INT-DEF-01: another Organization's Property, and the front desk, are refused an edit", async () => {
    const { endpointId, address } = await scopedEndpoint("/edit-refused");
    const input = {
      endpointId,
      name: "Edited",
      url: address,
      eventTypes: ["reservation.created"],
      propertyId: null,
      enabled: true,
    };
    const foreign = await integrations
      .updateEndpoint(OWNER, { ...input, propertyId: OTHER_PROPERTY })
      .catch((error: unknown) => error);
    expect((foreign as IntegrationsRefusedError).reason).toBe("unavailable");
    const desk = await integrations
      .updateEndpoint(FRONT_DESK, input)
      .catch((error: unknown) => error);
    expect((desk as IntegrationsRefusedError).reason).toBe("not_permitted");
  });
});

describe("a booking is not left behind by a refused charge (LY-S3)", () => {
  it("LY-S3-16: a Stay with no open Folio refuses the booking and writes no booking", async () => {
    const unit = randomUUID();
    const stayId = randomUUID();
    await exec(
      `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
       values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
      unit,
      PROPERTY,
      ORG,
      `LYS-${unit.slice(0, 8)}`,
    );
    await exec(
      `insert into public.stays
         (id, organization_id, property_id, accommodation_unit_id, user_id,
          stay_type, status, starts_on)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'guest', 'in_house',
               app.property_today($3::uuid) - 1)`,
      stayId,
      ORG,
      PROPERTY,
      unit,
      STAY_USER,
    );
    const resourceId = await resources.saveResource(OWNER, {
      propertyId: PROPERTY,
      code: `paid_${randomUUID().slice(0, 6)}`,
      name: "Paid room",
      resourceKind: "meeting_room",
      capacity: 4,
      hourlyRateMinor: 50_000,
      currency: "TRY",
      status: "active",
    });
    const startsAt = new Date(Date.now() + 2 * 86_400_000);
    const refusal = await resources
      .book(OWNER, {
        resourceId,
        bookedForName: "Charged guest",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 3_600_000),
        stayId,
        note: null,
      })
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(ResourceRefusedError);
    expect((refusal as ResourceRefusedError).reason).toBe("no_open_folio");
    const [count] = await query<{ n: number }>(
      `select count(*)::int as n from public.resource_bookings where resource_id = $1::uuid`,
      resourceId,
    );
    expect(count?.n).toBe(0);
  });
});

describe("the commands that answer nothing still run through a real connection (LY-S1, LY-S3, LY-S4)", () => {
  it("LY-S1-09: a tier is removed, and the programme has one fewer", async () => {
    const code = `tier_${randomUUID().slice(0, 6)}`;
    const tierId = await loyalty.saveTier(OWNER, {
      organizationId: ORG,
      code,
      name: "Short-lived tier",
      minPoints: 987_654,
      earnPointsPer100Minor: 1,
      perkSummary: null,
      sortOrder: 99,
    });
    await loyalty.deleteTier(OWNER, tierId);
    const tiers = await loyalty.tiers(OWNER, ORG);
    expect(tiers.map((tier) => tier.code)).not.toContain(code);
  });

  it("LY-S3-09: a cancelled booking frees its slot for somebody else", async () => {
    const resourceId = await resources.saveResource(OWNER, {
      propertyId: PROPERTY,
      code: `free_${randomUUID().slice(0, 6)}`,
      name: "Freed room",
      resourceKind: "meeting_room",
      capacity: 4,
      hourlyRateMinor: 0,
      currency: "TRY",
      status: "active",
    });
    const startsAt = new Date(Date.now() + 7 * 86_400_000);
    const slot = {
      resourceId,
      bookedForName: "First",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 3_600_000),
      stayId: null,
      note: null,
    };
    const first = await resources.book(OWNER, slot);
    await resources.setBookingStatus(OWNER, first.bookingId, "cancelled");
    await expect(
      resources.book(OWNER, { ...slot, bookedForName: "Second" }),
    ).resolves.toMatchObject({ bookingId: expect.any(String) });
  });
});

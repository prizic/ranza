/**
 * The Turkey pack against a real database, as `ranza_app` (ADR 0083, TR-S5-*).
 *
 * The pgTAP suite proves what each policy, grant and trigger admits one
 * statement at a time. This proves the paths they sit on: that a report's file
 * is rebuilt from the Guest's own record and refused when the record moved,
 * that two people numbering documents at once get two numbers and no gap, that
 * two people issuing for one Folio at once get one document, that a transport
 * failure is a failed attempt on the ledger and not a lost one, and that a
 * legal hold is honoured through the module as it is in the database.
 *
 * Each run brings its own Organization, because a fiscal document and a
 * dispatch are history that is never deleted.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  createHttpTransport,
  createTurkeyPackModule,
  TurkeyPackRefusedError,
  type HttpTransport,
} from "../../packages/ranza/turkey-pack/src";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

const SHIPPED = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

/** A VKN that passes the check digit, and a T.C. kimlik that does. */
const ISSUER_VKN = "1234567890";
const TCKN = "10000000146";

interface Fixture {
  organization: string;
  property: string;
  /** Holds every compliance permission. */
  manager: string;
  /** The front desk: holds none. */
  desk: string;
  taxRule: string;
}

async function exec(sql: string, ...values: unknown[]): Promise<void> {
  await owner.$executeRawUnsafe(sql, ...values);
}

async function seed(label: string): Promise<Fixture> {
  const f: Fixture = {
    organization: randomUUID(),
    property: randomUUID(),
    manager: randomUUID(),
    desk: randomUUID(),
    taxRule: randomUUID(),
  };
  for (const [id, who] of [
    [f.manager, "manager"],
    [f.desk, "desk"],
  ] as const) {
    await exec(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `tr-${TAG}-${label}-${who}@example.test`,
    );
  }
  await exec(
    `insert into public.organizations (id, name, status) values ($1::uuid, $2, 'active')`,
    f.organization,
    `Turkey Integration ${label} ${TAG}`,
  );
  await exec(
    `insert into public.subscriptions (organization_id, status) values ($1::uuid, 'active')`,
    f.organization,
  );
  await exec(
    `insert into public.entitlements (organization_id, module_key, status) values
       ($1::uuid, 'turkey_pack', 'active'), ($1::uuid, 'front_office', 'active'),
       ($1::uuid, 'billing_folios', 'active')`,
    f.organization,
  );
  await exec(
    `insert into public.properties (id, organization_id, name, currency, timezone)
     values ($1::uuid, $2::uuid, 'Galata Hotel', 'TRY', 'Europe/Istanbul')`,
    f.property,
    f.organization,
  );
  await exec(
    `insert into public.property_capabilities (property_id, organization_id, capability_key, enabled)
     select $1::uuid, $2::uuid, key, true from unnest(array['turkey_pack','front_desk','finance']) as key`,
    f.property,
    f.organization,
  );
  await exec(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1::uuid, $2::uuid, 'manager', $4::uuid, 'organization_wide'),
       ($1::uuid, $3::uuid, 'front_desk', $4::uuid, 'organization_wide')`,
    f.organization,
    f.manager,
    f.desk,
    SHIPPED,
  );
  await exec(
    `insert into public.property_tax_rules
       (id, organization_id, property_id, code, name, tax_type, rate_bps, is_inclusive, applies_to_category)
     values ($1::uuid, $2::uuid, $3::uuid, 'KDV10', 'KDV 10%', 'vat', 1000, false, 'all')`,
    f.taxRule,
    f.organization,
    f.property,
  );
  return f;
}

interface InHouse {
  guest: string;
  stay: string;
  folio: string;
}

/** A Guest with an identity document, in house now, with a Folio carrying a taxed charge. */
async function guestInHouse(f: Fixture, name: string): Promise<InHouse> {
  // One Unit per Guest: two Stays cannot overlap on one.
  const unit = randomUUID();
  await exec(
    `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
    unit,
    f.property,
    f.organization,
    `R-${unit.slice(0, 6)}`,
  );
  const ids = {
    guest: randomUUID(),
    reservation: randomUUID(),
    stay: randomUUID(),
    folio: randomUUID(),
  };
  await exec(
    `insert into public.guests (id, organization_id, full_name, legal_hold) values ($1::uuid, $2::uuid, $3, false)`,
    ids.guest,
    f.organization,
    name,
  );
  await exec(
    `insert into public.guest_particulars
       (guest_id, organization_id, date_of_birth, nationality, document_type, document_number)
     values ($1::uuid, $2::uuid, '1990-04-12', 'TR', 'tc_kimlik', $3)`,
    ids.guest,
    f.organization,
    TCKN,
  );
  // The reservation and its Stay agree with each other when the transaction
  // ends, not statement by statement, so they go in together.
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'guest', 'checked_in',
             app.property_today($3::uuid), app.property_today($3::uuid) + 3)`,
      ids.reservation,
      f.organization,
      f.property,
      unit,
      ids.guest,
    );
    await tx.$executeRawUnsafe(
      `insert into public.stays
       (id, organization_id, property_id, accommodation_unit_id, reservation_id, user_id, stay_type, status, starts_on, ends_on)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, null, 'guest', 'in_house',
             app.property_today($3::uuid), app.property_today($3::uuid) + 3)`,
      ids.stay,
      f.organization,
      f.property,
      unit,
      ids.reservation,
    );
  });
  await exec(
    `insert into public.folios (id, organization_id, property_id, stay_id, currency, status)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'TRY', 'open')`,
    ids.folio,
    f.organization,
    f.property,
    ids.stay,
  );
  await withOrganizationContext(prisma, { userId: f.manager }, async (tx) => {
    await tx.$executeRaw`select app.post_taxed_charge(${ids.folio}::uuid, 'Room, 3 nights', 100000,
        ${f.taxRule}::uuid, null, ${`tr-room-${ids.folio}`})`;
  });
  return ids;
}

async function scalar<T>(sql: string, ...values: unknown[]): Promise<T> {
  const [row] = await owner.$queryRawUnsafe<{ v: T }[]>(sql, ...values);
  return row!.v;
}

const pack = createTurkeyPackModule({ db: prisma });

let f: Fixture;

beforeAll(async () => {
  f = await seed("main");
  await pack.saveKbsSettings(f.manager, {
    propertyId: f.property,
    facilityCode: "KBS-GALATA-01",
    facilityType: "hotel",
    endpointMode: "xml_export",
    enabled: true,
  });
});

afterAll(async () => {
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("police identity reporting through the module (TR-S5-01..)", () => {
  it("TR-S5-01: the queue describes the identity and a report's file carries it whole", async () => {
    const guest = await guestInHouse(f, "Ayse Yilmaz");
    const queue = await pack.kbsQueue(f.manager, f.property);
    const row = queue.find(
      (r) => r.stayId === guest.stay && r.eventKind === "check_in",
    );
    expect(row?.documentMasked).toBe("*******0146");
    expect(row?.identityValid).toBe(true);

    const dispatchId = await pack.prepareKbsReport(
      f.manager,
      guest.stay,
      "check_in",
    );
    const file = await pack.kbsFile(f.manager, dispatchId);
    expect(file.xml).toContain(TCKN);

    // The ledger holds the number masked, in both the row and the stored XML.
    const stored = await scalar<string>(
      `select payload_xml as v from public.tr_kbs_dispatches where id = $1::uuid`,
      dispatchId,
    );
    expect(stored).not.toContain(TCKN);
    expect(stored).toContain("*******0146");
  });

  it("TR-S5-02: preparing the same report twice is one dispatch", async () => {
    const guest = await guestInHouse(f, "Mehmet Demir");
    const first = await pack.prepareKbsReport(
      f.manager,
      guest.stay,
      "check_in",
    );
    const second = await pack.prepareKbsReport(
      f.manager,
      guest.stay,
      "check_in",
    );
    expect(second).toBe(first);
    expect(
      await scalar<bigint>(
        `select count(*) as v from public.tr_kbs_dispatches where stay_id = $1::uuid`,
        guest.stay,
      ),
    ).toBe(1n);
  });

  it("TR-S5-03: a file is refused once the Guest's record has moved since the report", async () => {
    const guest = await guestInHouse(f, "Zeynep Kaya");
    const dispatchId = await pack.prepareKbsReport(
      f.manager,
      guest.stay,
      "check_in",
    );
    await exec(
      `update public.guest_particulars set document_number = '11111111110' where guest_id = $1::uuid`,
      guest.guest,
    );
    await expect(pack.kbsFile(f.manager, dispatchId)).rejects.toMatchObject({
      reason: "payload_changed",
    });
  });

  it("TR-S5-04: a person records the authority's reference, and a second outcome is refused", async () => {
    const guest = await guestInHouse(f, "Can Aydin");
    const dispatchId = await pack.prepareKbsReport(
      f.manager,
      guest.stay,
      "check_in",
    );
    await pack.recordKbsOutcome(f.manager, dispatchId, {
      status: "acknowledged",
      reference: "KBS-REF-1",
    });
    const rows = await pack.kbsDispatches(f.manager, f.property);
    expect(rows.find((r) => r.id === dispatchId)).toMatchObject({
      status: "acknowledged",
      externalReference: "KBS-REF-1",
    });
    await expect(
      pack.recordKbsOutcome(f.manager, dispatchId, {
        status: "failed",
        message: "late",
      }),
    ).rejects.toBeInstanceOf(TurkeyPackRefusedError);
  });

  it("TR-S5-05: the front desk, holding no compliance permission, is refused through the module", async () => {
    const guest = await guestInHouse(f, "Selin Arslan");
    await expect(
      pack.prepareKbsReport(f.desk, guest.stay, "check_in"),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    await expect(pack.kbsQueue(f.desk, f.property)).rejects.toMatchObject({
      reason: "not_permitted",
    });
  });

  it("TR-S5-06: with no transport, sending is refused and the file is the way out", async () => {
    const guest = await guestInHouse(f, "Deniz Ozkan");
    const dispatchId = await pack.prepareKbsReport(
      f.manager,
      guest.stay,
      "check_in",
    );
    await expect(
      pack.submitKbsDispatch(f.manager, dispatchId),
    ).rejects.toMatchObject({ reason: "transport_unavailable" });
  });
});

describe("sending through an injected transport (TR-S5-07..)", () => {
  async function inSandboxProperty(transport: HttpTransport) {
    const g = await seed(`transport-${randomUUID().slice(0, 4)}`);
    const module = createTurkeyPackModule({ db: prisma, transport });
    await module.saveKbsSettings(g.manager, {
      propertyId: g.property,
      facilityCode: "KBS-SANDBOX",
      facilityType: "hotel",
      endpointMode: "sandbox_http",
      enabled: true,
    });
    const guest = await guestInHouse(g, "Ece Sahin");
    const dispatchId = await module.prepareKbsReport(
      g.manager,
      guest.stay,
      "check_in",
    );
    return { g, module, dispatchId };
  }

  it("TR-S5-07: an accepted exchange is acknowledged with the reference it gave", async () => {
    const sent: string[] = [];
    const { g, module, dispatchId } = await inSandboxProperty({
      post: async (request) => {
        sent.push(request.idempotencyKey);
        expect(request.body).toContain(TCKN);
        return { outcome: "accepted", reference: "SBX-1" };
      },
    });
    const outcome = await module.submitKbsDispatch(g.manager, dispatchId);
    expect(outcome).toEqual({ status: "acknowledged", reference: "SBX-1" });
    expect(sent).toHaveLength(1);
    const rows = await module.kbsDispatches(g.manager, g.property);
    expect(rows.find((r) => r.id === dispatchId)?.status).toBe("acknowledged");
  });

  it("TR-S5-08: an unreachable service is a failed attempt on the ledger, and a retry is allowed", async () => {
    const { g, module, dispatchId } = await inSandboxProperty({
      post: async () => ({
        outcome: "unavailable",
        message: "connection reset",
      }),
    });
    const outcome = await module.submitKbsDispatch(g.manager, dispatchId);
    expect(outcome).toEqual({ status: "failed", message: "connection reset" });
    const failed = (await module.kbsDispatches(g.manager, g.property)).find(
      (r) => r.id === dispatchId,
    );
    expect(failed).toMatchObject({
      status: "failed",
      errorMessage: "connection reset",
    });
    await module.retryKbsDispatch(g.manager, dispatchId);
    const again = (await module.kbsDispatches(g.manager, g.property)).find(
      (r) => r.id === dispatchId,
    );
    expect(again?.status).toBe("pending");
    expect(again?.errorMessage).toBeNull();
  });

  it("TR-S5-09: the HTTP transport retries a 503 and then reports the reference", async () => {
    let calls = 0;
    const transport = createHttpTransport({
      baseUrl: "https://sandbox.invalid",
      retries: 2,
      sleep: async () => undefined,
      fetch: (async () => {
        calls += 1;
        return calls < 3
          ? new Response("busy", { status: 503 })
          : new Response(JSON.stringify({ reference: "SBX-RETRY" }), {
              status: 200,
              headers: { "content-type": "application/json" },
            });
      }) as typeof fetch,
    });
    const { g, module, dispatchId } = await inSandboxProperty(transport);
    const outcome = await module.submitKbsDispatch(g.manager, dispatchId);
    expect(calls).toBe(3);
    expect(outcome.status).toBe("acknowledged");
  });
});

describe("fiscal documents through the module (TR-S5-10..)", () => {
  let series: string;

  beforeAll(async () => {
    await pack.configureGibSeries(f.manager, {
      propertyId: f.property,
      fiscalYear: Number(
        await scalar<string>(
          `select extract(year from app.property_today($1::uuid))::text as v`,
          f.property,
        ),
      ),
      documentKind: "e_arsiv",
      seriesPrefix: "RNZ",
      issuerVkn: ISSUER_VKN,
      issuerTitle: "Galata Otelcilik A.S.",
      issuerTaxOffice: "Beyoglu",
    });
    series = (await pack.gibSeries(f.manager, f.property))[0]!.id;
  });

  const buyer = (folioId: string) => ({
    folioId,
    seriesId: series,
    buyerName: "Ayse Yilmaz",
    buyerTaxId: null,
    buyerTaxOffice: null,
    idempotencyKey: `issue-${folioId}`,
  });

  it("TR-S5-10: a document is numbered, its XML carries the number and its totals are the Folio's", async () => {
    const guest = await guestInHouse(f, "Fatma Celik");
    const preview = await pack.invoicePreview(f.manager, guest.folio);
    expect(preview.subtotalMinor).toBe(100000);
    expect(preview.taxMinor).toBe(10000);

    const documentId = await pack.issueGibDocument(
      f.manager,
      buyer(guest.folio),
    );
    const [row] = (await pack.gibDocuments(f.manager, f.property)).filter(
      (d) => d.id === documentId,
    );
    expect(row?.totalMinor).toBe(110000);
    expect(row?.documentNumber).toMatch(/^RNZ\d{4}\d{9}$/);
    const { xml } = await pack.gibDocumentXml(f.manager, documentId);
    expect(xml).toContain(row!.documentNumber);
    expect(xml).not.toContain("@@DOCUMENT_NUMBER@@");
  });

  it("TR-S5-11: issuing the same form twice is one document", async () => {
    const guest = await guestInHouse(f, "Hasan Polat");
    const first = await pack.issueGibDocument(f.manager, buyer(guest.folio));
    const second = await pack.issueGibDocument(f.manager, buyer(guest.folio));
    expect(second).toBe(first);
  });

  it("TR-S5-12: numbers taken at the same moment are distinct and leave no gap", async () => {
    const guests = await Promise.all(
      ["Ali Veli", "Ayten Kurt", "Burak Tan", "Cemre Ay", "Derya Er"].map(
        (name) => guestInHouse(f, name),
      ),
    );
    const before = (await pack.gibSeries(f.manager, f.property))[0]!
      .lastSequence;
    // Separate connections, so the series row lock is what orders them.
    const clients = guests.map(() =>
      createPrismaClient(process.env.DATABASE_URL!),
    );
    try {
      const ids = await Promise.all(
        guests.map((guest, index) =>
          createTurkeyPackModule({ db: clients[index]! }).issueGibDocument(
            f.manager,
            buyer(guest.folio),
          ),
        ),
      );
      const numbers = (await pack.gibDocuments(f.manager, f.property))
        .filter((d) => ids.includes(d.id))
        .map((d) => Number(d.documentNumber.slice(-9)))
        .sort((a, b) => a - b);
      expect(numbers).toEqual(
        Array.from({ length: 5 }, (_, i) => before + 1 + i),
      );
    } finally {
      await Promise.all(clients.map((client) => client.$disconnect()));
    }
  });

  it("TR-S5-13: two people issuing for one Folio at once get one document and one refusal", async () => {
    const guest = await guestInHouse(f, "Ebru Gunes");
    const clients = [
      createPrismaClient(process.env.DATABASE_URL!),
      createPrismaClient(process.env.DATABASE_URL!),
    ];
    try {
      const results = await Promise.allSettled(
        clients.map((client, index) =>
          createTurkeyPackModule({ db: client }).issueGibDocument(f.manager, {
            ...buyer(guest.folio),
            idempotencyKey: `race-${index}-${guest.folio}`,
          }),
        ),
      );
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const refused = results.find((r) => r.status === "rejected") as
        PromiseRejectedResult | undefined;
      expect(refused?.reason).toMatchObject({ reason: "document_exists" });
      expect(
        await scalar<bigint>(
          `select count(*) as v from public.tr_gib_documents
            where folio_id = $1::uuid and status <> 'cancelled'`,
          guest.folio,
        ),
      ).toBe(1n);
    } finally {
      await Promise.all(clients.map((client) => client.$disconnect()));
    }
  });

  it("TR-S5-14: a cancelled document keeps its number, and the Folio can be invoiced again", async () => {
    const guest = await guestInHouse(f, "Gul Bayram");
    const first = await pack.issueGibDocument(f.manager, buyer(guest.folio));
    await pack.cancelGibDocument(f.manager, first, "Wrong buyer");
    const second = await pack.issueGibDocument(f.manager, {
      ...buyer(guest.folio),
      idempotencyKey: `again-${guest.folio}`,
    });
    expect(second).not.toBe(first);
    const docs = await pack.gibDocuments(f.manager, f.property);
    const a = docs.find((d) => d.id === first)!;
    const b = docs.find((d) => d.id === second)!;
    expect(a.status).toBe("cancelled");
    expect(a.cancelReason).toBe("Wrong buyer");
    expect(b.documentNumber).not.toBe(a.documentNumber);
  });

  it("TR-S5-15: the front desk reads no document and issues none", async () => {
    const guest = await guestInHouse(f, "Hale Dogan");
    await expect(
      pack.issueGibDocument(f.desk, buyer(guest.folio)),
    ).rejects.toMatchObject({ reason: "not_permitted" });
    // A read is bounded by the policy, so what the desk may not read is empty.
    expect(await pack.gibDocuments(f.desk, f.property)).toEqual([]);
  });

  it("TR-S5-16: a transport refusal leaves the document issued, a success records the reference", async () => {
    const guest = await guestInHouse(f, "Irem Koc");
    const documentId = await pack.issueGibDocument(
      f.manager,
      buyer(guest.folio),
    );
    const rejecting = createTurkeyPackModule({
      db: prisma,
      transport: {
        post: async () => ({ outcome: "rejected", message: "invalid XML" }),
      },
    });
    await expect(
      rejecting.submitGibDocument(f.manager, documentId),
    ).rejects.toMatchObject({ reason: "transport_rejected" });
    expect(
      (await pack.gibDocuments(f.manager, f.property)).find(
        (d) => d.id === documentId,
      )?.status,
    ).toBe("issued");

    const accepting = createTurkeyPackModule({
      db: prisma,
      transport: {
        post: async () => ({ outcome: "accepted", reference: "GIB-REF-9" }),
      },
    });
    await accepting.submitGibDocument(f.manager, documentId);
    const sent = (await pack.gibDocuments(f.manager, f.property)).find(
      (d) => d.id === documentId,
    );
    expect(sent?.status).toBe("submitted");
    expect(sent?.events.some((e) => e.externalReference === "GIB-REF-9")).toBe(
      true,
    );
  });
});

describe("KVKK requests through the module (TR-S5-17..)", () => {
  it("TR-S5-17: a request is due thirty days after it arrived", async () => {
    const guest = await guestInHouse(f, "Jale Tunc");
    const id = await pack.openKvkkRequest(f.manager, {
      guestId: guest.guest,
      requestType: "access",
      receivedOn: new Date().toISOString().slice(0, 10),
      note: "By email",
    });
    const row = (await pack.kvkkRequests(f.manager, f.organization)).find(
      (r) => r.id === id,
    )!;
    const days =
      (Date.parse(row.dueOn) - Date.parse(row.receivedOn)) / 86_400_000;
    expect(days).toBe(30);
    expect(row.status).toBe("open");
  });

  it("TR-S5-18: an erasure with an open Folio is refused, and with a legal hold is closed as refused", async () => {
    const open = await guestInHouse(f, "Kemal Isik");
    const openRequest = await pack.openKvkkRequest(f.manager, {
      guestId: open.guest,
      requestType: "erasure",
      receivedOn: new Date().toISOString().slice(0, 10),
      note: null,
    });
    await expect(
      pack.resolveKvkkRequest(f.manager, openRequest, "fulfilled", "Erased"),
    ).rejects.toMatchObject({ reason: "erasure_blocked" });

    const held = await guestInHouse(f, "Leyla Tas");
    await exec(
      `update public.guests set legal_hold = true, legal_hold_reason = 'Tax audit' where id = $1::uuid`,
      held.guest,
    );
    const heldRequest = await pack.openKvkkRequest(f.manager, {
      guestId: held.guest,
      requestType: "erasure",
      receivedOn: new Date().toISOString().slice(0, 10),
      note: null,
    });
    const status = await pack.resolveKvkkRequest(
      f.manager,
      heldRequest,
      "rejected",
      "Legal hold: tax audit",
    );
    expect(status).toBe("rejected_legal_hold");
    expect(
      await scalar<string>(
        `select full_name as v from public.guests where id = $1::uuid`,
        held.guest,
      ),
    ).toBe("Leyla Tas");
  });

  it("TR-S5-19: another Organization's manager reads none of these requests", async () => {
    const other = await seed("other");
    expect(await pack.kvkkRequests(other.manager, f.organization)).toEqual([]);
  });

  it("TR-S5-20: the retention schedule is set and read back, and a period outside 1..36500 days is refused", async () => {
    await pack.setKvkkRetention(f.manager, {
      organizationId: f.organization,
      category: "guest_identity",
      retentionDays: 3650,
      legalBasis: "Law 5651 art. 2",
    });
    const rows = await pack.kvkkRetention(f.manager, f.organization);
    expect(rows.find((r) => r.category === "guest_identity")).toMatchObject({
      retentionDays: 3650,
    });
    await expect(
      pack.setKvkkRetention(f.manager, {
        organizationId: f.organization,
        category: "guest_identity",
        retentionDays: 0,
        legalBasis: "x",
      }),
    ).rejects.toBeTruthy();
  });
});

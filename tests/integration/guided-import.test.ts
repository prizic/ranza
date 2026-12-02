/**
 * Guided import, through the runner the application uses (IMP-S1-*,
 * IMP-S2-*, ADR 0065).
 *
 * tests/database/guided_import.test.sql proves each policy and trigger one
 * statement at a time, and tests/unit/import-*.test.ts the reading of a file.
 * This proves what only the whole adds: a file becomes rooms through
 * accommodation's own command under the uploader's session, so an importer who
 * may not add rooms adds none; a room already there is skipped and left as it
 * was; a closed tab pauses and never doubles; each move is audited with counts
 * and no cell of the file; and the worker forgets the rows. A file of people
 * books each through reservations' own command, so an importer who may not
 * book books nobody and records no identity document.
 *
 * A Property of each run's own; the Organization and its people are shared and
 * idempotent.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addMonths,
  nextMonthlyDay,
  nightsBetween,
} from "../../apps/operator-workspace/src/features/front-office/payment-plan-split";
import {
  createImportRun,
  type ImportRunDeps,
} from "../../apps/operator-workspace/src/server/import-run";
import { createAccommodationModule } from "../../packages/ranza/accommodation/src";
import { createCoreModule } from "../../packages/ranza/core/src";
import { postChargeWithin } from "../../packages/ranza/folios/src";
import {
  createInstalmentPoster,
  createPaymentPlansModule,
} from "../../packages/ranza/payment-plans/src";
import { createReservationsModule } from "../../packages/ranza/reservations/src";
import { createPrismaClient } from "../../packages/db/src";
import {
  IMPORT_BATCH,
  ImportAlreadyRunningError,
  ImportRefusedError,
  ImportStateError,
  createImportSweeper,
  createImportsModule,
} from "../../packages/ranza/imports/src";
import { latestRecord } from "./audit-record";

const ORG = "a6600002-0000-4000-8000-000000000001";
const MANAGER = "a6600001-0000-4000-8000-000000000001";
const SECOND_MANAGER = "a6600001-0000-4000-8000-000000000002";
const IMPORTER_ONLY = "a6600001-0000-4000-8000-000000000003";
const DESK = "a6600001-0000-4000-8000-000000000004";
const PROPERTY = randomUUID();

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const worker = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const imports = createImportsModule({ db: prisma });
const accommodation = createAccommodationModule({ db: prisma });
const core = createCoreModule({ db: prisma });
const reservations = createReservationsModule({ db: prisma });
const paymentPlans = createPaymentPlansModule({ db: prisma });
const sweeper = createImportSweeper({ db: worker });
const poster = createInstalmentPoster({ db: worker });

const unreported: unknown[] = [];
beforeEach(() => {
  unreported.length = 0;
});
/** The run as the application composes it, with any part replaced. */
const runWith = (replaced: Partial<ImportRunDeps> = {}) =>
  createImportRun({
    imports,
    accommodation,
    reservations,
    paymentPlans,
    postChargeWithin,
    carriedOver: "Balance carried over",
    operatingModel: (userId, propertyId) =>
      core.operatingModel(userId, propertyId),
    report: (_event, _context, error) => unreported.push(error),
    ...replaced,
  });
const run = runWith();

const csv = (...lines: string[]) =>
  new TextEncoder().encode(
    ["Blok;Kat;Oda No;Kapasite;Yatak bazlı;Kimler kalabilir", ...lines].join(
      "\n",
    ),
  );

async function staged(
  userId: string,
  fileName: string,
  bytes: Uint8Array,
): Promise<string> {
  const preview = await run.previewRooms(userId, {
    propertyId: PROPERTY,
    fileName,
    bytes,
  });
  if (preview.status !== "staged")
    throw new Error(`not staged: ${preview.status}`);
  return preview.importId;
}

async function runToTheEnd(
  userId: string,
  importId: string,
  runner = run,
): Promise<number> {
  let passes = 0;
  while ((await runner.importNext(userId, importId)) === "importing") {
    passes += 1;
  }
  return passes + 1;
}

const rooms = () =>
  owner.$queryRawUnsafe<
    {
      name: string;
      capacity: number;
      admits: string | null;
      building: string | null;
      beds: number;
    }[]
  >(
    `select unit.name, unit.capacity, unit.admits, unit.building,
            (select count(*)::int from public.accommodation_units as bed
              where bed.parent_id = unit.id) as beds
       from public.accommodation_units as unit
      where unit.property_id = $1::uuid and unit.parent_id is null
      order by unit.name`,
    PROPERTY,
  );

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1, 'import-manager@example.test'), ($2, 'import-second@example.test'),
       ($3, 'import-only@example.test'), ($4, 'import-desk@example.test')
     on conflict (id) do nothing`,
    MANAGER,
    SECOND_MANAGER,
    IMPORTER_ONLY,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Import Run Organization', 'active') on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values ($1, 'active')
     on conflict (organization_id) do update set status = 'active'`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status)
     values ($1, 'front_office', 'active')
     on conflict (organization_id, module_key) do update set status = 'active'`,
    ORG,
  );
  // A role that may import and may not add a room: what makes "an import does
  // only what its uploader could do by hand" a claim that can fail.
  await owner.$executeRawUnsafe(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
     values ($1, 'importer_only', $1, 'Importer only', array['import.run'])
     on conflict do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope)
     values ($1, $2, 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
            ($1, $3, 'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
            ($1, $4, 'importer_only', $1, 'organization_wide'),
            ($1, $5, 'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide')
     on conflict (organization_id, user_id) do update
       set status = 'active', revoked_at = null`,
    ORG,
    MANAGER,
    SECOND_MANAGER,
    IMPORTER_ONLY,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, operating_model)
     values ($1, $2, $3, 'dormitory')`,
    PROPERTY,
    ORG,
    `Import Yurt ${PROPERTY.slice(0, 8)}`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'front_desk', true)`,
    PROPERTY,
    ORG,
  );
});

afterAll(async () => {
  await owner.$disconnect();
  await worker.$disconnect();
  await prisma.$disconnect();
});

describe("a file of rooms", () => {
  let first: string;

  it("IMP-S1-22: an imported room has its beds and is audited to its uploader", async () => {
    first = await staged(
      MANAGER,
      "odalar.csv",
      csv(
        "Blok Zeytin;1;101;4;Evet;Kadın",
        "Blok Zeytin;1;102;2;Hayır;",
        ";;1o3;2;;",
        "Blok Zeytin;2;201;3;;Erkek",
      ),
    );
    const preview = await imports.getImport(MANAGER, first);
    expect(preview?.status).toBe("staged");
    expect(preview?.counts).toMatchObject({ ready: 3, wrong: 1, skipped: 0 });
    expect(
      preview?.rows.find((row) => row.state === "wrong")?.problems,
    ).toEqual([{ column: "room", code: "not_digits" }]);
    expect(await rooms()).toEqual([]);

    await imports.startImport(MANAGER, first);
    expect(await runToTheEnd(MANAGER, first)).toBe(1);

    expect(await rooms()).toEqual([
      {
        name: "101",
        capacity: 4,
        admits: "female",
        building: "Blok Zeytin",
        beds: 4,
      },
      {
        name: "102",
        capacity: 2,
        admits: null,
        building: "Blok Zeytin",
        beds: 0,
      },
      // No word for the bed: a dormitory lets a room by the bed (ADR 0057).
      {
        name: "201",
        capacity: 3,
        admits: "male",
        building: "Blok Zeytin",
        beds: 3,
      },
    ]);
    const done = await imports.getImport(MANAGER, first);
    expect(done?.status).toBe("finished");
    expect(done?.counts).toEqual({
      ready: 0,
      wrong: 1,
      skipped: 0,
      imported: 3,
      refused: 0,
      left: 0,
    });

    const [added] = await owner.$queryRawUnsafe<{ actorId: string }[]>(
      `select actor_id as "actorId" from audit.records
        where action = 'unit.added' and location_id = $1::uuid
        order by occurred_at desc limit 1`,
      PROPERTY,
    );
    expect(added?.actorId).toBe(MANAGER);
    expect(unreported).toEqual([]);
  });

  it("IMP-S1-16: starting and finishing are audited with counts and no cell of the file", async () => {
    const started = await latestRecord(owner, "import.started", first);
    const finished = await latestRecord(owner, "import.finished", first);
    expect(started).toMatchObject({
      locationId: PROPERTY,
      context: { kind: "rooms", fileName: "odalar.csv", ready: 3, wrong: 1 },
    });
    expect(finished).toMatchObject({
      locationId: PROPERTY,
      context: { imported: 3, wrong: 1, ready: 0 },
    });
    expect(JSON.stringify([started, finished])).not.toContain("Zeytin");
  });

  it("IMP-S1-21: the same file a second time has no ready row", async () => {
    const again = await staged(
      MANAGER,
      "odalar.csv",
      csv(
        "Blok Zeytin;1;101;4;Evet;Kadın",
        "Blok Zeytin;1;102;2;Hayır;",
        "Blok Zeytin;2;201;3;;Erkek",
      ),
    );
    expect((await imports.getImport(MANAGER, again))?.counts).toMatchObject({
      ready: 0,
      skipped: 3,
    });
    await expect(imports.startImport(MANAGER, again)).rejects.toBeInstanceOf(
      ImportStateError,
    );
    expect(await rooms()).toHaveLength(3);
    await imports.discardImport(MANAGER, again);
  });

  it("IMP-S1-20: a room the Property already has is skipped and left as it was", async () => {
    const racing = await staged(
      MANAGER,
      "yarış.csv",
      csv(";3;301;6;Evet;", ";3;302;2;Hayır;"),
    );
    // Somebody adds 301 by hand between the preview and the import, sleeping two.
    await accommodation.addUnits(SECOND_MANAGER, {
      propertyId: PROPERTY,
      building: null,
      floor: 3,
      unitType: "room",
      firstNumber: "301",
      count: 1,
      capacity: 2,
      letByTheBed: false,
      admits: null,
    });
    await imports.startImport(MANAGER, racing);
    await runToTheEnd(MANAGER, racing);

    const after = await imports.getImport(MANAGER, racing);
    expect(after?.counts).toMatchObject({
      imported: 1,
      skipped: 1,
      refused: 0,
    });
    expect(after?.rows.find((row) => row.cells.room === "301")).toMatchObject({
      state: "skipped",
      outcome: "already_there",
    });
    expect((await rooms()).find((room) => room.name === "301")).toMatchObject({
      capacity: 2,
      beds: 0,
    });
  });

  it("IMP-S1-05: an importer who may not add rooms adds none through an import", async () => {
    const before = await rooms();
    const theirs = await staged(
      IMPORTER_ONLY,
      "izinsiz.csv",
      csv(";4;401;2;;", ";4;402;2;;"),
    );
    await imports.startImport(IMPORTER_ONLY, theirs);
    await runToTheEnd(IMPORTER_ONLY, theirs);

    const after = await imports.getImport(IMPORTER_ONLY, theirs);
    expect(after?.status).toBe("finished");
    expect(after?.counts).toMatchObject({ imported: 0, refused: 2 });
    expect(after?.rows.map((row) => row.outcome)).toEqual([
      "not_permitted",
      "not_permitted",
    ]);
    expect(await rooms()).toEqual(before);
    expect(unreported).toEqual([]);
  });

  it("IMP-S1-02: a front desk without import.run previews nothing", async () => {
    await expect(
      run.previewRooms(DESK, {
        propertyId: PROPERTY,
        fileName: "resepsiyon.csv",
        bytes: csv(";5;501;2;;"),
      }),
    ).rejects.toBeInstanceOf(ImportRefusedError);
    expect(await imports.mayImport(DESK, PROPERTY)).toBe(false);
    expect(await imports.mayImport(MANAGER, PROPERTY)).toBe(true);
    expect(await imports.listImports(DESK, PROPERTY)).toEqual([]);
  });

  it("IMP-S1-17: a heading nobody recognises is asked about, and the answer is used", async () => {
    const bytes = new TextEncoder().encode("Oda;Kaç kişilik\n601;2\n");
    const asked = await run.previewRooms(MANAGER, {
      propertyId: PROPERTY,
      fileName: "başlık.csv",
      bytes,
    });
    expect(asked).toMatchObject({
      status: "needsMapping",
      missing: ["sleeps"],
      headers: ["Oda", "Kaç kişilik"],
    });
    if (asked.status !== "needsMapping") return;

    const answered = await run.previewRooms(MANAGER, {
      propertyId: PROPERTY,
      fileName: "başlık.csv",
      bytes,
      chosen: { ...asked.mapping, sleeps: 1 },
    });
    expect(answered.status).toBe("staged");
    if (answered.status !== "staged") return;
    expect(
      (await imports.getImport(MANAGER, answered.importId))?.counts.ready,
    ).toBe(1);
    await imports.discardImport(MANAGER, answered.importId);
  });
});

describe("an import in progress", () => {
  const many = Array.from(
    { length: IMPORT_BATCH * 2 + 5 },
    (_, index) => `;7;${7001 + index};2;Hayır;`,
  );
  let long: string;

  it("IMP-S1-11: an import carried on after a pause imports the rest and nothing twice", async () => {
    long = await staged(MANAGER, "uzun.csv", csv(...many));
    await imports.startImport(MANAGER, long);

    // One request's worth, and then the tab is closed.
    expect(await run.importNext(MANAGER, long)).toBe("importing");
    const paused = await imports.getImport(MANAGER, long);
    expect(paused?.counts).toMatchObject({
      imported: IMPORT_BATCH,
      ready: IMPORT_BATCH + 5,
    });

    expect(await runToTheEnd(MANAGER, long)).toBe(2);
    const done = await imports.getImport(MANAGER, long);
    expect(done?.counts).toMatchObject({
      imported: many.length,
      ready: 0,
      skipped: 0,
      refused: 0,
    });
    expect(
      (await rooms()).filter((room) => room.name.startsWith("70")),
    ).toHaveLength(many.length);
    // Asked once more after the end: nothing is imported and nothing breaks.
    expect(await run.importNext(MANAGER, long)).toBe("finished");
  }, 60_000);

  it("IMP-S1-07: a second import does not start while one is running, and IMP-S1-12: anybody who imports there may stop it", async () => {
    const running = await staged(
      MANAGER,
      "ilk.csv",
      csv(";8;801;2;;", ";8;802;2;;"),
    );
    const waiting = await staged(
      SECOND_MANAGER,
      "ikinci.csv",
      csv(";8;811;2;;"),
    );
    await imports.startImport(MANAGER, running);
    await expect(
      imports.startImport(SECOND_MANAGER, waiting),
    ).rejects.toBeInstanceOf(ImportAlreadyRunningError);

    // The second manager reads the import and none of its rows (IMP-S1-04),
    // cannot carry it on (IMP-S1-10), and may stop it.
    const seen = await imports.getImport(SECOND_MANAGER, running);
    expect(seen).toMatchObject({ mine: false, status: "importing", rows: [] });
    await expect(
      run.importNext(SECOND_MANAGER, running),
    ).rejects.toBeInstanceOf(ImportRefusedError);
    await imports.stopImport(SECOND_MANAGER, running);

    const stopped = await imports.getImport(MANAGER, running);
    expect(stopped?.status).toBe("finished");
    expect(stopped?.counts).toMatchObject({ imported: 0, left: 2 });
    expect(await latestRecord(owner, "import.stopped", running)).toMatchObject({
      locationId: PROPERTY,
      context: { left: 2 },
    });
    expect((await rooms()).some((room) => room.name === "801")).toBe(false);

    await imports.startImport(SECOND_MANAGER, waiting);
    await runToTheEnd(SECOND_MANAGER, waiting);
    expect((await rooms()).some((room) => room.name === "811")).toBe(true);
  });

  it("IMP-S1-28: past imports are listed newest first, each with its uploader and counts", async () => {
    const list = await imports.listImports(MANAGER, PROPERTY);
    expect(list.length).toBeGreaterThan(5);
    expect(list[0]).toMatchObject({
      fileName: "ikinci.csv",
      mine: false,
      status: "finished",
    });
    expect(list[0]?.uploaderEmail).toBe("import-second@example.test");
    expect(list.map((item) => item.createdAt.getTime())).toEqual(
      [...list].map((item) => item.createdAt.getTime()).sort((a, b) => b - a),
    );
  });

  it("IMP-S1-15: the worker forgets the rows after seven days and the counts stay", async () => {
    // Eight days pass. The stamp trigger is off inside this one transaction,
    // because nothing but time is meant to age an import.
    await owner.$transaction([
      owner.$executeRawUnsafe(
        `alter table public.imports disable trigger imports_move_forward`,
      ),
      owner.$executeRawUnsafe(
        `update public.imports set touched_at = now() - interval '8 days' where id = $1::uuid`,
        long,
      ),
      owner.$executeRawUnsafe(
        `alter table public.imports enable trigger imports_move_forward`,
      ),
    ]);

    const report = await sweeper.sweep();
    expect(report.failures).toEqual([]);
    expect(report.forgotten).toBeGreaterThanOrEqual(1);

    const forgotten = await imports.getImport(MANAGER, long);
    expect(forgotten).toMatchObject({
      rowsForgotten: true,
      rows: [],
      status: "finished",
    });
    expect(forgotten?.counts.imported).toBe(many.length);
    // And nothing younger was touched.
    const young = (await imports.listImports(MANAGER, PROPERTY)).filter(
      (item) => item.id !== long,
    );
    expect(young.every((item) => !item.rowsForgotten)).toBe(true);
  });
});

describe("a file of people", () => {
  const property = randomUUID();
  let today: string;
  const unit: Record<string, string> = {};
  // Guests are the Organization's and outlive a run: each run its own emails.
  const zeynep = `zeynep.${property.slice(0, 8)}@example.test`;
  const burak = `burak.${property.slice(0, 8)}@example.test`;

  /** The Property's today moved by `days`, as a person types it. */
  const typed = (days: number) => {
    const [year, month, day] = shifted(days).split("-");
    return `${day}.${month}.${year}`;
  };
  const shifted = (days: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const people = (...lines: string[]) =>
    new TextEncoder().encode(
      [
        "Ad Soyad;E-posta;Cinsiyet;Kimlik No;Oda No;Yatak;Giriş tarihi;Çıkış tarihi;Konaklama türü",
        ...lines,
      ].join("\n"),
    );

  async function stagedPeople(
    userId: string,
    bytes: Uint8Array,
    runner = run,
    at = property,
  ): Promise<string> {
    const preview = await runner.previewPeople(userId, {
      propertyId: at,
      fileName: "kisiler.csv",
      bytes,
    });
    if (preview.status !== "staged")
      throw new Error(`not staged: ${preview.status}`);
    return preview.importId;
  }

  async function imported(
    userId: string,
    bytes: Uint8Array,
    runner = run,
    at = property,
  ): Promise<string> {
    const importId = await stagedPeople(userId, bytes, runner, at);
    await imports.startImport(userId, importId);
    while ((await runner.importNext(userId, importId)) === "importing");
    return importId;
  }

  const bookingsOn = (unitId: string) =>
    owner.$queryRawUnsafe<
      {
        id: string;
        guestId: string;
        stayType: string;
        startsOn: string;
        endsOn: string | null;
        nightlyRateMinor: number | null;
        stays: number;
      }[]
    >(
      `select reservation.id, reservation.guest_id as "guestId",
              reservation.stay_type as "stayType",
              to_char(reservation.starts_on, 'YYYY-MM-DD') as "startsOn",
              to_char(reservation.ends_on, 'YYYY-MM-DD') as "endsOn",
              reservation.nightly_rate_minor::int as "nightlyRateMinor",
              (select count(*)::int from public.stays as stay
                where stay.reservation_id = reservation.id
                  and stay.status = 'in_house') as "stays"
         from public.reservations as reservation
        where reservation.accommodation_unit_id = $1::uuid
        order by reservation.starts_on`,
      unitId,
    );

  beforeAll(async () => {
    await owner.$executeRawUnsafe(
      `insert into public.properties (id, organization_id, name, operating_model)
       values ($1, $2, $3, 'dormitory')`,
      property,
      ORG,
      `Import People ${property.slice(0, 8)}`,
    );
    await owner.$executeRawUnsafe(
      `insert into public.property_capabilities
         (property_id, organization_id, capability_key, enabled)
       values ($1, $2, 'front_desk', true)`,
      property,
      ORG,
    );
    // A room let whole has a price; a bed has none (IMP-S2-08).
    await owner.$executeRawUnsafe(
      `insert into public.property_rates
         (organization_id, property_id, unit_type, amount_minor)
       values ($1, $2, 'room', 150000)`,
      ORG,
      property,
    );
    // The rooms come in the way a dormitory brings them: by the rooms import.
    const preview = await run.previewRooms(MANAGER, {
      propertyId: property,
      fileName: "odalar.csv",
      bytes: csv(
        ";1;101;2;Evet;Kadın",
        ";1;103;1;Evet;Kadın",
        ...[102, 104, 105, 106, 107, 108, 109, 110].map(
          (room) => `;1;${room};2;Hayır;`,
        ),
      ),
    });
    if (preview.status !== "staged") throw new Error(preview.status);
    await imports.startImport(MANAGER, preview.importId);
    await runToTheEnd(MANAGER, preview.importId);
    for (const row of await reservations.listBookableUnits(MANAGER, property)) {
      unit[row.roomName ? `${row.roomName}/${row.unitName}` : row.unitName] =
        row.unitId;
    }
    const [day] = await owner.$queryRawUnsafe<{ today: string }[]>(
      `select to_char(app.property_today($1::uuid), 'YYYY-MM-DD') as today`,
      property,
    );
    today = day!.today;
  });

  it("IMP-S2-01: a person row books the bed through the booking command", async () => {
    const importId = await imported(
      MANAGER,
      people(
        `Elif Yılmaz;;Kadın;10000000146;101;A;${typed(1)};`,
        `Ali Demir;;Erkek;;101;B;${typed(1)};`,
      ),
    );
    const detail = await imports.getImport(MANAGER, importId);
    expect(detail?.counts).toMatchObject({ imported: 1, wrong: 1 });
    const [booking] = await bookingsOn(unit["101/A"]!);
    expect(booking).toMatchObject({
      stayType: "resident",
      startsOn: shifted(1),
      endsOn: null,
      stays: 0,
    });
    expect(
      await owner.$queryRawUnsafe(
        `select result_id as "resultId" from public.import_rows
          where import_id = $1::uuid and state = 'imported'`,
        importId,
      ),
    ).toEqual([{ resultId: booking?.id }]);
    const [particulars] = await owner.$queryRawUnsafe<
      { documentType: string; documentLastFour: string }[]
    >(
      `select document_type as "documentType",
              document_last_four as "documentLastFour"
         from public.guest_particulars where guest_id = $1::uuid`,
      booking!.guestId,
    );
    expect(particulars).toEqual({
      documentType: "tc_kimlik",
      documentLastFour: "0146",
    });
    expect(unreported).toEqual([]);
  });

  it("IMP-S2-04: a person the room does not admit is a wrong row", async () => {
    const importId = await stagedPeople(
      MANAGER,
      people(`Ali Demir;;Erkek;;101;B;${typed(1)};`),
    );
    const detail = await imports.getImport(MANAGER, importId);
    expect(detail?.rows[0]?.problems).toEqual([
      { column: "gender", code: "not_admitted" },
    ]);
    await imports.discardImport(MANAGER, importId);
    expect(await bookingsOn(unit["101/B"]!)).toEqual([]);
  });

  it("IMP-S2-08: a bed is booked at its quoted price, and an unpriced one unpriced", async () => {
    await imported(
      MANAGER,
      people(
        `Ayşe Kaya;;;;102;;${typed(2)};${typed(9)};Misafir`,
        `Merve Ak;;Kadın;;101;B;${typed(2)};`,
      ),
    );
    expect((await bookingsOn(unit["102"]!))[0]?.nightlyRateMinor).toBe(150000);
    expect((await bookingsOn(unit["101/B"]!))[0]?.nightlyRateMinor).toBeNull();

    // A quote that is no longer the price is refused by the stamp, not booked.
    const stale = runWith({
      reservations: {
        ...reservations,
        listBookableUnits: async (userId, propertyId) =>
          (await reservations.listBookableUnits(userId, propertyId)).map(
            (one) => ({
              ...one,
              nightlyRateMinor:
                one.nightlyRateMinor === null ? null : one.nightlyRateMinor + 1,
            }),
          ),
      },
    });
    const importId = await imported(
      MANAGER,
      people(`Can Er;;;;104;;${typed(2)};${typed(5)};Misafir`),
      stale,
    );
    expect((await imports.getImport(MANAGER, importId))?.rows[0]).toMatchObject(
      { state: "refused", outcome: "price_changed" },
    );
    expect(await bookingsOn(unit["104"]!)).toEqual([]);
  });

  it("IMP-S2-03: a bed taken since the preview refuses its row and no other", async () => {
    const importId = await stagedPeople(
      MANAGER,
      people(
        `Zehra Su;;Kadın;;103;A;${typed(3)};`,
        `Deniz Ay;;;;105;;${typed(3)};`,
      ),
    );
    expect((await imports.getImport(MANAGER, importId))?.counts).toMatchObject({
      ready: 2,
    });
    await reservations.createReservation(MANAGER, {
      propertyId: property,
      accommodationUnitId: unit["103/A"]!,
      guestName: "Somebody Else",
      guestEmail: null,
      guestPhone: null,
      guestGender: "female",
      stayType: "resident",
      startsOn: shifted(5),
      endsOn: null,
      quotedRateMinor: null,
      quotedCurrency: null,
    });

    await imports.startImport(MANAGER, importId);
    while ((await run.importNext(MANAGER, importId)) === "importing");
    const detail = await imports.getImport(MANAGER, importId);
    expect(detail?.counts).toMatchObject({ imported: 1, refused: 1 });
    expect(detail?.rows.find((row) => row.state === "refused")?.outcome).toBe(
      "bed_taken",
    );
    expect(await bookingsOn(unit["103/A"]!)).toHaveLength(1);
    expect(await bookingsOn(unit["105"]!)).toHaveLength(1);
  });

  it("IMP-S2-05: a row begun before the Property's today is booked from today and checked in, and a later one is not", async () => {
    const importId = await imported(
      MANAGER,
      people(
        `Selin Yurt;;;;107;;${typed(-80)};${typed(200)}`,
        `Ece Gün;;;;108;;${typed(10)};`,
      ),
    );
    expect(await bookingsOn(unit["107"]!)).toEqual([
      expect.objectContaining({
        startsOn: today,
        endsOn: shifted(200),
        stays: 1,
      }),
    ]);
    expect(await bookingsOn(unit["108"]!)).toEqual([
      expect.objectContaining({ startsOn: shifted(10), stays: 0 }),
    ]);
    // The first night the file gave stays in the import's own rows.
    const rows = (await imports.getImport(MANAGER, importId))?.rows;
    expect(rows?.[0]?.cells.firstNight).toBe(typed(-80));
    expect(unreported).toEqual([]);
  });

  it("IMP-S2-02: a person on file is matched by exact email and not edited", async () => {
    const first = await reservations.createReservation(MANAGER, {
      propertyId: property,
      accommodationUnitId: unit["109"]!,
      guestName: "Zeynep Kaya",
      guestEmail: zeynep,
      guestPhone: "0500 000 00 00",
      stayType: "resident",
      startsOn: shifted(30),
      endsOn: shifted(60),
      quotedRateMinor: null,
      quotedCurrency: null,
    });
    await imported(MANAGER, people(`Zeynep K.;${zeynep};;;110;;${typed(4)};`));
    const [booking] = await bookingsOn(unit["110"]!);
    expect(booking?.guestId).toBe(first.guestId);
    expect(
      await owner.$queryRawUnsafe(
        `select full_name as "fullName", phone from public.guests
          where id = $1::uuid`,
        first.guestId,
      ),
    ).toEqual([{ fullName: "Zeynep Kaya", phone: "0500 000 00 00" }]);
  });

  it("IMP-S2-07: an importer who may not take bookings books nobody and records no particulars", async () => {
    const importId = await imported(
      IMPORTER_ONLY,
      people(`Burak Tan;${burak};;10000000146;106;;${typed(1)};`),
    );
    const detail = await imports.getImport(IMPORTER_ONLY, importId);
    expect(detail?.rows[0]).toMatchObject({
      state: "refused",
      outcome: "not_permitted",
    });
    expect(await bookingsOn(unit["106"]!)).toEqual([]);
    expect(
      await owner.$queryRawUnsafe(
        `select count(*)::int as "count" from public.guests
          where organization_id = $1::uuid
            and email = $2`,
        ORG,
        burak,
      ),
    ).toEqual([{ count: 0 }]);
  });

  describe("with money owed and still to pay", () => {
    const billing = randomUUID();
    const IMPORT_DESK = "a6600001-0000-4000-8000-000000000005";
    const IMPORT_BOOKER = "a6600001-0000-4000-8000-000000000006";
    const room: Record<string, string> = {};
    const money = (...lines: string[]) =>
      new TextEncoder().encode(
        [
          "Ad Soyad;Oda No;Giriş tarihi;Çıkış tarihi;Konaklama türü;Kalan ödeme;Taksit sayısı;İlk taksit tarihi;Devreden borç",
          ...lines,
        ].join("\n"),
      );

    const planOn = (unitId: string) =>
      owner.$queryRawUnsafe<
        { currency: string; dueOn: string; amountMinor: number }[]
      >(
        `select trim(plan.currency) as "currency",
                to_char(instalment.due_on, 'YYYY-MM-DD') as "dueOn",
                instalment.amount_minor::int as "amountMinor"
           from public.payment_plans as plan
           join public.reservations as reservation
             on reservation.id = plan.reservation_id
           join public.plan_instalments as instalment
             on instalment.plan_id = plan.id
            and instalment.withdrawn_at is null
          where reservation.accommodation_unit_id = $1::uuid
          order by instalment.due_on`,
        unitId,
      );
    const linesOn = (unitId: string) =>
      owner.$queryRawUnsafe<
        {
          lineType: string;
          description: string;
          amountMinor: number;
          currency: string;
        }[]
      >(
        `select line.line_type as "lineType", line.description,
                line.amount_minor::int as "amountMinor",
                trim(folio.currency) as "currency"
           from public.folio_lines as line
           join public.folios as folio on folio.id = line.folio_id
           join public.stays as stay on stay.id = folio.stay_id
          where stay.accommodation_unit_id = $1::uuid
          order by line.posted_at`,
        unitId,
      );

    beforeAll(async () => {
      await owner.$executeRawUnsafe(
        `insert into public.entitlements (organization_id, module_key, status)
         values ($1, 'billing_folios', 'active')
         on conflict (organization_id, module_key) do update set status = 'active'`,
        ORG,
      );
      await owner.$executeRawUnsafe(
        `insert into public.properties (id, organization_id, name, operating_model)
         values ($1, $2, $3, 'dormitory')`,
        billing,
        ORG,
        `Import Money ${billing.slice(0, 8)}`,
      );
      await owner.$executeRawUnsafe(
        `insert into public.property_capabilities
           (property_id, organization_id, capability_key, enabled)
         values ($1, $2, 'front_desk', true), ($1, $2, 'finance', true)`,
        billing,
        ORG,
      );
      // Two roles that may import and book and fall short of what a person
      // who already lives here needs: one may not post a charge, one may not
      // check in either (IMP-S3-07).
      await owner.$executeRawUnsafe(
        `insert into public.users (id, email) values
           ($1, 'import-desk-money@example.test'),
           ($2, 'import-booker-money@example.test')
         on conflict (id) do nothing`,
        IMPORT_DESK,
        IMPORT_BOOKER,
      );
      await owner.$executeRawUnsafe(
        `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
         values ($1, 'import_desk', $1, 'Import desk',
                 array['import.run', 'front_desk.book', 'front_desk.check_in']),
                ($1, 'import_booker', $1, 'Import booker',
                 array['import.run', 'front_desk.book'])
         on conflict do nothing`,
        ORG,
      );
      await owner.$executeRawUnsafe(
        `insert into public.organization_memberships
           (organization_id, user_id, role, role_scope_id, access_scope)
         values ($1, $2, 'import_desk', $1, 'organization_wide'),
                ($1, $3, 'import_booker', $1, 'organization_wide')
         on conflict (organization_id, user_id) do update
           set status = 'active', revoked_at = null`,
        ORG,
        IMPORT_DESK,
        IMPORT_BOOKER,
      );
      const rooms = await run.previewRooms(MANAGER, {
        propertyId: billing,
        fileName: "odalar.csv",
        bytes: csv(
          ...[201, 202, 203, 204, 205].map((number) => `;2;${number};1;Hayır;`),
        ),
      });
      if (rooms.status !== "staged") throw new Error(rooms.status);
      await imports.startImport(MANAGER, rooms.importId);
      await runToTheEnd(MANAGER, rooms.importId);
      // And one more where nothing is kept, which the earlier rows left free.
      const unbilled = await run.previewRooms(MANAGER, {
        propertyId: property,
        fileName: "odalar.csv",
        bytes: csv(";1;111;1;Hayır;"),
      });
      if (unbilled.status !== "staged") throw new Error(unbilled.status);
      await imports.startImport(MANAGER, unbilled.importId);
      await runToTheEnd(MANAGER, unbilled.importId);
      for (const at of [billing, property]) {
        for (const row of await reservations.listBookableUnits(MANAGER, at)) {
          room[`${at === billing ? "" : "unbilled/"}${row.unitName}`] =
            row.unitId;
        }
      }
    });

    it("IMP-S3-01: an imported plan has no instalment before the Property's today", async () => {
      const importId = await imported(
        MANAGER,
        money(`Selin Ak;201;${typed(-40)};${typed(150)};;30.000,00;;;`),
        run,
        billing,
      );
      expect(
        (await imports.getImport(MANAGER, importId))?.counts,
      ).toMatchObject({ imported: 1 });
      const plan = await planOn(room["201"]!);
      // The day of the month they moved in, not the day of the import.
      expect(plan[0]?.dueOn).toBe(nextMonthlyDay(shifted(-40), today));
      expect(
        plan.every(
          (instalment) =>
            instalment.dueOn >= today && instalment.dueOn < shifted(150),
        ),
      ).toBe(true);
      expect(
        plan.reduce((sum, instalment) => sum + instalment.amountMinor, 0),
      ).toBe(3_000_000);
      expect(new Set(plan.map((instalment) => instalment.currency))).toEqual(
        new Set(["TRY"]),
      );
      expect((await bookingsOn(room["201"]!))[0]?.stays).toBe(1);
      expect(unreported).toEqual([]);
    });

    it("IMP-S3-02: a balance owed is one carried-over line on the Folio", async () => {
      await imported(
        MANAGER,
        money(`Ece Su;202;${typed(-40)};${typed(150)};;30.000,00;;;4.500,00`),
        run,
        billing,
      );
      const carried = [
        {
          lineType: "charge",
          description: "Balance carried over",
          amountMinor: 450_000,
          currency: "TRY",
        },
      ];
      expect(await linesOn(room["202"]!)).toEqual(carried);
      // The worker's pass on the day of the import charges nothing on top.
      await poster.postDueInstalments();
      expect(await linesOn(room["202"]!)).toEqual(carried);
      expect(unreported).toEqual([]);
    });

    it("IMP-S3-02: on the day of the month they moved in, that month's instalment is charged and nothing more", async () => {
      // A year ago to the day, so this month's instalment falls due today.
      // On a 29 February a year back has no such day, and this says so.
      const movedIn = addMonths(today, -12);
      expect(nextMonthlyDay(movedIn, today), "no anniversary today").toBe(
        today,
      );
      await imported(
        MANAGER,
        money(
          `Deniz Er;203;${typed(-nightsBetween(movedIn, today))};${typed(150)};;30.000,00;;;4.500,00`,
        ),
        run,
        billing,
      );
      const plan = await planOn(room["203"]!);
      expect(plan[0]?.dueOn).toBe(today);

      await poster.postDueInstalments();
      const lines = await linesOn(room["203"]!);
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({
        description: "Balance carried over",
        amountMinor: 450_000,
      });
      expect(lines[1]).toMatchObject({
        amountMinor: plan[0]!.amountMinor,
        currency: "TRY",
      });
      // What was charged is the balance and this month's share, no more.
      expect(lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(
        450_000 + plan[0]!.amountMinor,
      );
      expect(unreported).toEqual([]);
    });

    it("IMP-S3-05: a schedule that fitted at the preview and no longer fits is refused at the import", async () => {
      // Previewed with the first instalment due today, and imported once the
      // Property's day has moved on: the import judges it against its own day.
      const staged = await stagedPeople(
        MANAGER,
        money(
          `Cem Ok;205;${typed(-40)};${typed(150)};;30.000,00;3;${typed(0)};`,
        ),
        run,
        billing,
      );
      expect((await imports.getImport(MANAGER, staged))?.counts).toMatchObject({
        ready: 1,
      });
      const tomorrow = runWith({
        imports: {
          ...imports,
          propertyDay: async (userId, propertyId) => {
            const day = await imports.propertyDay(userId, propertyId);
            return day && { ...day, today: shifted(1) };
          },
        },
      });
      await imports.startImport(MANAGER, staged);
      await runToTheEnd(MANAGER, staged, tomorrow);
      expect((await imports.getImport(MANAGER, staged))?.rows[0]).toMatchObject(
        { state: "refused", outcome: "first_due_before_today" },
      );
      expect(await bookingsOn(room["205"]!)).toEqual([]);
    });

    it("IMP-S3-07: a person whose balance is refused is not booked and the row names the permission", async () => {
      const row = `Nur Ay;204;${typed(-40)};${typed(150)};;;;;4.500,00`;
      const refused = await imported(IMPORT_DESK, money(row), run, billing);
      expect(
        (await imports.getImport(IMPORT_DESK, refused))?.rows[0],
      ).toMatchObject({ state: "refused", outcome: "balance_not_permitted" });
      expect(await bookingsOn(room["204"]!)).toEqual([]);

      // Slice 2 left a booking behind a check-in it could not make; now the
      // booking goes with it.
      const unchecked = await imported(
        IMPORT_BOOKER,
        money(`Nur Ay;204;${typed(-40)};${typed(150)};;;;;`),
        run,
        billing,
      );
      expect(
        (await imports.getImport(IMPORT_BOOKER, unchecked))?.rows[0],
      ).toMatchObject({ state: "refused", outcome: "check_in_not_permitted" });
      expect(await bookingsOn(room["204"]!)).toEqual([]);

      // Put right, the same file imports.
      await imported(MANAGER, money(row), run, billing);
      expect(await linesOn(room["204"]!)).toHaveLength(1);
      expect(unreported).toEqual([]);
    });

    it("IMP-S3-07: a plan at a Property that keeps no Folios books nobody", async () => {
      const row = `Kerem Ak;111;${typed(1)};${typed(100)};;9000;;;`;
      // Said at the preview, where the booking dialog offers no plan either.
      const previewed = await stagedPeople(MANAGER, money(row));
      expect(
        (await imports.getImport(MANAGER, previewed))?.rows[0]?.problems,
      ).toEqual([{ column: "planTotal", code: "no_billing" }]);
      await imports.discardImport(MANAGER, previewed);

      // And refused at the import when the offer was stale: the plan's own
      // function decides, not the preview.
      const staleOffer = runWith({
        paymentPlans: {
          ...paymentPlans,
          planOffer: async () => ({ currency: "TRY" }),
        },
      });
      const importId = await imported(MANAGER, money(row), staleOffer);
      expect(
        (await imports.getImport(MANAGER, importId))?.rows[0],
      ).toMatchObject({ state: "refused", outcome: "no_billing" });
      expect(await bookingsOn(room["unbilled/111"]!)).toEqual([]);

      // A balance alone has no plan to refuse it: the check-in opens no Folio
      // to carry it, and the row is refused for that.
      const balanceOnly = await imported(
        MANAGER,
        money(`Kerem Ak;111;${typed(-40)};${typed(100)};;;;;500`),
        staleOffer,
      );
      expect(
        (await imports.getImport(MANAGER, balanceOnly))?.rows[0],
      ).toMatchObject({ state: "refused", outcome: "no_billing" });
      expect(await bookingsOn(room["unbilled/111"]!)).toEqual([]);
    });
  });
});

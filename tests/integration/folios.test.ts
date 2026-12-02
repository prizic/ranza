/**
 * The first money in the product, against a real database.
 *
 * The pgTAP suite proves the policies, the grants and the triggers. This
 * proves the module in front of them: that posting a charge is one transaction
 * rather than two writes that usually both land, that the balance is the sum
 * of the lines rather than a number this process carried, and that a Folio
 * opens at check-in only where the Property actually does billing.
 *
 * Every assertion here was checked by breaking what it asserts. Moving the
 * audit record out of the transaction turns "nothing is left half-done" green
 * for a line with no record, which is the failure it exists to catch.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createAuditModule } from "../../packages/platform/audit/src";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import {
  createFoliosModule,
  FolioAmountError,
  FolioWriteError,
  FOLIO_CAPABILITY,
  postChargeWithin,
} from "../../packages/ranza/folios/src";
import {
  BalanceReasonError,
  CheckOutError,
  createReservationsModule,
  FolioChangedError,
  FRONT_DESK_CAPABILITY,
} from "../../packages/ranza/reservations/src";
import { forgetStayHistory } from "./stay-history";

const ORG = "d5000002-0000-4000-8000-000000000001";
const OTHER_ORG = "d5000002-0000-4000-8000-000000000002";
/** Trades in lira, does billing. */
const PROPERTY = "d5000003-0000-4000-8000-000000000001";
/** Same Organization, reachable, and deliberately never enables `finance`. */
const UNBILLED = "d5000003-0000-4000-8000-000000000002";
/** Another Organization entirely, trading in dirhams. */
const OTHER_PROPERTY = "d5000003-0000-4000-8000-000000000003";
/**
 * Same Organization, does billing, and is not assigned to ASSIGNED — the
 * Property an assigned-properties reader must not reach (FO-S7-09).
 */
const SECOND_BILLED = "d5000003-0000-4000-8000-000000000004";
const MEMBER = "d5000001-0000-4000-8000-000000000001";
const OUTSIDER = "d5000001-0000-4000-8000-000000000002";
/** The shipped Finance role, assigned to PROPERTY and nothing else. */
const ASSIGNED = "d5000001-0000-4000-8000-000000000003";
/** The shipped Front desk role: opens a Folio at check-in, posts nothing. */
const DESK = "d5000001-0000-4000-8000-000000000004";

/** One Unit per test, so no two of them contend for the exclusion constraint. */
const UNITS = Array.from(
  { length: 13 },
  (_, index) => `d5000004-0000-4000-8000-0000000000${String(index + 10)}`,
);
const UNBILLED_UNIT = "d5000004-0000-4000-8000-000000000099";
const SECOND_BILLED_UNIT = "d5000004-0000-4000-8000-000000000097";
const OTHER_UNIT = "d5000004-0000-4000-8000-000000000098";

// The tenant query path exactly as the host composes it: ranza_app, which is
// not an owner and has no BYPASSRLS. Pointing this at DIRECT_URL would make
// every assertion below pass for the wrong reason.
const prisma = createPrismaClient(process.env.DATABASE_URL!);
const folios = createFoliosModule({ db: prisma });
const reservations = createReservationsModule({ db: prisma });
const audit = createAuditModule({ db: prisma });

const owner = createPrismaClient(process.env.DIRECT_URL!);

/**
 * The same module, given a client whose second statement in a transaction
 * fails.
 *
 * `withOrganizationContext` publishes the acting user with
 * `$executeRawUnsafe`, so the counted statements are the module's own: the
 * first is the write, the second is the audit record. Failing the second is
 * the half-done state two transactions would leave behind and one cannot, and
 * there is no input that produces it — which is why it is injected through the
 * seam ADR 0006 already requires, rather than contrived out of a bad argument.
 */
const interrupted = createFoliosModule({
  db: {
    $transaction: <T>(run: (tx: unknown) => Promise<T>) =>
      prisma.$transaction((tx) => {
        let statements = 0;
        return run({
          $executeRawUnsafe: (...args: unknown[]) =>
            (
              tx as never as Record<string, (...a: unknown[]) => unknown>
            ).$executeRawUnsafe(...args),
          $queryRawUnsafe: (...args: unknown[]) =>
            (
              tx as never as Record<string, (...a: unknown[]) => unknown>
            ).$queryRawUnsafe(...args),
          $queryRaw: (...args: unknown[]) => {
            statements += 1;
            if (statements > 1) {
              throw new Error("interrupted after the first write");
            }
            return (
              tx as never as Record<string, (...a: unknown[]) => unknown>
            ).$queryRaw(...args);
          },
        });
      }),
  } as never,
});

async function seed() {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1,'folio-member@example.test'), ($2,'folio-outsider@example.test'),
       ($3,'folio-assigned@example.test'), ($4,'folio-desk@example.test')
     on conflict (id) do nothing`,
    MEMBER,
    OUTSIDER,
    ASSIGNED,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status) values
       ($1,'Folio Organization','active'), ($2,'Folio Other','active')
     on conflict (id) do nothing`,
    ORG,
    OTHER_ORG,
  );
  // Two currencies on purpose: the Folio copies the Property's, and a test
  // that only ever saw one would not notice if it copied a constant instead.
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency) values
       ($1,$4,'Folio Property','Europe/Istanbul','TRY'),
       ($2,$4,'Folio Unbilled Property','Europe/Istanbul','TRY'),
       ($3,$5,'Folio Other Property','Asia/Dubai','AED'),
       ($6,$4,'Folio Second Billed Property','Europe/Istanbul','TRY')
     on conflict (id) do nothing`,
    PROPERTY,
    UNBILLED,
    OTHER_PROPERTY,
    ORG,
    OTHER_ORG,
    SECOND_BILLED,
  );

  const units = UNITS.map(
    (id, index) =>
      `('${id}'::uuid,'${PROPERTY}'::uuid,'${ORG}'::uuid,'FO-${100 + index}','room',2)`,
  ).join(",");
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ${units},
       ('${UNBILLED_UNIT}'::uuid,'${UNBILLED}'::uuid,'${ORG}'::uuid,'UB-101','room',2),
       ('${OTHER_UNIT}'::uuid,'${OTHER_PROPERTY}'::uuid,'${OTHER_ORG}'::uuid,'OT-101','suite',4),
       ('${SECOND_BILLED_UNIT}'::uuid,'${SECOND_BILLED}'::uuid,'${ORG}'::uuid,'SB-101','room',2)
     on conflict (id) do nothing`,
  );

  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status) values
       ($1,'active'), ($2,'active')
     on conflict (organization_id) do nothing`,
    ORG,
    OTHER_ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status) values
       ($1,$3,'active'), ($1,$4,'active'), ($2,$3,'active'), ($2,$4,'active')
     on conflict (organization_id, module_key) do nothing`,
    ORG,
    OTHER_ORG,
    FRONT_DESK_CAPABILITY.moduleKey,
    FOLIO_CAPABILITY.moduleKey,
  );
  // Every Property works a front desk. Only two of the three do billing, and
  // UNBILLED is the one that does not — which is what makes "a check-in still
  // works there" an assertion rather than a hope.
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled) values
       ($1,$4,$6,true), ($2,$4,$6,true), ($3,$5,$6,true), ($8,$4,$6,true),
       ($1,$4,$7,true), ($3,$5,$7,true), ($8,$4,$7,true)
     on conflict (property_id, capability_key) do nothing`,
    PROPERTY,
    UNBILLED,
    OTHER_PROPERTY,
    ORG,
    OTHER_ORG,
    FRONT_DESK_CAPABILITY.capabilityKey,
    FOLIO_CAPABILITY.capabilityKey,
    SECOND_BILLED,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope) values
       ($1,$2,'manager','organization_wide'), ($3,$4,'manager','organization_wide'),
       ($1,$5,'finance','assigned_properties'), ($1,$6,'front_desk','organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    ORG,
    MEMBER,
    OTHER_ORG,
    OUTSIDER,
    ASSIGNED,
    DESK,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_assignments (property_id, organization_id, user_id)
     values ($1, $2, $3) on conflict do nothing`,
    PROPERTY,
    ORG,
    ASSIGNED,
  );
}

/**
 * A Reservation arriving today, checked in, with whatever Folio came with it.
 *
 * The date is computed by the database in the Property's timezone rather than
 * in this process, because that is what the arrivals query compares against. A
 * fixture built from the runner's clock would pass in Istanbul and fail in CI.
 */
async function checkInAt(
  propertyId: string,
  organizationId: string,
  unitId: string,
  guestName: string,
  actor = MEMBER,
): Promise<{ reservationId: string; stayId: string; folioId: string | null }> {
  const reservationId = randomUUID();
  await owner.$executeRawUnsafe(
    `with guest as (
     -- The Guest is created with the Reservation, because a Reservation
     -- cannot exist without one. Its own row rather than a string, which is
     -- what ADR 0024 changed; the helpers' signatures are unchanged because a
     -- fixture still only cares about the name. (No backticks in this comment:
     -- the statement is a JS template literal.)
       insert into public.guests (organization_id, full_name)
       values ($2::uuid, $5)
       returning id
     )
     insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id,
        guest_id, stay_type, status, starts_on, ends_on)
     select $1::uuid, $2::uuid, $3::uuid, $4::uuid, guest.id, 'guest', 'confirmed',
            app.property_today(property.id),
            app.property_today(property.id) + 3
     from public.properties as property, guest
     where property.id = $3::uuid`,
    reservationId,
    organizationId,
    propertyId,
    unitId,
    guestName,
  );
  return reservations.checkIn(actor, reservationId);
}

/** A Folio to work on, with its id proven non-null so tests can use it. */
async function folioAt(unitId: string, guestName: string): Promise<string> {
  const { folioId } = await checkInAt(PROPERTY, ORG, unitId, guestName);
  expect(folioId).not.toBeNull();
  return folioId!;
}

/**
 * The Guest leaves — Stay departed, booking checked out, in one transaction so
 * the two agree at commit. A Folio stays open while its Guest is in house
 * (FO-S5-01, ADR 0038), so a test that closes one sends its Guest home first.
 */
async function hasLeft(folioId: string): Promise<void> {
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `update public.reservations set status = 'checked_out'
        where id = (select stay.reservation_id from public.stays as stay
                      join public.folios as folio on folio.stay_id = stay.id
                     where folio.id = $1::uuid)
          and status = 'checked_in'`,
      folioId,
    );
    await tx.$executeRawUnsafe(
      `update public.stays set status = 'departed',
              ends_on = app.property_today(property_id)
        where id = (select stay_id from public.folios where id = $1::uuid)`,
      folioId,
    );
  });
}

beforeAll(async () => {
  await seed();
});

afterAll(async () => {
  // The lines are the problem, and deliberately so. Nothing can remove one:
  // not the runtime role, and not this connection either, because the
  // append-only trigger fires for every role. Dropping it to clean up is
  // possible only because this holds the owner connection and may run DDL,
  // which is exactly the caveat the migration names — nothing in a database
  // survives a determined administrator, and that is not what the trigger
  // defends against. It defends against an ordinary statement.
  await owner.$executeRawUnsafe(
    `alter table public.folio_lines disable trigger folio_lines_append_only`,
  );
  // A close is append-only by trigger, and the one the Finance list's test
  // writes was written with triggers off; it goes the same way.
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`set local session_replication_role = replica`);
    await tx.$executeRawUnsafe(
      `delete from public.business_day_closes where organization_id in ('${ORG}','${OTHER_ORG}')`,
    );
  });
  await forgetStayHistory(owner, [ORG, OTHER_ORG]);
  for (const statement of [
    `delete from public.folio_lines where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.folios where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.stays where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.reservations where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.property_capabilities where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.property_assignments where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.organization_memberships where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.entitlements where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.subscriptions where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.accommodation_units where organization_id in ('${ORG}','${OTHER_ORG}')`,
    // After the Reservations that name them: a Guest is reached by a composite
    // foreign key, so the Organization cannot go while one still stands.
    `delete from public.guests where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.properties where organization_id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.organizations where id in ('${ORG}','${OTHER_ORG}')`,
    `delete from public.users where id in ('${MEMBER}','${OUTSIDER}','${ASSIGNED}','${DESK}')`,
  ]) {
    await owner.$executeRawUnsafe(statement);
  }
  await owner.$executeRawUnsafe(
    `alter table public.folio_lines enable trigger folio_lines_append_only`,
  );

  await owner.$disconnect();
  await prisma.$disconnect();
  await rival.$disconnect();
});

describe("a Folio opens with the Stay", () => {
  it("gives a checked-in Guest a Folio in the Property's own currency", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      UNITS[0]!,
      "Ada Lovelace",
    );
    expect(folioId).not.toBeNull();

    const detail = await folios.folioDetail(MEMBER, folioId!);
    expect(detail?.stayId).toBe(stayId);
    expect(detail?.status).toBe("open");
    // Copied from the Property, not defaulted by this module and not supplied
    // by the caller, who has no business naming a currency.
    expect(detail?.currency).toBe("TRY");
    expect(detail?.balanceMinor).toBe(0);
    expect(detail?.lines).toEqual([]);
  });

  it("gives one in dirhams at a Property that trades in dirhams", async () => {
    const { folioId } = await checkInAt(
      OTHER_PROPERTY,
      OTHER_ORG,
      OTHER_UNIT,
      "Grace Hopper",
      OUTSIDER,
    );
    const detail = await folios.folioDetail(OUTSIDER, folioId!);
    expect(detail?.currency).toBe("AED");
  });

  it("tells the module the currency the Folio is stored in, and nobody else's (FO-DIFF-01)", async () => {
    const trade = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Zeynep Kamil",
    );
    await expect(folios.folioCurrency(MEMBER, trade.folioId!)).resolves.toBe(
      "TRY",
    );

    const [abroad] = await folios.listFolios(OUTSIDER, OTHER_PROPERTY);
    await expect(folios.folioCurrency(OUTSIDER, abroad!.folioId)).resolves.toBe(
      "AED",
    );

    // A Folio of another Organization answers as one that does not exist.
    await expect(
      folios.folioCurrency(MEMBER, abroad!.folioId),
    ).resolves.toBeNull();
    await expect(
      folios.folioCurrency(MEMBER, randomUUID()),
    ).resolves.toBeNull();
  });

  it("checks a Guest in with no Folio where the Property does not do billing", async () => {
    // The case that decided openFolioWithin returns null instead of raising.
    // front_desk and finance are separate Entitlements, so an Organization
    // holding one and not the other must still be able to work its front desk.
    const { stayId, folioId } = await checkInAt(
      UNBILLED,
      ORG,
      UNBILLED_UNIT,
      "Katherine Johnson",
    );
    expect(stayId).toMatch(/^[0-9a-f-]{36}$/);
    expect(folioId).toBeNull();

    await expect(folios.listFolios(MEMBER, UNBILLED)).resolves.toEqual([]);
  });
});

describe("the balance is the sum of the lines", () => {
  it("adds up several charges, and is stored nowhere", async () => {
    const folioId = await folioAt(UNITS[1]!, "Hedy Lamarr");

    await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });
    await folios.postCharge(MEMBER, {
      folioId,
      description: "Minibar",
      amountMinor: 12550,
    });
    await folios.postCharge(MEMBER, {
      folioId,
      description: "Laundry",
      amountMinor: 7500,
    });

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(3);
    expect(detail?.balanceMinor).toBe(420050);

    // The claim stated as arithmetic rather than as a constant: whatever the
    // lines are, the balance is their sum. A stored total would satisfy the
    // assertion above and fail this one the first time it drifted.
    const summed = detail!.lines.reduce(
      (total, line) => total + line.amountMinor,
      0,
    );
    expect(detail?.balanceMinor).toBe(summed);
  });

  it("follows a reversal down, keeping both lines", async () => {
    const folioId = await folioAt(UNITS[2]!, "Mary Jackson");

    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });
    const wrong = await folios.postCharge(MEMBER, {
      folioId,
      description: "Minibar",
      amountMinor: 12550,
    });

    await folios.reverseLine(MEMBER, wrong.lineId, "Charged to the wrong room");

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.balanceMinor).toBe(400000);
    // Nothing was removed to make that true. Three lines, and the corrected
    // one still says what it said.
    expect(detail?.lineCount).toBe(3);
    expect(
      detail!.lines.map((line) => line.amountMinor).sort((a, b) => a - b),
    ).toEqual([-12550, 12550, 400000]);

    const original = detail!.lines.find((line) => line.lineId === wrong.lineId);
    expect(original?.amountMinor).toBe(12550);
    expect(original?.reversed).toBe(true);

    const untouched = detail!.lines.find((line) => line.lineId === lineId);
    expect(untouched?.reversed).toBe(false);

    // What the audit log shows for it: where, and which charge for how much —
    // the facts a reversal is looked up for (AL-S1-06).
    const reversal = await latestRecord(owner, "folio.line_reversed", folioId);
    expect(reversal?.locationId).toBe(PROPERTY);
    expect(reversal?.reason).toBe("Charged to the wrong room");
    expect(reversal?.context).toMatchObject({
      reversedLineId: wrong.lineId,
      amountMinor: 12550,
      currency: expect.stringMatching(/^[A-Z]{3}$/),
      description: "Minibar",
    });
    const charge = await latestRecord(owner, "folio.charge_posted", folioId);
    expect(charge?.locationId).toBe(PROPERTY);
    expect(charge?.context).toMatchObject({
      currency: expect.stringMatching(/^[A-Z]{3}$/),
    });
  });

  it("refuses to reverse the same line twice", async () => {
    const folioId = await folioAt(UNITS[3]!, "Dorothy Vaughan");
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Late checkout",
      amountMinor: 5000,
    });
    await folios.reverseLine(MEMBER, lineId, "Waived");

    await expect(
      folios.reverseLine(MEMBER, lineId, "Waived again"),
    ).rejects.toBeInstanceOf(FolioWriteError);

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.balanceMinor).toBe(0);
    expect(detail?.lineCount).toBe(2);
  });
});

describe("posting a charge", () => {
  it("writes one line and one audit record naming the actor", async () => {
    const folioId = await folioAt(UNITS[4]!, "Annie Easley");

    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });

    const [line] = await owner.$queryRawUnsafe<
      { lineType: string; amount: string; organizationId: string }[]
    >(
      `select line_type as "lineType",
              amount_minor::text as "amount",
              organization_id as "organizationId"
       from public.folio_lines where id = $1::uuid`,
      lineId,
    );
    expect(line?.lineType).toBe("charge");
    expect(line?.amount).toBe("400000");
    // Read from the Folio by the insert, never taken from the caller.
    expect(line?.organizationId).toBe(ORG);

    const history = await audit.historyOf(MEMBER, "folio", folioId);
    expect(history).toHaveLength(1);
    expect(history[0]?.action).toBe("folio.charge_posted");
    expect(history[0]?.actorId).toBe(MEMBER);
    expect(history[0]?.context).toMatchObject({ lineId, amountMinor: 400000 });
  });

  it("leaves nothing half-done when the second write fails", async () => {
    const folioId = await folioAt(UNITS[5]!, "Melba Roy");
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });

    // The reversal writes the line first and the audit record second, and the
    // claim is that those two share one fate. Proving it needs the second to
    // fail after the first has succeeded, which no input can arrange — every
    // bad input is refused before anything is written, which is the point of
    // validating at the boundary. So the failure is injected at the seam the
    // module already has: it receives its client (ADR 0006), and this one
    // fails the second statement of the transaction.
    //
    // The first attempt at this test used a 2500-character reason instead. It
    // passed, and it was measuring nothing: the reason is also the line's
    // description, so the *first* statement failed and the audit record was
    // never reached. Swallowing the audit error left it green, which is how
    // the substitution was found.
    await expect(
      interrupted.reverseLine(MEMBER, lineId, "Charged in error"),
    ).rejects.toThrow(/interrupted/);

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(1);
    expect(detail?.balanceMinor).toBe(400000);
    expect(detail?.lines[0]?.reversed).toBe(false);

    // And the audit trail records the charge and not the reversal that never
    // happened. A record of an action that did not occur is as wrong as a
    // missing one.
    const history = await audit.historyOf(MEMBER, "folio", folioId);
    expect(history.map((entry) => entry.action)).toEqual([
      "folio.charge_posted",
    ]);
  });

  it("refuses a reason neither the line nor the record would accept", async () => {
    const folioId = await folioAt(UNITS[12]!, "Zaha Hadid");
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });

    // Two characters satisfies the line's description check and not the audit
    // module's minimum, so without the boundary check this wrote the line and
    // then failed, naming a field the caller never mentioned.
    for (const reason of ["", "no", "x".repeat(2500)]) {
      await expect(
        folios.reverseLine(MEMBER, lineId, reason),
      ).rejects.toBeInstanceOf(FolioAmountError);
    }

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(1);
  });

  it("refuses an amount that is not one", async () => {
    const folioId = await folioAt(UNITS[6]!, "Sabiha Gökçen");

    for (const amountMinor of [0, -100, 10.5, Number.MAX_SAFE_INTEGER + 2]) {
      await expect(
        folios.postCharge(MEMBER, { folioId, description: "No", amountMinor }),
      ).rejects.toBeInstanceOf(FolioAmountError);
    }
    await expect(
      folios.postCharge(MEMBER, {
        folioId,
        description: "   ",
        amountMinor: 100,
      }),
    ).rejects.toBeInstanceOf(FolioAmountError);

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(0);
  });
});

describe("closing a Folio", () => {
  it("stops anything more being posted to it", async () => {
    const folioId = await folioAt(UNITS[7]!, "Cahit Arf");
    await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });

    await hasLeft(folioId);
    await folios.closeFolio(MEMBER, folioId);

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.status).toBe("closed");
    // The balance survives closing. Closing is not settling, and nothing here
    // pretends otherwise.
    expect(detail?.balanceMinor).toBe(400000);

    await expect(
      folios.postCharge(MEMBER, {
        folioId,
        description: "Too late",
        amountMinor: 100,
      }),
    ).rejects.toBeInstanceOf(FolioWriteError);

    const history = await audit.historyOf(MEMBER, "folio", folioId);
    expect(history.map((entry) => entry.action)).toContain("folio.closed");

    const closed = await latestRecord(owner, "folio.closed", folioId);
    expect(closed?.locationId).toBe(PROPERTY);
    expect(closed?.context).toMatchObject({ balanceMinor: 400000 });
  });

  it("refuses a second closure rather than reporting success", async () => {
    const folioId = await folioAt(UNITS[8]!, "Aziz Sancar");
    await hasLeft(folioId);
    await folios.closeFolio(MEMBER, folioId);

    await expect(folios.closeFolio(MEMBER, folioId)).rejects.toBeInstanceOf(
      FolioWriteError,
    );
  });

  /**
   * Finance closes a Folio while a charge to it is posted and not yet
   * committed — a damage charge from maintenance, say. A line's insert takes
   * only a key-share lock on its Folio, which the closure's update does not
   * conflict with, so without the Stay's lock the closure would commit first,
   * audit a balance without the charge, and the charge would then land on a
   * closed Folio. The charge is held open here, so the interleaving is the
   * one that matters every run rather than one a timer happens to produce.
   */
  it("waits for a charge in flight before closing on its balance (MT-S5-10)", async () => {
    const { folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Sabahattin Ali",
    );
    await hasLeft(folioId!);
    let releaseCharge!: () => void;
    const chargeHeld = new Promise<void>((resolve) => {
      releaseCharge = resolve;
    });
    let chargePosted!: () => void;
    const posted = new Promise<void>((resolve) => {
      chargePosted = resolve;
    });

    const charging = withOrganizationContext(
      rival,
      { userId: MEMBER },
      async (tx) => {
        await postChargeWithin(tx, MEMBER, {
          folioId: folioId!,
          description: "Broken lamp",
          amountMinor: 2500,
        });
        chargePosted();
        await chargeHeld;
      },
    );
    await posted;

    let closed = false;
    const closing = folios.closeFolio(MEMBER, folioId!).then(() => {
      closed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const closedBeforeTheChargeCommitted = closed;
    releaseCharge();
    await Promise.all([charging, closing]);

    expect(closedBeforeTheChargeCommitted).toBe(false);
    const [lines] = await owner.$queryRawUnsafe<{ balanceMinor: number }[]>(
      `select coalesce(sum(amount_minor), 0)::int as "balanceMinor"
         from public.folio_lines where folio_id = $1::uuid`,
      folioId,
    );
    expect(lines?.balanceMinor).toBe(2500);
    const record = await latestRecord(owner, "folio.closed", folioId!);
    expect(record?.context).toMatchObject({ balanceMinor: 2500 });

    // A charge arriving after the closure is refused, because the Folio is
    // closed: it waited for the lock, then found the Folio shut.
    await expect(
      folios.postCharge(MEMBER, {
        folioId: folioId!,
        description: "Too late",
        amountMinor: 100,
      }),
    ).rejects.toBeInstanceOf(FolioWriteError);
    const [after] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.folio_lines
        where folio_id = $1::uuid and description = 'Too late'`,
      folioId,
    );
    expect(after?.n).toBe(0);
  });
});

describe("a posted line cannot be changed", () => {
  it("refuses the runtime role, which is what serves every request", async () => {
    const folioId = await folioAt(UNITS[9]!, "Feza Gürsey");
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });

    await expect(
      prisma.$executeRawUnsafe(
        `update public.folio_lines set amount_minor = 1 where id = $1::uuid`,
        lineId,
      ),
    ).rejects.toThrow();
    await expect(
      prisma.$executeRawUnsafe(
        `delete from public.folio_lines where id = $1::uuid`,
        lineId,
      ),
    ).rejects.toThrow();
  });

  it("refuses the migration role too, which no policy binds", async () => {
    // The case that has already escaped once in this repository: audit.records
    // was append-only everywhere except production, because the trigger was
    // added to a migration that had already been applied. A policy and a
    // revoked grant say nothing to a role with BYPASSRLS. This connection is
    // that role.
    const folioId = await folioAt(UNITS[10]!, "Halide Edib");
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Four nights",
      amountMinor: 400000,
    });

    await expect(
      owner.$executeRawUnsafe(
        `update public.folio_lines set amount_minor = 1 where id = $1::uuid`,
        lineId,
      ),
    ).rejects.toThrow();
    await expect(
      owner.$executeRawUnsafe(
        `delete from public.folio_lines where id = $1::uuid`,
        lineId,
      ),
    ).rejects.toThrow();

    const [line] = await owner.$queryRawUnsafe<{ amount: string }[]>(
      `select amount_minor::text as "amount" from public.folio_lines where id = $1::uuid`,
      lineId,
    );
    expect(line?.amount).toBe("400000");
  });
});

describe("one Organization's money is not another's", () => {
  it("shows a Staff Member nothing from a Property in another Organization", async () => {
    await expect(folios.listFolios(MEMBER, OTHER_PROPERTY)).resolves.toEqual(
      [],
    );
  });

  it("shows nothing to a Staff Member of another Organization", async () => {
    await expect(folios.listFolios(OUTSIDER, PROPERTY)).resolves.toEqual([]);
  });

  it("hides a Folio from outside, and refuses every write to it", async () => {
    const folioId = await folioAt(UNITS[11]!, "Nazım Hikmet");

    await expect(folios.folioDetail(OUTSIDER, folioId)).resolves.toBeNull();
    await expect(
      folios.postCharge(OUTSIDER, {
        folioId,
        description: "Intruder",
        amountMinor: 100,
      }),
    ).rejects.toBeInstanceOf(FolioWriteError);
    await expect(folios.closeFolio(OUTSIDER, folioId)).rejects.toBeInstanceOf(
      FolioWriteError,
    );

    // The refusal must be a refusal, not a silent no-op that wrote the row.
    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(0);
    expect(detail?.status).toBe("open");
  });

  it("lists the Folios of a Property the viewer reaches, with their balances", async () => {
    const listed = await folios.listFolios(MEMBER, PROPERTY);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every((folio) => folio.currency === "TRY")).toBe(true);
    // Guest names come from the Reservation each Stay was checked in from.
    expect(listed.map((folio) => folio.guestName)).toContain("Ada Lovelace");
  });
});

/**
 * A Unit of this describe's own, so a Guest checked out and back into it on a
 * later run starts from nothing.
 */
async function aBilledUnit(): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $2::uuid, $3::uuid, $4, 'room', 2)`,
    id,
    PROPERTY,
    ORG,
    `FO-${id.slice(0, 6)}`,
  );
  return id;
}

/**
 * What the desk saw: the Folio's line count, no nights left to charge — these
 * bookings are unpriced (ADR 0038) — and the early departure acknowledged.
 */
const reviewed = (
  folioVersion: number | null,
  balanceReason: string | null = null,
) => ({
  folioVersion,
  pendingNights: 0,
  pendingMinor: 0,
  earlyDeparture: true,
  balanceReason,
});

const rival = createPrismaClient(process.env.DATABASE_URL!);
const rivalReservations = createReservationsModule({ db: rival });
const rivalFolios = createFoliosModule({ db: rival });

describe("checking out against the bill", () => {
  it("closes a settled Folio with the Stay (CO-S1-01)", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Settled Guest",
    );

    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(0)),
    ).resolves.toMatchObject({ folioClosed: true });

    const [folio] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.folios where id = $1::uuid`,
      folioId,
    );
    expect(folio?.status).toBe("closed");
  });

  it("closes a Folio the Guest has paid, with the Stay (CO PRE-01)", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Paying Guest",
    );
    await folios.postCharge(MEMBER, {
      folioId: folioId!,
      description: "Minibar",
      amountMinor: 4500,
    });
    // A payment line exists now, so a charged Folio can reach zero without the
    // desk leaving it open with a reason.
    await folios.postPayment(MEMBER, {
      folioId: folioId!,
      description: "Cash at the desk",
      paymentMethod: "cash",
      amountMinor: 4500,
    });

    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(2)),
    ).resolves.toMatchObject({ folioClosed: true });

    const [folio] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.folios where id = $1::uuid`,
      folioId,
    );
    expect(folio?.status).toBe("closed");
  });

  it("leaves a prepaid credit open with a reason, as any other balance (CO-S1-27)", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Prepaid Guest",
    );
    await folios.postCharge(MEMBER, {
      folioId: folioId!,
      description: "One night",
      amountMinor: 4500,
    });
    await folios.postPayment(MEMBER, {
      folioId: folioId!,
      description: "Three nights prepaid",
      paymentMethod: "card",
      amountMinor: 13500,
    });

    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(2)),
    ).rejects.toBeInstanceOf(BalanceReasonError);
    await expect(
      reservations.checkOut(
        MEMBER,
        stayId,
        reviewed(2, "two nights to refund by transfer"),
      ),
    ).resolves.toMatchObject({ folioClosed: false });

    const [folio] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.folios where id = $1::uuid`,
      folioId,
    );
    expect(folio?.status).toBe("open");
  });

  it("refuses a balance without a reason, and leaves it open with one", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Owing Guest",
    );
    await folios.postCharge(MEMBER, {
      folioId: folioId!,
      description: "Minibar",
      amountMinor: 4500,
    });

    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(1)),
    ).rejects.toBeInstanceOf(BalanceReasonError);

    await expect(
      reservations.checkOut(
        MEMBER,
        stayId,
        reviewed(1, "company pays by transfer"),
      ),
    ).resolves.toMatchObject({ folioClosed: false });

    const [folio] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.folios where id = $1::uuid`,
      folioId,
    );
    expect(folio?.status).toBe("open");

    const [record] = await audit.historyOf(MEMBER, "stay", stayId);
    expect(record?.reason).toBe("company pays by transfer");
    expect(record?.context).toMatchObject({
      balanceMinor: 4500,
      folioClosed: false,
    });
  });

  /**
   * The check-out review takes the whole bill from inside itself (CO-S1-41):
   * what is owed is the balance and the nights check-out is about to charge,
   * so the payment is larger than the Folio's balance when it is made. Nothing
   * caps a payment at the balance, and the check-out that follows charges the
   * nights and finds the Folio at nothing.
   */
  it("settles a bill whose nights are still to charge by paying it before the check-out (CO-S1-41)", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Pays Before Nights",
    );
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `set local session_replication_role = replica`,
      );
      await tx.$executeRawUnsafe(
        `update public.reservations
            set nightly_rate_minor = 12000, rate_currency = 'TRY'
          where id = (select reservation_id from public.stays where id = $1::uuid)`,
        stayId,
      );
      await tx.$executeRawUnsafe(
        `update public.stays
            set starts_on = app.property_today(property_id) - 2
          where id = $1::uuid`,
        stayId,
      );
    });
    await folios.postCharge(MEMBER, {
      folioId: folioId!,
      description: "Minibar",
      amountMinor: 700,
    });

    const [row] = (
      await reservations.listDepartures(MEMBER, PROPERTY, "in_house")
    ).filter((departure) => departure.stayId === stayId);
    expect(row).toMatchObject({
      balanceMinor: 700,
      pendingNights: 2,
      pendingMinor: 24000,
      mayPostPayment: true,
    });

    await folios.postPayment(MEMBER, {
      folioId: folioId!,
      description: "Payment at check-out",
      paymentMethod: "cash",
      amountMinor: 700 + 24000,
    });
    await expect(
      reservations.checkOut(MEMBER, stayId, {
        folioVersion: row!.folioVersion! + 1,
        pendingNights: 2,
        pendingMinor: 24000,
        earlyDeparture: true,
        balanceReason: null,
      }),
    ).resolves.toMatchObject({ folioClosed: true });

    const [folio] = await owner.$queryRawUnsafe<
      { status: string; balance: string }[]
    >(
      `select folio.status,
              (select sum(amount_minor) from public.folio_lines
                where folio_id = folio.id)::text as balance
         from public.folios as folio where folio.id = $1::uuid`,
      folioId,
    );
    expect(folio).toEqual({ status: "closed", balance: "0" });
  });

  it("refuses a bill that changed after it was reviewed (CO-S1-12)", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Stale Review",
    );
    // The desk opened the dialog with nothing on the bill; then a charge.
    await folios.postCharge(MEMBER, {
      folioId: folioId!,
      description: "Late bar tab",
      amountMinor: 1200,
    });

    await expect(
      reservations.checkOut(
        MEMBER,
        stayId,
        reviewed(0, "reviewed with nothing"),
      ),
    ).rejects.toBeInstanceOf(FolioChangedError);

    const [stay] = await owner.$queryRawUnsafe<{ status: string }[]>(
      `select status from public.stays where id = $1::uuid`,
      stayId,
    );
    expect(stay?.status).toBe("in_house");
  });

  it("refuses a change that nets to zero, because the bill is not the one reviewed (CO-S1-16)", async () => {
    const { stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Net Zero",
    );
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId: folioId!,
      description: "Wrong room",
      amountMinor: 9900,
    });
    await folios.reverseLine(MEMBER, lineId, "posted to the wrong room");

    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(0)),
    ).rejects.toBeInstanceOf(FolioChangedError);

    // Reviewed again: balance zero, two lines. It closes.
    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(2)),
    ).resolves.toMatchObject({ folioClosed: true });
  });

  it("refuses a review that saw no Folio when there is one", async () => {
    const { stayId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "No Folio Seen",
    );
    await expect(
      reservations.checkOut(MEMBER, stayId, reviewed(null)),
    ).rejects.toBeInstanceOf(FolioChangedError);
  });

  it("leaves one departure when two desks confirm at once (CO-S1-13)", async () => {
    const { stayId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Two Desks",
    );

    const outcomes = await Promise.allSettled([
      reservations.checkOut(MEMBER, stayId, reviewed(0)),
      rivalReservations.checkOut(MEMBER, stayId, reviewed(0)),
    ]);

    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const lost = outcomes.find(
      (o) => o.status === "rejected",
    ) as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(CheckOutError);
  });

  /**
   * A charge and a check-out on one Folio at the same moment. Either the charge
   * lands first and the check-out finds a bill it never reviewed, or the
   * check-out closes the Folio first and the charge is refused because it is
   * closed. What must never happen is both: a closed Folio with a line on it
   * nobody saw.
   */
  it("never settles a charge that raced the check-out (CO-S1-15)", async () => {
    // The lock-then-read in checkOut is correct under READ COMMITTED only; a
    // raised isolation level would pass this race silently, so it is pinned.
    const [level] = await prisma.$transaction((tx) =>
      tx.$queryRawUnsafe<{ level: string }[]>(
        `select current_setting('transaction_isolation') as level`,
      ),
    );
    expect(level?.level).toBe("read committed");

    for (let round = 0; round < 5; round += 1) {
      const { stayId, folioId } = await checkInAt(
        PROPERTY,
        ORG,
        await aBilledUnit(),
        `Race ${round}`,
      );

      const [checkedOut, charged] = await Promise.allSettled([
        reservations.checkOut(MEMBER, stayId, reviewed(0)),
        rivalFolios.postCharge(MEMBER, {
          folioId: folioId!,
          description: "Race",
          amountMinor: 700,
        }),
      ]);

      expect(
        checkedOut.status === "fulfilled" && charged.status === "fulfilled",
      ).toBe(false);
      if (checkedOut.status === "rejected") {
        expect(checkedOut.reason).toBeInstanceOf(FolioChangedError);
      }
      if (charged.status === "rejected") {
        expect(charged.reason).toBeInstanceOf(FolioWriteError);
      }

      const [folio] = await owner.$queryRawUnsafe<
        { status: string; lines: number }[]
      >(
        `select folio.status,
                (select count(*) from public.folio_lines where folio_id = folio.id)::int as lines
           from public.folios as folio where folio.id = $1::uuid`,
        folioId,
      );
      expect(folio?.status === "closed" && folio.lines > 0).toBe(false);
    }
  });
});

describe("a Folio names its bed by its room (ADR 0025)", () => {
  it("reads a bed as room · bed and a room as itself", async () => {
    const room = await aBilledUnit();
    const roomName = `FO-BED-${room.slice(0, 6)}`;
    const bed = randomUUID();
    await owner.$executeRawUnsafe(
      `update public.accommodation_units set name = $2 where id = $1::uuid`,
      room,
      roomName,
    );
    await owner.$executeRawUnsafe(
      `insert into public.accommodation_units
         (id, property_id, organization_id, parent_id, parent_unit_type, name,
          unit_type, capacity)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'room', 'A', 'bed', 1)`,
      bed,
      PROPERTY,
      ORG,
      room,
    );
    const inBed = await folioAt(bed, "Bed Folio Student");
    const plainRoom = await aBilledUnit();
    const inRoom = await folioAt(plainRoom, "Room Folio Guest");

    const listed = await folios.listFolios(MEMBER, PROPERTY);
    const nameOf = (folioId: string) =>
      listed.find((folio) => folio.folioId === folioId)?.unitName;
    expect(nameOf(inBed)).toBe(`${roomName} · A`);
    expect(nameOf(inRoom)).toBe(`FO-${plainRoom.slice(0, 6)}`);
  });
});

describe("the decision sheet's Folio rows", () => {
  it("lists open Folios before closed ones, each group by unit name (FO-S9-02)", async () => {
    // Named so the closed one would sort first by name, and the open pair
    // would sort the other way round by creation.
    const closedUnit = await aBilledUnit();
    const laterUnit = await aBilledUnit();
    const earlierUnit = await aBilledUnit();
    await owner.$executeRawUnsafe(
      `update public.accommodation_units set name = case id
          when $1::uuid then 'FO-ORD-0 closed'
          when $2::uuid then 'FO-ORD-2 open'
          when $3::uuid then 'FO-ORD-1 open' end
        where id in ($1::uuid, $2::uuid, $3::uuid)`,
      closedUnit,
      laterUnit,
      earlierUnit,
    );
    const closed = await folioAt(closedUnit, "Closed First By Name");
    await hasLeft(closed);
    await folios.closeFolio(MEMBER, closed);
    await folioAt(laterUnit, "Opened First");
    await folioAt(earlierUnit, "Opened Second");

    const listed = await folios.listFolios(MEMBER, PROPERTY);
    const statuses = listed.map((folio) => folio.status);
    // 'closed' < 'open' as text, which is what put finished Folios first.
    expect(statuses.indexOf("closed")).toBeGreaterThan(
      statuses.lastIndexOf("open"),
    );
    const ordered = listed
      .map((folio) => folio.unitName)
      .filter((name) => name.startsWith("FO-ORD-"));
    expect(ordered).toEqual([
      "FO-ORD-1 open",
      "FO-ORD-2 open",
      "FO-ORD-0 closed",
    ]);
  });

  it("refuses a description over 200 characters, and takes one of exactly 200 (FO-S2-04)", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Long Description");

    await expect(
      folios.postCharge(MEMBER, {
        folioId,
        description: "x".repeat(201),
        amountMinor: 100,
      }),
    ).rejects.toBeInstanceOf(FolioAmountError);
    await expect(
      folios.postCharge(MEMBER, {
        folioId,
        description: "x".repeat(200),
        amountMinor: 100,
      }),
    ).resolves.toMatchObject({ lineId: expect.any(String) });

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(1);
  });

  it("never prints a total that disagrees with its own lines while charges land (FO-S3-02)", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Busy Folio");
    let posting = true;
    let posted = 0;
    const poster = (async () => {
      while (posting) {
        await rivalFolios.postCharge(MEMBER, {
          folioId,
          description: `Charge ${posted}`,
          amountMinor: 100,
        });
        posted += 1;
      }
      return posted;
    })();

    // Bounded by time as well as count, so a loaded runner keeps going past
    // the 3s soft budget until both sides have crossed the minimum race count
    // rather than failing early at 16 reads with 25s of timeout left.
    const mismatches: string[] = [];
    const softUntil = Date.now() + 3_000;
    const hardUntil = Date.now() + 20_000;
    let reads = 0;
    for (
      ;
      reads < 150 &&
      Date.now() < hardUntil &&
      (Date.now() < softUntil || reads <= 20 || posted <= 20);
      reads += 1
    ) {
      const detail = await folios.folioDetail(MEMBER, folioId);
      const summed = detail!.lines.reduce(
        (total, line) => total + line.amountMinor,
        0,
      );
      if (
        detail!.balanceMinor !== summed ||
        detail!.lineCount !== detail!.lines.length
      ) {
        mismatches.push(
          `balance ${detail!.balanceMinor} over ${detail!.lineCount} lines, rows sum ${summed} over ${detail!.lines.length}`,
        );
      }
    }
    posting = false;
    await poster;

    // The race has to have happened for the assertion to mean anything.
    expect(reads).toBeGreaterThan(20);
    expect(posted).toBeGreaterThan(20);
    expect(mismatches).toEqual([]);
  }, 30_000);

  it("refuses to reverse a reversal, writing nothing (FO-S4-05)", async () => {
    const folioId = await folioAt(
      await aBilledUnit(),
      "Reversal Of A Reversal",
    );
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Minibar",
      amountMinor: 3000,
    });
    const reversal = await folios.reverseLine(MEMBER, lineId, "Not theirs");

    await expect(
      folios.reverseLine(MEMBER, reversal.lineId, "Undo the correction"),
    ).rejects.toBeInstanceOf(FolioWriteError);

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.lineCount).toBe(2);
    expect(detail?.balanceMinor).toBe(0);
  });

  it("refuses to reverse a charge on a closed Folio, writing nothing (FO-S4-09)", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Closed Then Reversed");
    const { lineId } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Late checkout",
      amountMinor: 5000,
    });
    await hasLeft(folioId);
    await folios.closeFolio(MEMBER, folioId);

    await expect(
      folios.reverseLine(MEMBER, lineId, "Waived after closing"),
    ).rejects.toBeInstanceOf(FolioWriteError);

    const detail = await folios.folioDetail(MEMBER, folioId);
    expect(detail?.status).toBe("closed");
    expect(detail?.lineCount).toBe(1);
    expect(detail?.balanceMinor).toBe(5000);
  });

  it("closes once when two people close at the same moment (FO-S5-06)", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Two Closers");
    await hasLeft(folioId);

    const outcomes = await Promise.allSettled([
      folios.closeFolio(MEMBER, folioId),
      rivalFolios.closeFolio(MEMBER, folioId),
    ]);

    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    const lost = outcomes.find(
      (o) => o.status === "rejected",
    ) as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(FolioWriteError);

    const [closures] = await owner.$queryRawUnsafe<{ count: number }[]>(
      `select count(*)::int as count from audit.records
        where action = 'folio.closed' and subject_id = $1::uuid`,
      folioId,
    );
    expect(closures?.count).toBe(1);
  });

  it("refuses a charge from the shipped Front desk role, which opened the Folio (FO-S7-01)", async () => {
    const { folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Desk Checked In",
      DESK,
    );
    expect(folioId).not.toBeNull();

    await expect(
      folios.postCharge(DESK, {
        folioId: folioId!,
        description: "Minibar",
        amountMinor: 1500,
      }),
    ).rejects.toBeInstanceOf(FolioWriteError);

    const detail = await folios.folioDetail(MEMBER, folioId!);
    expect(detail?.lineCount).toBe(0);
  });

  it("shows an assigned Finance reader nothing at a Property they are not assigned (FO-S7-09)", async () => {
    const { folioId: elsewhere } = await checkInAt(
      SECOND_BILLED,
      ORG,
      SECOND_BILLED_UNIT,
      "Unassigned Property Guest",
    );
    const { folioId: here } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Assigned Property Guest",
    );

    await expect(folios.listFolios(ASSIGNED, SECOND_BILLED)).resolves.toEqual(
      [],
    );
    await expect(folios.folioDetail(ASSIGNED, elsewhere!)).resolves.toBeNull();
    await expect(
      folios.postCharge(ASSIGNED, {
        folioId: elsewhere!,
        description: "Reached around",
        amountMinor: 100,
      }),
    ).rejects.toBeInstanceOf(FolioWriteError);

    // And the assigned Property is reached, so the empty answer above is
    // about the assignment rather than about the role.
    const listed = await folios.listFolios(ASSIGNED, PROPERTY);
    expect(listed.map((folio) => folio.folioId)).toContain(here);
    // The same Folio is there for somebody who reaches the whole Organization.
    const all = await folios.listFolios(MEMBER, SECOND_BILLED);
    expect(all.map((folio) => folio.folioId)).toContain(elsewhere);
  });

  it("records the Folio on the check-in, and no record of its own (FO-S8-03)", async () => {
    const { reservationId, stayId, folioId } = await checkInAt(
      PROPERTY,
      ORG,
      await aBilledUnit(),
      "Recorded Check-in",
    );
    expect(folioId).not.toBeNull();

    const checkedIn = await latestRecord(
      owner,
      "reservation.checked_in",
      reservationId,
    );
    expect(checkedIn?.context).toMatchObject({ stayId, folioId });

    const [opened] = await owner.$queryRawUnsafe<{ count: number }[]>(
      `select count(*)::int as count from audit.records
        where subject_type = 'folio' and subject_id = $1::uuid`,
      folioId,
    );
    expect(opened?.count).toBe(0);
  });
});

describe("the Finance list explains each Folio (FIN-02, FIN-03, FIN-09)", () => {
  /**
   * The Stay started `nightsAgo` nights ago, as one that has run some nights
   * is, and the booking priced when a rate is given. Written with the triggers
   * off, as the browser fixtures do: the booking trigger stamps a price from
   * the price list, and a close refuses to be walked into.
   */
  async function runningFor(
    folioId: string,
    nightsAgo: number,
    nightlyRateMinor: number | null = null,
  ): Promise<void> {
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `set local session_replication_role = replica`,
      );
      if (nightlyRateMinor !== null) {
        await tx.$executeRawUnsafe(
          `update public.reservations
              set nightly_rate_minor = $2::bigint, rate_currency = 'TRY'
            where id = (select stay.reservation_id from public.stays as stay
                          join public.folios as folio on folio.stay_id = stay.id
                         where folio.id = $1::uuid)`,
          folioId,
          nightlyRateMinor,
        );
      }
      await tx.$executeRawUnsafe(
        `update public.stays
            set starts_on = app.property_today(property_id) - $2::int
          where id = (select stay_id from public.folios where id = $1::uuid)`,
        folioId,
        nightsAgo,
      );
    });
  }

  const summaryOf = async (folioId: string) =>
    (await folios.listFolioPage(MEMBER, PROPERTY, { show: "all" })).folios.find(
      (folio) => folio.folioId === folioId,
    )!;

  it("charged_and_paid_are_net_of_their_reversals_and_add_up_to_the_balance", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Charged And Paid");
    await folios.postCharge(MEMBER, {
      folioId,
      description: "Minibar",
      amountMinor: 10000,
    });
    const { lineId: spa } = await folios.postCharge(MEMBER, {
      folioId,
      description: "Spa",
      amountMinor: 5000,
    });
    const { lineId: card } = await folios.postPayment(MEMBER, {
      folioId,
      description: "Deposit",
      paymentMethod: "card",
      amountMinor: 3000,
    });
    await folios.postPayment(MEMBER, {
      folioId,
      description: "Cash",
      paymentMethod: "cash",
      amountMinor: 2000,
    });

    let summary = await summaryOf(folioId);
    expect(summary).toMatchObject({
      chargedMinor: 15000,
      paidMinor: 5000,
      balanceMinor: 10000,
    });

    // A reversal belongs to the kind of line it cancels.
    await folios.reverseLine(MEMBER, spa, "Charged to the wrong room");
    await folios.reverseLine(MEMBER, card, "Card declined");
    summary = await summaryOf(folioId);
    expect(summary).toMatchObject({
      chargedMinor: 10000,
      paidMinor: 2000,
      balanceMinor: 8000,
    });
    expect(summary.chargedMinor - summary.paidMinor).toBe(summary.balanceMinor);
  });

  it("the_summary_names_the_booking_the_stay_and_the_last_posting", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Named Booking");
    const empty = await summaryOf(folioId);
    expect(empty.reference).toMatch(/^R[0-9A-Z]{6}$/);
    expect(empty.reservationId).not.toBeNull();
    expect(empty.startsOn).toBe(empty.today);
    expect(empty.endsOn).not.toBeNull();
    expect(empty.lastPostedAt).toBeNull();
    expect(empty.roomNightLines).toBe(0);
    expect(empty.nightlyRateMinor).toBeNull();

    await folios.postCharge(MEMBER, {
      folioId,
      description: "Minibar",
      amountMinor: 100,
    });
    expect((await summaryOf(folioId)).lastPostedAt).toBeInstanceOf(Date);
  });

  it("pending_nights_are_the_ones_check_out_would_charge_and_no_close_has_reached", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Two Nights Behind");
    await runningFor(folioId, 2, 12000);

    const summary = await summaryOf(folioId);
    expect(summary.nightlyRateMinor).toBe(12000);
    expect(summary).toMatchObject({
      pendingNights: 2,
      pendingMinor: 24000,
      balanceMinor: 0,
    });

    // A close that reaches the first of them takes it off what is pending.
    await owner.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `set local session_replication_role = replica`,
      );
      await tx.$executeRawUnsafe(
        `insert into public.business_day_closes
           (organization_id, property_id, business_date, closed_by_job)
         select organization_id, id, app.property_today(id) - 2, 'test.fixture'
           from public.properties where id = $1::uuid`,
        PROPERTY,
      );
    });
    expect(await summaryOf(folioId)).toMatchObject({
      pendingNights: 1,
      pendingMinor: 12000,
    });
  });

  it("a_booking_with_no_price_has_nothing_pending", async () => {
    const folioId = await folioAt(await aBilledUnit(), "Unpriced");
    await runningFor(folioId, 3);
    expect(await summaryOf(folioId)).toMatchObject({
      nightlyRateMinor: null,
      pendingNights: 0,
      pendingMinor: 0,
    });
  });

  it("the_plain_list_does_not_pay_for_pending_nights_and_the_list_that_adds_up_what_guests_owe_does", async () => {
    // FINANCE-01: Today adds up what Guests owe, so it asks for the nights
    // check-out would charge; a caller that only counts Folios does not.
    const folioId = await folioAt(await aBilledUnit(), "Lean Read");
    await runningFor(folioId, 2, 12000);
    const find = (list: Awaited<ReturnType<typeof folios.listFolios>>) =>
      list.find((folio) => folio.folioId === folioId)!;

    expect(find(await folios.listFolios(MEMBER, PROPERTY))).toMatchObject({
      pendingNights: 0,
      pendingMinor: 0,
    });
    const asked = find(
      await folios.listFolios(MEMBER, PROPERTY, { pending: true }),
    );
    // Not a fixed figure: an earlier test closes a business day, and a close
    // takes the nights it reaches off what is pending.
    expect(asked.pendingNights).toBeGreaterThan(0);
    expect(asked.pendingMinor).toBe(asked.pendingNights * 12000);
    const paged = (
      await folios.listFolioPage(MEMBER, PROPERTY, { show: "all" })
    ).folios.find((folio) => folio.folioId === folioId)!;
    expect(asked.pendingMinor).toBe(paged.pendingMinor);
    expect(asked.balanceMinor).toBe(paged.balanceMinor);
  });

  it("owing_holds_a_balance_or_nights_still_to_charge_and_nothing_settled", async () => {
    const owes = await folioAt(await aBilledUnit(), "Owes Balance");
    await folios.postCharge(MEMBER, {
      folioId: owes,
      description: "Minibar",
      amountMinor: 700,
    });
    const behind = await folioAt(await aBilledUnit(), "Owes Nights");
    await runningFor(behind, 1, 5000);
    const settled = await folioAt(await aBilledUnit(), "Settled");
    await folios.postCharge(MEMBER, {
      folioId: settled,
      description: "Minibar",
      amountMinor: 300,
    });
    await folios.postPayment(MEMBER, {
      folioId: settled,
      description: "Cash",
      paymentMethod: "cash",
      amountMinor: 300,
    });
    const closedOwing = await folioAt(await aBilledUnit(), "Closed Owing");
    await folios.postCharge(MEMBER, {
      folioId: closedOwing,
      description: "Minibar",
      amountMinor: 900,
    });
    await hasLeft(closedOwing);
    await folios.closeFolio(MEMBER, closedOwing);

    const owing = (
      await folios.listFolioPage(MEMBER, PROPERTY, { show: "owing" })
    ).folios.map((folio) => folio.folioId);
    expect(owing).toEqual(expect.arrayContaining([owes, behind, closedOwing]));
    expect(owing).not.toContain(settled);

    const open = (
      await folios.listFolioPage(MEMBER, PROPERTY, { show: "open" })
    ).folios.map((folio) => folio.folioId);
    expect(open).toEqual(expect.arrayContaining([owes, settled]));
    expect(open).not.toContain(closedOwing);

    const closed = (
      await folios.listFolioPage(MEMBER, PROPERTY, { show: "closed" })
    ).folios.map((folio) => folio.folioId);
    expect(closed).toContain(closedOwing);
    expect(closed).not.toContain(owes);
  });

  it("open_folios_come_first_and_the_ones_owing_most_lead_them", async () => {
    const small = await folioAt(await aBilledUnit(), "Owes A Little");
    await folios.postCharge(MEMBER, {
      folioId: small,
      description: "Minibar",
      amountMinor: 100,
    });
    const large = await folioAt(await aBilledUnit(), "Owes A Lot");
    await folios.postCharge(MEMBER, {
      folioId: large,
      description: "Spa",
      amountMinor: 99000000,
    });
    const rows = (await folios.listFolioPage(MEMBER, PROPERTY, { show: "all" }))
      .folios;
    const ids = rows.map((folio) => folio.folioId);
    expect(ids.indexOf(large)).toBeLessThan(ids.indexOf(small));
    const firstClosed = rows.findIndex((folio) => folio.status === "closed");
    expect(
      rows.slice(firstClosed < 0 ? rows.length : firstClosed),
    ).not.toContainEqual(expect.objectContaining({ status: "open" }));
  });

  it("a_page_is_capped_and_says_how_many_there_are_in_all", async () => {
    await folioAt(await aBilledUnit(), "One More");
    const page = await folios.listFolioPage(MEMBER, PROPERTY, { limit: 2 });
    expect(page.folios).toHaveLength(2);
    expect(page.total).toBeGreaterThan(2);
    const uncapped = await folios.listFolioPage(MEMBER, PROPERTY);
    expect(uncapped.total).toBe(uncapped.folios.length);
  });

  it("a_viewer_who_does_not_reach_the_property_is_told_nothing", async () => {
    await expect(
      folios.listFolioPage(OUTSIDER, PROPERTY, { show: "owing" }),
    ).resolves.toEqual({ folios: [], total: 0 });
  });
});

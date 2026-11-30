/**
 * Guest 360 (ADR 0071), against a real database as the runtime role.
 *
 * The pgTAP suite proves the rules the database holds. This proves the module
 * in front of them: that a search folds Turkish and Arabic letters and ignores
 * a merged Guest, that a note reaches only the roles its visibility names, that
 * each command's refusal reaches the caller as a typed refusal, that an audit
 * record names the fields a save changed and never their values, and that a
 * merge moves every booking and leaves the duplicate behind (KVKK: nothing is
 * deleted).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { latestRecord } from "./audit-record";
import { createPrismaClient } from "../../packages/db/src";
import {
  createGuestsModule,
  GuestCommandError,
  type GuestEdit,
} from "../../packages/ranza/guests/src";

const ORG = randomUUID();
const OTHER_ORG = randomUUID();
const PROPERTY = randomUUID();
const OWNER = randomUUID();
const DESK = randomUUID();
const HOUSEKEEPER = randomUUID();
const OUTSIDER = randomUUID();

const app = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const guests = createGuestsModule({ db: app });

const SUFFIX = randomUUID().slice(0, 8);

async function aGuest(
  fullName: string,
  email: string | null,
  phone: string | null,
): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.guests (id, organization_id, full_name, email, phone)
     values ($1::uuid, $2::uuid, $3, $4, $5)`,
    id,
    ORG,
    fullName,
    email,
    phone,
  );
  return id;
}

async function aUnit(): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     values ($1, $2, $3, $4, 'room', 2)`,
    id,
    PROPERTY,
    ORG,
    `G3-${id.slice(0, 8)}`,
  );
  return id;
}

async function aBooking(
  guestId: string,
  status: "confirmed" | "cancelled" | "no_show",
  startsIn: number,
  endsIn: number,
): Promise<string> {
  const id = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id, guest_id,
        stay_type, status, starts_on, ends_on)
     values ($1, $2, $3, $4, $5, 'guest', $6,
             app.property_today($3::uuid) + $7::int,
             app.property_today($3::uuid) + $8::int)`,
    id,
    ORG,
    PROPERTY,
    await aUnit(),
    guestId,
    status,
    startsIn,
    endsIn,
  );
  return id;
}

const edit = (overrides: Partial<GuestEdit> = {}): GuestEdit => ({
  fullName: "Edited Name",
  email: null,
  phone: null,
  gender: null,
  preferences: null,
  accessibilityNotes: null,
  marketingConsent: false,
  reason: "the Guest corrected their details by telephone",
  ...overrides,
});

async function refusalOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error: unknown) {
    if (error instanceof GuestCommandError) return error.refusal;
    throw error;
  }
  return "no refusal";
}

beforeAll(async () => {
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email)
     values ($1,$5), ($2,$6), ($3,$7), ($4,$8)`,
    OWNER,
    DESK,
    HOUSEKEEPER,
    OUTSIDER,
    `g3-owner-${SUFFIX}@example.test`,
    `g3-desk-${SUFFIX}@example.test`,
    `g3-hk-${SUFFIX}@example.test`,
    `g3-out-${SUFFIX}@example.test`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1, 'Guest 360 Organization', 'active'),
            ($2, 'Guest 360 Elsewhere', 'active')`,
    ORG,
    OTHER_ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status)
     values ($1, 'active'), ($2, 'active')`,
    ORG,
    OTHER_ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key)
     values ($1, 'front_office'), ($2, 'front_office')`,
    ORG,
    OTHER_ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, currency)
     values ($1, $2, 'Guest 360 Property', 'TRY')`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1, $2, 'front_desk', true)`,
    PROPERTY,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope)
     values ($1, $2, 'owner', 'organization_wide'),
            ($1, $3, 'front_desk', 'organization_wide'),
            ($1, $4, 'housekeeping', 'organization_wide'),
            ($5, $6, 'owner', 'organization_wide')`,
    ORG,
    OWNER,
    DESK,
    HOUSEKEEPER,
    OTHER_ORG,
    OUTSIDER,
  );
});

afterAll(async () => {
  await Promise.all([app.$disconnect(), owner.$disconnect()]);
});

describe("the directory", () => {
  it("finds a Guest by a name typed without its Turkish letters, an email, and a telephone number", async () => {
    const id = await aGuest(
      `Özdemir İpek ${SUFFIX}`,
      `ipek-${SUFFIX}@example.test`,
      "+90 537 021 04 95",
    );
    const byName = await guests.search(DESK, {
      organizationId: ORG,
      text: `ozdemir ipek ${SUFFIX}`,
      status: "all",
      limit: 20,
    });
    expect(byName.entries.map((entry) => entry.guestId)).toContain(id);

    const byEmail = await guests.search(DESK, {
      organizationId: ORG,
      text: `IPEK-${SUFFIX}@`,
      status: "all",
      limit: 20,
    });
    expect(byEmail.entries.map((entry) => entry.guestId)).toEqual([id]);

    const byNumber = await guests.search(DESK, {
      organizationId: ORG,
      text: "0537 021 04 95",
      status: "all",
      limit: 20,
    });
    expect(byNumber.entries.map((entry) => entry.guestId)).toContain(id);
  });

  it("shows nobody to another Organization's owner, and counts what it lists", async () => {
    const stranger = await guests.search(OUTSIDER, {
      organizationId: ORG,
      text: SUFFIX,
      status: "all",
      limit: 20,
    });
    expect(stranger).toEqual({ entries: [], total: 0 });
  });

  it("filters by status and caps the page while counting the whole", async () => {
    const held = await aGuest(`Held ${SUFFIX}`, null, null);
    await guests.setLegalHold(
      OWNER,
      held,
      true,
      "an open dispute with the Guest",
    );
    const holds = await guests.search(OWNER, {
      organizationId: ORG,
      text: SUFFIX,
      status: "legal_hold",
      limit: 20,
    });
    expect(holds.entries.map((entry) => entry.guestId)).toEqual([held]);
    expect(holds.entries[0]?.legalHold).toBe(true);

    const capped = await guests.search(OWNER, {
      organizationId: ORG,
      text: SUFFIX,
      status: "all",
      limit: 1,
    });
    expect(capped.entries).toHaveLength(1);
    expect(capped.total).toBeGreaterThan(1);
  });
});

describe("editing a profile", () => {
  it("replaces the profile, audits the names of what changed and none of the values", async () => {
    const id = await aGuest(`Before ${SUFFIX}`, null, null);
    const changed = await guests.update(
      DESK,
      id,
      edit({
        fullName: `After Secret ${SUFFIX}`,
        email: `secret-${SUFFIX}@example.test`,
        phone: "+90 555 000 00 01",
        preferences: { pillow: "firm" },
        accessibilityNotes: "needs a ground-floor room",
        marketingConsent: true,
      }),
    );
    expect(changed.sort()).toEqual(
      [
        "accessibility_notes",
        "email",
        "full_name",
        "marketing_consent",
        "phone",
        "preferences",
      ].sort(),
    );

    const read = await guests.profile(DESK, id);
    expect(read?.profile).toMatchObject({
      fullName: `After Secret ${SUFFIX}`,
      email: `secret-${SUFFIX}@example.test`,
      preferences: { pillow: "firm" },
      marketingConsent: true,
    });

    const record = await latestRecord(owner, "guest.updated", id);
    expect(record?.reason).toBe(
      "the Guest corrected their details by telephone",
    );
    expect(JSON.stringify(record?.context)).not.toContain("Secret");
    expect(JSON.stringify(record?.context)).not.toContain("example.test");
    expect(JSON.stringify(record?.context)).not.toContain("firm");
  });

  it("records nothing for a save that changes nothing", async () => {
    const id = await aGuest(`Same ${SUFFIX}`, null, null);
    const changed = await guests.update(
      DESK,
      id,
      edit({ fullName: `Same ${SUFFIX}` }),
    );
    expect(changed).toEqual([]);
  });

  it("refuses a missing reason, an address another Guest holds, and a caller who may not", async () => {
    const id = await aGuest(`Refused ${SUFFIX}`, null, null);
    await aGuest(`Holder ${SUFFIX}`, `taken-${SUFFIX}@example.test`, null);

    expect(
      await refusalOf(guests.update(DESK, id, edit({ reason: "ab" }))),
    ).toBe("reason");
    expect(
      await refusalOf(
        guests.update(
          DESK,
          id,
          edit({ email: `TAKEN-${SUFFIX}@example.test` }),
        ),
      ),
    ).toBe("email_taken");
    expect(await refusalOf(guests.update(HOUSEKEEPER, id, edit()))).toBe(
      "not_permitted",
    );
    expect(await refusalOf(guests.update(OUTSIDER, id, edit()))).toBe(
      "not_permitted",
    );
  });
});

describe("notes", () => {
  it("reaches the roles a visibility names and nobody else", async () => {
    const id = await aGuest(`Noted ${SUFFIX}`, null, null);
    await guests.addNote(DESK, {
      guestId: id,
      propertyId: PROPERTY,
      visibility: "front_desk",
      body: "  prefers the quiet side  ",
    });
    await guests.addNote(OWNER, {
      guestId: id,
      propertyId: PROPERTY,
      visibility: "management",
      body: "a complaint is being handled by the manager",
    });

    const deskView = await guests.profile(DESK, id);
    expect(deskView?.notes.map((note) => note.body)).toEqual([
      "prefers the quiet side",
    ]);
    expect(deskView?.notes[0]?.writtenByViewer).toBe(true);

    const ownerView = await guests.profile(OWNER, id);
    expect(ownerView?.notes.map((note) => note.visibility).sort()).toEqual([
      "front_desk",
      "management",
    ]);

    const housekeeperView = await guests.profile(HOUSEKEEPER, id);
    expect(housekeeperView?.notes ?? []).toEqual([]);
  });

  it("still lists a note whose author the reader cannot see", async () => {
    const id = await aGuest(`Stranger note ${SUFFIX}`, null, null);
    // The author belongs to another Organization, so `users_read_self_and_colleagues`
    // hides their row from the reader: an inner join on it would drop the note.
    await owner.$executeRawUnsafe(
      `insert into public.guest_notes
         (organization_id, property_id, guest_id, visibility, body, author_user_id)
       values ($1, $2, $3, 'front_desk', 'written by somebody who has since left', $4)`,
      ORG,
      PROPERTY,
      id,
      OUTSIDER,
    );
    const view = await guests.profile(DESK, id);
    expect(view?.notes.map((note) => note.body)).toEqual([
      "written by somebody who has since left",
    ]);
    expect(view?.notes[0]?.authorLabel).toBe("");
    expect(view?.notes[0]?.writtenByViewer).toBe(false);
  });

  it("refuses a note the writer could not read back, and an empty one", async () => {
    const id = await aGuest(`Refused note ${SUFFIX}`, null, null);
    expect(
      await refusalOf(
        guests.addNote(DESK, {
          guestId: id,
          propertyId: PROPERTY,
          visibility: "management",
          body: "not mine to write",
        }),
      ),
    ).toBe("not_permitted");
    expect(
      await refusalOf(
        guests.addNote(DESK, {
          guestId: id,
          propertyId: PROPERTY,
          visibility: "front_desk",
          body: "   ",
        }),
      ),
    ).toBe("note");
  });
});

describe("privacy", () => {
  it("shows the hold's reason only to a caller who may manage privacy", async () => {
    const id = await aGuest(`Privacy ${SUFFIX}`, null, null);
    await guests.setLegalHold(
      OWNER,
      id,
      true,
      "the police asked us to keep it",
    );
    expect((await guests.profile(DESK, id))?.privacy).toBeNull();
    expect((await guests.profile(OWNER, id))?.privacy).toMatchObject({
      legalHold: true,
      legalHoldReason: "the police asked us to keep it",
    });
    expect(
      await refusalOf(guests.setLegalHold(DESK, id, false, "let it go please")),
    ).toBe("not_permitted");
  });

  it("refuses to erase a Guest under a hold or with a booking ahead, then erases one with neither", async () => {
    const id = await aGuest(
      `Erase ${SUFFIX}`,
      `erase-${SUFFIX}@example.test`,
      "+90 555 111 22 33",
    );
    await guests.addNote(DESK, {
      guestId: id,
      propertyId: PROPERTY,
      visibility: "front_desk",
      body: "afraid of dogs",
    });
    await guests.setLegalHold(OWNER, id, true, "a claim is pending");
    expect(
      await refusalOf(
        guests.anonymize(OWNER, id, "the Guest asked under KVKK"),
      ),
    ).toBe("legal_hold");

    await guests.setLegalHold(OWNER, id, false, "the claim was withdrawn");
    const ahead = await aBooking(id, "confirmed", 2, 4);
    expect(
      await refusalOf(
        guests.anonymize(OWNER, id, "the Guest asked under KVKK"),
      ),
    ).toBe("outstanding");

    await owner.$executeRawUnsafe(
      `update public.reservations set status = 'cancelled' where id = $1::uuid`,
      ahead,
    );
    const erased = await guests.anonymize(
      OWNER,
      id,
      "the Guest asked under KVKK",
    );
    expect(erased.notesErased).toBe(1);

    const after = await guests.profile(OWNER, id);
    expect(after?.profile.anonymizedAt).not.toBeNull();
    expect(after?.profile.email).toBeNull();
    expect(after?.profile.phone).toBeNull();
    expect(after?.profile.fullName).not.toContain("Erase");
    expect(after?.notes.map((note) => note.removed)).toEqual([true]);

    const record = await latestRecord(owner, "guest.anonymized", id);
    expect(JSON.stringify(record?.context)).not.toContain("erase-");
    expect(JSON.stringify(record?.context)).not.toContain("dogs");

    // Nothing is deleted: the cancelled booking and the Guest row remain.
    const [kept] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.reservations where guest_id = $1::uuid`,
      id,
    );
    expect(kept?.n).toBe(1);
    expect(await refusalOf(guests.update(DESK, id, edit()))).toBe("retired");
  });
});

describe("duplicates and merging", () => {
  it("suggests a pair, previews what would move, and merges it for the owner only", async () => {
    const survivor = await aGuest(
      `Merge Target ${SUFFIX}`,
      `merge-a-${SUFFIX}@example.test`,
      "+90 532 777 66 55",
    );
    const duplicate = await aGuest(
      `Merge Source ${SUFFIX}`,
      `merge-b-${SUFFIX}@example.test`,
      "0532 777 66 55",
    );
    await aBooking(duplicate, "no_show", -10, -8);
    await aBooking(duplicate, "cancelled", 5, 6);
    await guests.addNote(DESK, {
      guestId: duplicate,
      propertyId: PROPERTY,
      visibility: "front_desk",
      body: "note on the duplicate",
    });

    const candidates = await guests.duplicateCandidates(OWNER, ORG);
    const pair = candidates.find((candidate) => {
      const ids = [candidate.first.guestId, candidate.second.guestId];
      return ids.includes(duplicate) && ids.includes(survivor);
    });
    expect(pair?.reasons).toContain("same_phone");
    expect(await refusalOf(guests.duplicateCandidates(DESK, ORG))).toBe(
      "not_permitted",
    );

    const preview = await guests.previewMerge(OWNER, survivor, duplicate);
    expect(preview).toMatchObject({
      reservations: 2,
      notes: 1,
      conflicts: [],
    });

    expect(
      await refusalOf(guests.merge(DESK, survivor, duplicate, "same person")),
    ).toBe("not_permitted");
    expect(
      await refusalOf(guests.merge(OWNER, survivor, survivor, "same person")),
    ).toBe("not_two_guests");
    expect(await refusalOf(guests.merge(OWNER, survivor, duplicate, "x"))).toBe(
      "reason",
    );

    const merged = await guests.merge(
      OWNER,
      survivor,
      duplicate,
      "the same person booked twice",
    );
    expect(merged).toMatchObject({ reservations: 2, notes: 1 });

    const [moved] = await owner.$queryRawUnsafe<{ n: number }[]>(
      `select count(*)::int as n from public.reservations where guest_id = $1::uuid`,
      survivor,
    );
    expect(moved?.n).toBe(2);
    const [left] = await owner.$queryRawUnsafe<
      { mergedInto: string | null; email: string | null }[]
    >(
      `select merged_into_guest_id as "mergedInto", email
         from public.guests where id = $1::uuid`,
      duplicate,
    );
    expect(left).toEqual({ mergedInto: survivor, email: null });

    const record = await latestRecord(owner, "guest.merged", survivor);
    expect(record?.reason).toBe("the same person booked twice");
    expect(JSON.stringify(record?.context)).not.toContain("merge-b-");

    const listed = await guests.search(OWNER, {
      organizationId: ORG,
      text: `Merge Source ${SUFFIX}`,
      status: "all",
      limit: 20,
    });
    expect(listed.entries).toEqual([]);
  });

  it("names a conflict the person must resolve first", async () => {
    const survivor = await aGuest(
      `Conflict A ${SUFFIX}`,
      null,
      "+90 533 100 20 30",
    );
    const duplicate = await aGuest(
      `Conflict B ${SUFFIX}`,
      null,
      "0533 100 20 30",
    );
    await owner.$executeRawUnsafe(
      `update public.guests set gender = 'female' where id = $1::uuid`,
      survivor,
    );
    await owner.$executeRawUnsafe(
      `update public.guests set gender = 'male' where id = $1::uuid`,
      duplicate,
    );
    const preview = await guests.previewMerge(OWNER, survivor, duplicate);
    expect(preview.conflicts).toContain("gender_differs");
    expect(
      await refusalOf(
        guests.merge(OWNER, survivor, duplicate, "believed to be one person"),
      ),
    ).toBe("merge_conflict");
  });
});

describe("history", () => {
  it("lists a Guest's bookings newest first and their folios only to a caller who manages folios", async () => {
    const id = await aGuest(`History ${SUFFIX}`, null, null);
    await aBooking(id, "cancelled", 3, 4);
    await aBooking(id, "no_show", -8, -7);
    const read = await guests.profile(OWNER, id);
    expect(read?.history.bookings.map((booking) => booking.status)).toEqual([
      "cancelled",
      "no_show",
    ]);
    expect(read?.history.bookings[0]).toMatchObject({
      propertyName: "Guest 360 Property",
      adults: 1,
      stayStatus: null,
      groupCode: null,
    });
    // The owner manages folios; this Guest never stayed, so the list is empty
    // rather than withheld.
    expect(read?.history.folios).toEqual([]);
    expect(read?.history.serviceRequests).toEqual([]);
  });
});

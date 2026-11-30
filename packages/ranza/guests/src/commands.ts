import type { Gender } from "@ranza/core";
import type { GuestPreferences, GuestNoteVisibility } from "./profile";
import { GUEST_NOTE, GUEST_NOTE_VISIBILITIES } from "./profile";
import { GUEST_DETAILS } from "./contracts";
import type { GuestWriteClient } from "./write";

/**
 * The commands that change a Guest after the booking that made them: edit,
 * note, hold, erase and merge (ADR 0071).
 *
 * Each is one database function that asks the five gates of blueprint 3.5
 * itself and writes its audit record in the same transaction, so this file has
 * nothing to authorize and nothing to remember to record. Its part is to
 * measure what the desk typed against the database's own bounds, so a form can
 * say which field, and to turn the codes the database raises into refusals a
 * desk can act on. The caller owns the transaction and the request context.
 */

/** Why a command changed nothing. */
export type GuestRefusal =
  /** Out of reach, not permitted or never existed: one answer, on purpose. */
  | "not_permitted"
  /** The reason is not between its bounds. */
  | "reason"
  /** Anonymized, or merged into another Guest. */
  | "retired"
  /** The email address belongs to another Guest. */
  | "email_taken"
  /** A field is not one the database accepts; `field` says which. */
  | "invalid"
  /** The Guest is booked into a room that would no longer admit them. */
  | "room_conflict"
  /** A legal hold keeps the record. */
  | "legal_hold"
  /** A booking, a stay or an open Folio still stands. */
  | "outstanding"
  /** Not two Guests of one Organization. */
  | "not_two_guests"
  /** A conflict between the two Guests a person must resolve first. */
  | "merge_conflict"
  /** The body of a note is empty or too long. */
  | "note";

export type GuestField =
  | "fullName"
  | "email"
  | "phone"
  | "preferences"
  | "accessibilityNotes"
  | "reason"
  | "note";

export class GuestCommandError extends Error {
  constructor(
    message: string,
    readonly refusal: GuestRefusal,
    readonly field?: GuestField,
  ) {
    super(message);
    this.name = "GuestCommandError";
  }
}

/** The reason every command asks for, the bounds of the audit record's own. */
export const GUEST_REASON = { min: 3, max: 500 } as const;

/** What a preference list may hold: a handful of short pairs. */
export const GUEST_PREFERENCES = {
  maxEntries: 10,
  key: { max: 40 },
  value: { max: 120 },
} as const;

const SQLSTATE: readonly (readonly [string, GuestRefusal])[] = [
  ["RZG01", "reason"],
  ["RZG02", "retired"],
  ["RZG03", "email_taken"],
  ["RZG04", "legal_hold"],
  ["RZG05", "outstanding"],
  ["RZG06", "not_two_guests"],
  ["RZG07", "merge_conflict"],
  ["RZ006", "room_conflict"],
  ["23514", "invalid"],
  ["42501", "not_permitted"],
];

/**
 * The SQLSTATE a failure carries. Read from the code and not from a
 * constraint name, for the reason the reservations module gives: renaming a
 * constraint must not turn an actionable refusal into an unexplained error.
 * Prisma reports a raw-query failure as P2010 and nests the real code in
 * `meta`; the message is checked as well because that nesting is Prisma's
 * private arrangement.
 */
function refusalOf(error: unknown): GuestRefusal | null {
  if (typeof error !== "object" || error === null) return null;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  const code = meta?.driverAdapterError?.cause?.code;
  for (const [state, refusal] of SQLSTATE) {
    if (code === state) return refusal;
  }
  if (typeof message === "string") {
    for (const [state, refusal] of SQLSTATE) {
      if (message.includes(state)) return refusal;
    }
  }
  return null;
}

/** Runs one command, answering a refusal the database gave as a typed one. */
async function command<T>(
  sentence: string,
  run: () => Promise<T>,
  field?: GuestField,
): Promise<T> {
  try {
    return await run();
  } catch (error: unknown) {
    const refusal = refusalOf(error);
    if (refusal === null) throw error;
    throw new GuestCommandError(
      sentence,
      refusal,
      refusal === "email_taken"
        ? "email"
        : refusal === "reason"
          ? "reason"
          : field,
    );
  }
}

function trimmed(value: string | null | undefined): string {
  return (value ?? "").trim();
}

function blankToNull(value: string | null | undefined): string | null {
  const text = trimmed(value);
  return text === "" ? null : text;
}

/** The reason, measured as the database measures it, in characters. */
export function assertReason(reason: string | null | undefined): string {
  const text = trimmed(reason);
  const length = [...text].length;
  if (length < GUEST_REASON.min || length > GUEST_REASON.max) {
    throw new GuestCommandError(
      `a reason must be between ${GUEST_REASON.min} and ${GUEST_REASON.max} characters`,
      "reason",
      "reason",
    );
  }
  return text;
}

export interface GuestEdit {
  fullName: string;
  email: string | null;
  phone: string | null;
  gender: Gender | null;
  preferences: GuestPreferences | null;
  accessibilityNotes: string | null;
  marketingConsent: boolean;
  reason: string;
}

/** Which fields a save changed, by the names the audit record uses. */
export type GuestChangedField =
  | "full_name"
  | "email"
  | "phone"
  | "gender"
  | "preferences"
  | "accessibility_notes"
  | "marketing_consent";

function normalizedPreferences(
  preferences: GuestPreferences | null,
): GuestPreferences | null {
  if (preferences === null) return null;
  const entries = Object.entries(preferences)
    .map(([key, value]): [string, string] => [key.trim(), value.trim()])
    .filter(([key, value]) => key !== "" && value !== "");
  if (entries.length === 0) return null;
  if (entries.length > GUEST_PREFERENCES.maxEntries) {
    throw new GuestCommandError(
      `at most ${GUEST_PREFERENCES.maxEntries} preferences`,
      "invalid",
      "preferences",
    );
  }
  for (const [key, value] of entries) {
    if (
      [...key].length > GUEST_PREFERENCES.key.max ||
      [...value].length > GUEST_PREFERENCES.value.max
    ) {
      throw new GuestCommandError(
        "a preference is too long",
        "invalid",
        "preferences",
      );
    }
  }
  return Object.fromEntries(entries);
}

/**
 * Replaces a Guest's profile with what the dialog showed. A field left empty
 * is cleared, because the person who pressed Save saw it and emptied it; a
 * save that changes nothing answers an empty list and records nothing.
 */
export async function updateGuestWithin(
  tx: GuestWriteClient,
  guestId: string,
  edit: GuestEdit,
): Promise<GuestChangedField[]> {
  const reason = assertReason(edit.reason);
  const fullName = trimmed(edit.fullName);
  const email = blankToNull(edit.email)?.toLowerCase() ?? null;
  const phone = blankToNull(edit.phone);
  const notes = blankToNull(edit.accessibilityNotes);

  const nameLength = [...fullName].length;
  if (
    nameLength < GUEST_DETAILS.name.min ||
    nameLength > GUEST_DETAILS.name.max
  ) {
    throw new GuestCommandError(
      `a Guest's name must be between ${GUEST_DETAILS.name.min} and ${GUEST_DETAILS.name.max} characters`,
      "invalid",
      "fullName",
    );
  }
  if (
    email !== null &&
    ([...email].length < GUEST_DETAILS.email.min ||
      [...email].length > GUEST_DETAILS.email.max)
  ) {
    throw new GuestCommandError(
      "that is not an email address the Guest record can hold",
      "invalid",
      "email",
    );
  }
  if (phone !== null && [...phone].length > GUEST_DETAILS.phone.max) {
    throw new GuestCommandError(
      `a telephone number must be at most ${GUEST_DETAILS.phone.max} characters`,
      "invalid",
      "phone",
    );
  }
  if (notes !== null && [...notes].length > 2000) {
    throw new GuestCommandError(
      "accessibility notes are at most 2000 characters",
      "invalid",
      "accessibilityNotes",
    );
  }
  const preferences = normalizedPreferences(edit.preferences);
  const preferencesJson =
    preferences === null ? null : JSON.stringify(preferences);

  const rows = await command(
    "that Guest was not saved",
    () =>
      tx.$queryRaw<{ changed: GuestChangedField[] }[]>`
        select out_changed as "changed"
          from app.update_guest(
            ${guestId}::uuid, ${fullName}, ${email}, ${phone}, ${edit.gender},
            ${preferencesJson}::jsonb, ${notes}, ${edit.marketingConsent},
            ${reason})
      `,
  );
  return rows[0]?.changed ?? [];
}

export interface NewGuestNote {
  guestId: string;
  propertyId: string;
  visibility: GuestNoteVisibility;
  body: string;
}

/**
 * Appends a note, written at a Property by the caller. Whether the caller may
 * write one of this visibility is the insert policy's answer, which is the
 * read policy's: nobody writes a note they could not read back.
 */
export async function addNoteWithin(
  tx: GuestWriteClient,
  note: NewGuestNote,
): Promise<string> {
  const body = trimmed(note.body);
  const length = [...body].length;
  if (length < 1 || length > GUEST_NOTE.max) {
    throw new GuestCommandError(
      `a note is between 1 and ${GUEST_NOTE.max} characters`,
      "note",
      "note",
    );
  }
  if (!GUEST_NOTE_VISIBILITIES.includes(note.visibility)) {
    throw new GuestCommandError(
      "that is not a visibility a note can have",
      "invalid",
      "note",
    );
  }

  const rows = await command(
    "that note was not saved",
    () =>
      tx.$queryRaw<{ id: string }[]>`
        insert into public.guest_notes
          (organization_id, property_id, guest_id, visibility, body, author_user_id)
        select guest.organization_id, ${note.propertyId}::uuid, guest.id,
               ${note.visibility}, ${body}, app.current_user_id()
          from public.guests as guest
         where guest.id = ${note.guestId}::uuid
        returning id
      `,
  );
  const [row] = rows;
  if (!row) {
    throw new GuestCommandError(
      "that note was not saved",
      "not_permitted",
      "note",
    );
  }
  return row.id;
}

/** Sets or releases a legal hold, with the reason the audit record keeps. */
export async function setLegalHoldWithin(
  tx: GuestWriteClient,
  guestId: string,
  hold: boolean,
  reason: string,
): Promise<void> {
  const explanation = assertReason(reason);
  await command(
    "the legal hold was not changed",
    () =>
      tx.$queryRaw`
        select 1 as "done"
          from app.set_guest_legal_hold(${guestId}::uuid, ${hold}, ${explanation})
      `,
  );
}

export interface Anonymized {
  /** Notes whose body was replaced. */
  notesErased: number;
}

/**
 * Erases what identifies a Guest under KVKK. Refused for a legal hold and for
 * a booking, a stay or a Folio the business still owes something to; money,
 * history and the audit log are never touched.
 */
export async function anonymizeGuestWithin(
  tx: GuestWriteClient,
  guestId: string,
  reason: string,
): Promise<Anonymized> {
  const explanation = assertReason(reason);
  const rows = await command(
    "that Guest was not anonymized",
    () =>
      tx.$queryRaw<{ notesErased: number }[]>`
        select out_notes_erased as "notesErased"
          from app.anonymize_guest(${guestId}::uuid, ${explanation})
      `,
  );
  return { notesErased: rows[0]?.notesErased ?? 0 };
}

export type MergeConflict =
  "retired" | "gender_differs" | "duplicate_has_portal_login" | "legal_hold";

export interface MergePreview {
  organizationId: string;
  reservations: number;
  stays: number;
  folios: number;
  serviceRequests: number;
  notes: number;
  portalInvitations: number;
  duplicateHasParticulars: boolean;
  conflicts: MergeConflict[];
}

/** What merging the duplicate into the survivor would move; changes nothing. */
export async function previewMergeWithin(
  tx: GuestWriteClient,
  survivorGuestId: string,
  duplicateGuestId: string,
): Promise<MergePreview> {
  const rows = await command(
    "those Guests cannot be previewed",
    () =>
      tx.$queryRaw<MergePreview[]>`
        select out_organization_id     as "organizationId",
               out_reservations        as "reservations",
               out_stays               as "stays",
               out_folios              as "folios",
               out_service_requests    as "serviceRequests",
               out_notes               as "notes",
               out_portal_invitations  as "portalInvitations",
               out_has_particulars     as "duplicateHasParticulars",
               out_conflicts           as "conflicts"
          from app.preview_guest_merge(${survivorGuestId}::uuid, ${duplicateGuestId}::uuid)
      `,
  );
  const [row] = rows;
  if (!row) {
    throw new GuestCommandError(
      "those Guests cannot be previewed",
      "not_permitted",
    );
  }
  return row;
}

export interface Merged {
  reservations: number;
  serviceRequests: number;
  notes: number;
}

/**
 * Merges a duplicate into a survivor, after a person has read the preview and
 * written a reason. Re-points; never deletes a row.
 */
export async function mergeGuestsWithin(
  tx: GuestWriteClient,
  survivorGuestId: string,
  duplicateGuestId: string,
  reason: string,
): Promise<Merged> {
  const explanation = assertReason(reason);
  const rows = await command(
    "those Guests were not merged",
    () =>
      tx.$queryRaw<Merged[]>`
        select out_reservations     as "reservations",
               out_service_requests as "serviceRequests",
               out_notes            as "notes"
          from app.merge_guests(${survivorGuestId}::uuid, ${duplicateGuestId}::uuid, ${explanation})
      `,
  );
  const [row] = rows;
  if (!row) {
    throw new GuestCommandError(
      "those Guests were not merged",
      "not_permitted",
    );
  }
  return row;
}

export type DuplicateReason =
  "same_phone" | "same_name" | "last_name_and_domain";

export interface DuplicateSide {
  guestId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  reservationCount: number;
}

export interface DuplicateCandidate {
  first: DuplicateSide;
  second: DuplicateSide;
  reasons: DuplicateReason[];
}

/**
 * Pairs of Guests who may be one person, with what raised each. A suggestion
 * and nothing more (blueprint 18.7): nothing merges until somebody does.
 */
export async function listDuplicateCandidatesWithin(
  tx: GuestWriteClient,
  organizationId: string,
): Promise<DuplicateCandidate[]> {
  const rows = await command(
    "duplicates cannot be listed",
    () =>
      tx.$queryRaw<
        {
          reasons: DuplicateReason[];
          aId: string;
          aName: string;
          aEmail: string | null;
          aPhone: string | null;
          aCount: number;
          bId: string;
          bName: string;
          bEmail: string | null;
          bPhone: string | null;
          bCount: number;
        }[]
      >`
        select candidate.out_reasons as "reasons",
               first.id as "aId", first.full_name as "aName",
               first.email as "aEmail", first.phone as "aPhone",
               (select count(*)::int from public.reservations as r
                 where r.guest_id = first.id) as "aCount",
               second.id as "bId", second.full_name as "bName",
               second.email as "bEmail", second.phone as "bPhone",
               (select count(*)::int from public.reservations as r
                 where r.guest_id = second.id) as "bCount"
          from app.find_guest_duplicate_candidates(${organizationId}::uuid) as candidate
          join public.guests as first on first.id = candidate.out_guest_id
          join public.guests as second on second.id = candidate.out_other_guest_id
      `,
  );
  return rows.map((row) => ({
    reasons: row.reasons,
    first: {
      guestId: row.aId,
      fullName: row.aName,
      email: row.aEmail,
      phone: row.aPhone,
      reservationCount: row.aCount,
    },
    second: {
      guestId: row.bId,
      fullName: row.bName,
      email: row.bEmail,
      phone: row.bPhone,
      reservationCount: row.bCount,
    },
  }));
}

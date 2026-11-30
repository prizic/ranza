import type { Gender } from "@ranza/core";
import {
  FOLD_FROM,
  FOLD_TO,
  MIN_NAME_CHARACTERS,
  MIN_NUMBER_DIGITS,
  PHONE_TAIL_DIGITS,
} from "./folding";
import type { GuestWriteClient } from "./write";

/**
 * Reading a Guest as a whole: the directory, the profile, the notes and the
 * privacy state (blueprint 4.6, 18.7; ADR 0071).
 *
 * Reads only. Nothing here asks whether the caller may see a row: the policies
 * do, and the one read a policy cannot narrow by column — why a Guest is under
 * a legal hold — goes through `app.guest_privacy_status()`, which asks
 * `guests.privacy_manage` itself.
 */

/** How a Guest stands in the directory's filter. */
export type GuestDirectoryStatus =
  "active" | "legal_hold" | "anonymized" | "all";

export interface GuestDirectoryQuery {
  organizationId: string;
  /** A name, an email address or a telephone number; empty lists everybody. */
  text: string;
  status: GuestDirectoryStatus;
  /** At most this many rows come back; the total is counted apart. */
  limit: number;
}

export interface GuestDirectoryEntry {
  guestId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  legalHold: boolean;
  anonymized: boolean;
  /** Bookings at Properties the caller reaches. */
  reservationCount: number;
}

export interface GuestDirectoryPage {
  entries: GuestDirectoryEntry[];
  /** Everything the filter matches, which is more than `entries` when it is capped. */
  total: number;
}

/** Most rows one directory page returns. */
export const GUEST_DIRECTORY_LIMIT = 50;

export async function searchDirectoryWithin(
  tx: GuestWriteClient,
  query: GuestDirectoryQuery,
): Promise<GuestDirectoryPage> {
  const limit = Math.min(Math.max(Math.trunc(query.limit), 1), 200);
  const text = query.text.trim();

  const rows = await tx.$queryRaw<(GuestDirectoryEntry & { total: number })[]>`
    with typed as (
      select
        lower(translate(normalize(${text}::text, NFC),
                        ${FOLD_FROM}::text, ${FOLD_TO}::text)) as words,
        right(regexp_replace(
          lower(translate(${text}::text, ${FOLD_FROM}::text, ${FOLD_TO}::text)),
          '[^0-9]', '', 'g'), ${PHONE_TAIL_DIGITS}::int) as number
    ),
    matched as (
      select guest.id,
             guest.full_name,
             guest.email,
             guest.phone,
             guest.legal_hold,
             guest.anonymized_at
        from public.guests as guest
        cross join typed
       where guest.organization_id = ${query.organizationId}::uuid
         and guest.merged_into_guest_id is null
         and case ${query.status}::text
               when 'active' then guest.anonymized_at is null
               when 'legal_hold' then guest.legal_hold
               when 'anonymized' then guest.anonymized_at is not null
               else true
             end
         and (
           ${text}::text = ''
           or (char_length(typed.words) >= ${MIN_NAME_CHARACTERS}::int
               and position(typed.words in lower(translate(
                     normalize(guest.full_name || ' ' || coalesce(guest.email, ''), NFC),
                     ${FOLD_FROM}::text, ${FOLD_TO}::text))) > 0)
           or (char_length(typed.number) >= ${MIN_NUMBER_DIGITS}::int
               and position(typed.number in regexp_replace(
                     coalesce(guest.phone, ''), '[^0-9]', '', 'g')) > 0)
         )
    )
    select matched.id                                    as "guestId",
           matched.full_name                             as "fullName",
           matched.email                                 as "email",
           matched.phone                                 as "phone",
           matched.legal_hold                            as "legalHold",
           (matched.anonymized_at is not null)           as "anonymized",
           (select count(*)::int
              from public.reservations as booking
             where booking.guest_id = matched.id)        as "reservationCount",
           (select count(*)::int from matched)           as "total"
      from matched
     order by matched.full_name, matched.id
     limit ${limit}::int
  `;

  return {
    entries: rows.map((row) => ({
      guestId: row.guestId,
      fullName: row.fullName,
      email: row.email,
      phone: row.phone,
      legalHold: row.legalHold,
      anonymized: row.anonymized,
      reservationCount: row.reservationCount,
    })),
    total: rows[0]?.total ?? 0,
  };
}

/** What the desk keeps about how a Guest likes to be received. */
export type GuestPreferences = Record<string, string>;

export interface GuestProfile {
  guestId: string;
  organizationId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  gender: Gender | null;
  preferences: GuestPreferences | null;
  accessibilityNotes: string | null;
  marketingConsent: boolean;
  /** ISO instant, null when consent never changed from its default. */
  consentRecordedAt: string | null;
  legalHold: boolean;
  /** ISO instant, null for a Guest who has not been erased. */
  anonymizedAt: string | null;
  /** The survivor, when staff found this Guest to be a duplicate. */
  mergedIntoGuestId: string | null;
  createdAt: string;
}

/** `to_char`'s picture of an instant in UTC, so a timestamp crosses to the browser as a string. */
const INSTANT = 'YYYY-MM-DD"T"HH24:MI:SS"Z"';

/** A Guest by id, or null when none is in reach: the policy hides the row. */
export async function readProfileWithin(
  tx: GuestWriteClient,
  guestId: string,
): Promise<GuestProfile | null> {
  const rows = await tx.$queryRaw<
    (Omit<GuestProfile, "preferences"> & { preferences: unknown })[]
  >`
    select guest.id                          as "guestId",
           guest.organization_id             as "organizationId",
           guest.full_name                   as "fullName",
           guest.email                       as "email",
           guest.phone                       as "phone",
           guest.gender                      as "gender",
           guest.preferences_json            as "preferences",
           guest.accessibility_notes         as "accessibilityNotes",
           guest.marketing_consent           as "marketingConsent",
           to_char(guest.consent_recorded_at at time zone 'utc',
                   ${INSTANT}::text)         as "consentRecordedAt",
           guest.legal_hold                  as "legalHold",
           to_char(guest.anonymized_at at time zone 'utc',
                   ${INSTANT}::text)         as "anonymizedAt",
           guest.merged_into_guest_id        as "mergedIntoGuestId",
           to_char(guest.created_at at time zone 'utc',
                   ${INSTANT}::text)         as "createdAt"
      from public.guests as guest
     where guest.id = ${guestId}::uuid
  `;
  const [row] = rows;
  return row ? { ...row, preferences: asPreferences(row.preferences) } : null;
}

/** The stored object as strings only: anything else was not written by this module. */
function asPreferences(value: unknown): GuestPreferences | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );
  return entries.length === 0 ? null : Object.fromEntries(entries);
}

/** The people a note may be written for. */
export type GuestNoteVisibility = "front_desk" | "management" | "finance";

export const GUEST_NOTE_VISIBILITIES: readonly GuestNoteVisibility[] = [
  "front_desk",
  "management",
  "finance",
];

/** Bounds of a note, the table's own. */
export const GUEST_NOTE = { max: 2000 } as const;

export interface GuestNote {
  noteId: string;
  visibility: GuestNoteVisibility;
  body: string;
  propertyId: string;
  /** The part of the writer's address before the `@`: who, without an address. */
  authorLabel: string;
  writtenByViewer: boolean;
  createdAt: string;
  /** True once anonymization has replaced what was written. */
  removed: boolean;
}

/** What replaced a note's body when its Guest was erased (`app.anonymize_guest`). */
const REMOVED_BODY = "[removed under KVKK]";

/** The notes the caller may read, newest first; the policy chooses which. */
export async function listNotesWithin(
  tx: GuestWriteClient,
  guestId: string,
): Promise<GuestNote[]> {
  const rows = await tx.$queryRaw<Omit<GuestNote, "removed">[]>`
    select note.id                                    as "noteId",
           note.visibility                            as "visibility",
           note.body                                  as "body",
           note.property_id                           as "propertyId",
           coalesce(split_part(author.email, '@', 1), '') as "authorLabel",
           (note.author_user_id = app.current_user_id()) as "writtenByViewer",
           to_char(note.created_at at time zone 'utc',
                   ${INSTANT}::text)                  as "createdAt"
      from public.guest_notes as note
      left join public.users as author on author.id = note.author_user_id
     where note.guest_id = ${guestId}::uuid
     order by note.created_at desc, note.id desc
  `;
  return rows.map((row) => ({ ...row, removed: row.body === REMOVED_BODY }));
}

/** Where a Guest stands under KVKK, for somebody who may manage privacy. */
export interface GuestPrivacy {
  legalHold: boolean;
  legalHoldReason: string | null;
  marketingConsent: boolean;
  consentRecordedAt: string | null;
  anonymizedAt: string | null;
}

/** Null for a caller without `guests.privacy_manage`, and for a Guest out of reach. */
export async function readPrivacyWithin(
  tx: GuestWriteClient,
  guestId: string,
): Promise<GuestPrivacy | null> {
  const rows = await tx.$queryRaw<GuestPrivacy[]>`
    select out_legal_hold                as "legalHold",
           out_legal_hold_reason         as "legalHoldReason",
           out_marketing_consent         as "marketingConsent",
           to_char(out_consent_recorded_at at time zone 'utc',
                   ${INSTANT}::text)     as "consentRecordedAt",
           to_char(out_anonymized_at at time zone 'utc',
                   ${INSTANT}::text)     as "anonymizedAt"
      from app.guest_privacy_status(${guestId}::uuid)
  `;
  return rows[0] ?? null;
}

/** One booking, and the Stay it became, on a Guest's history. */
export interface GuestBooking {
  reservationId: string;
  reference: string;
  propertyId: string;
  propertyName: string;
  unitName: string;
  status: string;
  /** `YYYY-MM-DD` on the Property's calendar. */
  startsOn: string;
  endsOn: string | null;
  adults: number;
  children: number;
  bookingSource: string;
  /** The stay's own state once there is one; null for a booking that never arrived. */
  stayStatus: string | null;
  stayStartsOn: string | null;
  stayEndsOn: string | null;
  groupCode: string | null;
  groupName: string | null;
}

/** A Folio of the Guest's, with what it stands at. Money in minor units. */
export interface GuestFolio {
  folioId: string;
  reference: string;
  propertyName: string;
  currency: string;
  status: string;
  balanceMinor: number;
}

export interface GuestServiceRequest {
  requestId: string;
  number: number;
  propertyId: string;
  title: string;
  category: string;
  priority: string;
  status: string;
  reportedAt: string;
}

export interface GuestHistory {
  bookings: GuestBooking[];
  /** Null for a caller without `finance.manage_folio`: not an empty list, a list they may not read. */
  folios: GuestFolio[] | null;
  serviceRequests: GuestServiceRequest[];
}

const HISTORY_LIMIT = 100;

/**
 * Everything a Guest has been booked into, owed and asked for, at the
 * Properties the caller reaches. The policies on each table choose the rows;
 * the Folios are chosen again here by `finance.manage_folio`, because a desk
 * that reads a Guest's bookings has no job reading what they owe.
 */
export async function readHistoryWithin(
  tx: GuestWriteClient,
  guestId: string,
): Promise<GuestHistory> {
  const bookings = await tx.$queryRaw<GuestBooking[]>`
    select reservation.id                              as "reservationId",
           reservation.reference                       as "reference",
           property.id                                 as "propertyId",
           property.name                               as "propertyName",
           unit.name                                   as "unitName",
           reservation.status                          as "status",
           to_char(reservation.starts_on, 'YYYY-MM-DD') as "startsOn",
           to_char(reservation.ends_on, 'YYYY-MM-DD')   as "endsOn",
           reservation.adults::int                     as "adults",
           reservation.children::int                   as "children",
           reservation.booking_source                  as "bookingSource",
           stay.status                                 as "stayStatus",
           to_char(stay.starts_on, 'YYYY-MM-DD')        as "stayStartsOn",
           to_char(stay.ends_on, 'YYYY-MM-DD')          as "stayEndsOn",
           booking_group.group_code                    as "groupCode",
           booking_group.group_name                    as "groupName"
      from public.reservations as reservation
      join public.properties as property on property.id = reservation.property_id
      join public.accommodation_units as unit
        on unit.id = reservation.accommodation_unit_id
      left join public.stays as stay
        on stay.reservation_id = reservation.id
       and stay.status in ('in_house', 'departed')
      left join public.booking_groups as booking_group
        on booking_group.id = reservation.booking_group_id
     where reservation.guest_id = ${guestId}::uuid
     order by reservation.starts_on desc, reservation.created_at desc
     limit ${HISTORY_LIMIT}::int
  `;

  const [{ mayReadFolios } = { mayReadFolios: false }] = await tx.$queryRaw<
    { mayReadFolios: boolean }[]
  >`
    select app.has_organization_permission(guest.organization_id, 'finance.manage_folio')
             as "mayReadFolios"
      from public.guests as guest
     where guest.id = ${guestId}::uuid
  `;

  const folios = mayReadFolios
    ? (
        await tx.$queryRaw<
          (Omit<GuestFolio, "balanceMinor"> & { balance: string })[]
        >`
          select folio.id                              as "folioId",
                 reservation.reference                 as "reference",
                 property.name                         as "propertyName",
                 trim(folio.currency)                  as "currency",
                 folio.status                          as "status",
                 coalesce(sum(line.amount_minor), 0)::text as "balance"
            from public.folios as folio
            join public.stays as stay on stay.id = folio.stay_id
            join public.reservations as reservation on reservation.id = stay.reservation_id
            join public.properties as property on property.id = folio.property_id
            left join public.folio_lines as line on line.folio_id = folio.id
           where reservation.guest_id = ${guestId}::uuid
           group by folio.id, reservation.reference, property.name,
                    folio.currency, folio.status, folio.created_at
           order by folio.created_at desc
           limit ${HISTORY_LIMIT}::int
        `
      ).map(({ balance, ...folio }) => ({
        ...folio,
        balanceMinor: Number(balance),
      }))
    : null;

  const serviceRequests = await tx.$queryRaw<GuestServiceRequest[]>`
    select request.id                         as "requestId",
           request.number                     as "number",
           request.property_id                as "propertyId",
           request.title                      as "title",
           request.category                   as "category",
           request.priority                   as "priority",
           request.status                     as "status",
           to_char(request.reported_at at time zone 'utc', ${INSTANT}::text)
                                              as "reportedAt"
      from public.service_requests as request
     where request.guest_id = ${guestId}::uuid
     order by request.reported_at desc
     limit ${HISTORY_LIMIT}::int
  `;

  return { bookings, folios, serviceRequests };
}

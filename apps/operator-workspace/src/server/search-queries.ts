import { FOLIO_CAPABILITY } from "@ranza/folios";
import type { TenantClient } from "@ranza/db";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import { MAINTENANCE_CAPABILITY } from "@ranza/maintenance";
import { FRONT_DESK_CAPABILITY } from "@ranza/reservations";
import { FRONT_DESK_WORK, MAINTENANCE_WORK, ROOM_WORK } from "../lib/screens";

/**
 * The five searches, as they read inside a tenant transaction. Kept apart from
 * `search.ts` so an integration test can run them against a real database
 * without the session, the composition root or `server-only`; the caller
 * supplies the transaction, which is where the viewer's identity lives.
 */

export const SEARCH_PER_CATEGORY = 5;

export const SEARCH_CATEGORIES = [
  "guests",
  "reservations",
  "units",
  "folios",
  "maintenance",
] as const;
export type SearchCategory = (typeof SEARCH_CATEGORIES)[number];

export interface SearchHit {
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}

export type SearchResults = Record<SearchCategory, SearchHit[]>;

export function emptyResults(): SearchResults {
  return {
    guests: [],
    reservations: [],
    units: [],
    folios: [],
    maintenance: [],
  };
}

const FINANCE_PERMISSION = "finance.manage_folio";

/** `%`, `_` and the escape itself are text here, not wildcards. */
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

interface Row {
  id: string;
  title: string;
  subtitle: string | null;
}

/** The TenantClient plus the raw query tag a Prisma transaction carries. */
export interface SearchTransaction extends TenantClient {
  $queryRaw<T>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T>;
}

export async function searchInTransaction(
  tx: SearchTransaction,
  input: { propertyId: string; pattern: string; locale: SupportedLocale },
): Promise<SearchResults> {
  const { pattern } = input;
  const property = input.propertyId;
  const link = (segment: string, query: string): string =>
    `${localizeHref(input.locale, segment)}?property=${property}${query}`;

  const guests = await tx.$queryRaw<Row[]>`
    select guest.id::text as id, guest.full_name as title,
           nullif(concat_ws(' · ', guest.email, guest.phone), '') as subtitle
      from public.properties as scope
      join public.guests as guest
        on guest.organization_id = scope.organization_id
     where scope.id = ${property}::uuid
       and app.can_use_capability(scope.id,
             ${FRONT_DESK_CAPABILITY.moduleKey},
             ${FRONT_DESK_CAPABILITY.capabilityKey})
       and exists (
         select 1 from unnest(${[...FRONT_DESK_WORK]}::text[]) as work (permission)
          where app.has_organization_permission(
                  scope.organization_id, work.permission))
       and (guest.full_name ilike ${pattern} escape '\\'
            or guest.email ilike ${pattern} escape '\\'
            or guest.phone ilike ${pattern} escape '\\')
     order by guest.full_name, guest.id
     limit ${SEARCH_PER_CATEGORY}::int
  `;

  const reservations = await tx.$queryRaw<Row[]>`
    select reservation.id::text as id,
           concat_ws(' · ', reservation.reference, guest.full_name) as title,
           nullif(concat_ws(' · ', unit.name,
             to_char(reservation.starts_on, 'YYYY-MM-DD')), '') as subtitle
      from public.reservations as reservation
      join public.properties as scope on scope.id = reservation.property_id
      join public.guests as guest on guest.id = reservation.guest_id
      join public.accommodation_units as unit
        on unit.id = reservation.accommodation_unit_id
     where reservation.property_id = ${property}::uuid
       and app.can_use_capability(scope.id,
             ${FRONT_DESK_CAPABILITY.moduleKey},
             ${FRONT_DESK_CAPABILITY.capabilityKey})
       and exists (
         select 1 from unnest(${[...FRONT_DESK_WORK]}::text[]) as work (permission)
          where app.has_organization_permission(
                  scope.organization_id, work.permission))
       and (reservation.reference ilike ${pattern} escape '\\'
            or guest.full_name ilike ${pattern} escape '\\')
     order by reservation.starts_on desc, reservation.id
     limit ${SEARCH_PER_CATEGORY}::int
  `;

  const units = await tx.$queryRaw<Row[]>`
    select unit.id::text as id,
           concat_ws(' · ', room.name, unit.name) as title,
           unit.status as subtitle
      from public.accommodation_units as unit
      join public.properties as scope on scope.id = unit.property_id
      left join public.accommodation_units as room on room.id = unit.parent_id
     where unit.property_id = ${property}::uuid
       and app.can_use_capability(scope.id,
             ${FRONT_DESK_CAPABILITY.moduleKey},
             ${FRONT_DESK_CAPABILITY.capabilityKey})
       and exists (
         select 1 from unnest(${[...ROOM_WORK]}::text[]) as work (permission)
          where app.has_organization_permission(
                  scope.organization_id, work.permission))
       and (unit.name ilike ${pattern} escape '\\'
            or room.name ilike ${pattern} escape '\\')
     order by room.name nulls first, unit.name, unit.id
     limit ${SEARCH_PER_CATEGORY}::int
  `;

  const folios = await tx.$queryRaw<Row[]>`
    select folio.id::text as id,
           coalesce(nullif(guest.full_name, ''), folio.folio_label) as title,
           concat_ws(' · ', reservation.reference, folio.folio_label,
                     folio.status) as subtitle
      from public.folios as folio
      join public.properties as scope on scope.id = folio.property_id
      join public.stays as stay on stay.id = folio.stay_id
      left join public.reservations as reservation
        on reservation.id = stay.reservation_id
      left join public.guests as guest on guest.id = reservation.guest_id
     where folio.property_id = ${property}::uuid
       and app.can_use_capability(scope.id,
             ${FOLIO_CAPABILITY.moduleKey},
             ${FOLIO_CAPABILITY.capabilityKey})
       and app.has_organization_permission(
             scope.organization_id, ${FINANCE_PERMISSION})
       and (guest.full_name ilike ${pattern} escape '\\'
            or reservation.reference ilike ${pattern} escape '\\'
            or folio.folio_label ilike ${pattern} escape '\\'
            or folio.billing_party_name ilike ${pattern} escape '\\')
     order by folio.status = 'open' desc, folio.created_at desc, folio.id
     limit ${SEARCH_PER_CATEGORY}::int
  `;

  const maintenance = await tx.$queryRaw<Row[]>`
    select request.id::text as id,
           concat('#', request.number, ' ', request.title) as title,
           request.status as subtitle
      from public.maintenance_requests as request
      join public.properties as scope on scope.id = request.property_id
     where request.property_id = ${property}::uuid
       and app.can_use_capability(scope.id,
             ${MAINTENANCE_CAPABILITY.moduleKey},
             ${MAINTENANCE_CAPABILITY.capabilityKey})
       and exists (
         select 1 from unnest(${[...MAINTENANCE_WORK]}::text[]) as work (permission)
          where app.has_organization_permission(
                  scope.organization_id, work.permission))
       and (request.title ilike ${pattern} escape '\\'
            or concat('#', request.number) ilike ${pattern} escape '\\')
     order by request.reported_at desc, request.id
     limit ${SEARCH_PER_CATEGORY}::int
  `;

  const found: SearchResults = {
    guests: guests.map((row) => ({
      ...row,
      href:
        localizeHref(input.locale, `guests/${row.id}`) +
        `?property=${property}`,
    })),
    reservations: reservations.map((row) => ({
      ...row,
      href: link("reservations", `&open=${row.id}`),
    })),
    units: units.map((row) => ({
      ...row,
      href: link("rooms", `&unit=${row.id}`),
    })),
    folios: folios.map((row) => ({
      ...row,
      href: link("finance", `&folio=${row.id}`),
    })),
    maintenance: maintenance.map((row) => ({
      ...row,
      href: link("maintenance", `&request=${row.id}`),
    })),
  };
  return found;
}

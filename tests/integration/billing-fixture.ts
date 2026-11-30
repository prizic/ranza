/**
 * What the billing suites share: one billed Property with a manager and a
 * front desk, a way to check a Guest in, and a way to remove it all again.
 *
 * Money history is append-only by trigger, so a suite cannot delete what it
 * wrote the ordinary way. Replica mode is the one way a table owner suspends
 * triggers, it is for fixtures and for nothing the product does, and it is why
 * the removal walks every table that carries an Organization instead of
 * naming them: a table added by a later migration is cleaned up too.
 */
import { randomUUID } from "node:crypto";
import { FOLIO_CAPABILITY } from "../../packages/ranza/folios/src";
import {
  createReservationsModule,
  FRONT_DESK_CAPABILITY,
} from "../../packages/ranza/reservations/src";

interface OwnerClient {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T>;
  $transaction<T>(
    run: (tx: {
      $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
    }) => Promise<T>,
  ): Promise<T>;
}

export interface BillingFixture {
  organizationId: string;
  /** A second Organization, whose manager is `outsiderId`. */
  otherOrganizationId: string;
  propertyId: string;
  /** Holds every billing permission: the shipped manager role. */
  managerId: string;
  /** The shipped front desk: takes payments, cannot take money off a bill. */
  deskId: string;
  /** Another Organization's manager. */
  outsiderId: string;
  unitIds: string[];
}

/** Ids share a prefix per suite, so suites never meet one another's rows. */
export function billingFixtureIds(prefix: string, units = 6): BillingFixture {
  const id = (kind: number, n: number) =>
    `${prefix}00000${kind}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  return {
    organizationId: id(2, 1),
    otherOrganizationId: id(2, 2),
    propertyId: id(3, 1),
    managerId: id(1, 1),
    deskId: id(1, 2),
    outsiderId: id(1, 3),
    unitIds: Array.from({ length: units }, (_, index) => id(4, 10 + index)),
  };
}

export async function seedBilling(
  owner: OwnerClient,
  fixture: BillingFixture,
  label: string,
): Promise<void> {
  const {
    organizationId,
    otherOrganizationId,
    propertyId,
    managerId,
    deskId,
    outsiderId,
  } = fixture;
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values
       ($1,$4),($2,$5),($3,$6) on conflict (id) do nothing`,
    managerId,
    deskId,
    outsiderId,
    `${label}-manager@example.test`,
    `${label}-desk@example.test`,
    `${label}-outsider@example.test`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status) values
       ($1,$3,'active'),($2,$4,'active') on conflict (id) do nothing`,
    organizationId,
    otherOrganizationId,
    `${label} Organization`,
    `${label} Other`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone, currency)
     values ($1,$2,$3,'Europe/Istanbul','TRY') on conflict (id) do nothing`,
    propertyId,
    organizationId,
    `${label} Property`,
  );
  await owner.$executeRawUnsafe(
    `insert into public.accommodation_units
       (id, property_id, organization_id, name, unit_type, capacity)
     select unit_id, $2::uuid, $3::uuid, $4 || '-' || (100 + ordinality), 'room', 2
       from unnest($1::uuid[]) with ordinality as unit (unit_id, ordinality)
     on conflict (id) do nothing`,
    fixture.unitIds,
    propertyId,
    organizationId,
    label.slice(0, 4).toUpperCase(),
  );
  await owner.$executeRawUnsafe(
    `insert into public.subscriptions (organization_id, status)
     values ($1,'active'),($2,'active') on conflict (organization_id) do nothing`,
    organizationId,
    otherOrganizationId,
  );
  await owner.$executeRawUnsafe(
    `insert into public.entitlements (organization_id, module_key, status) values
       ($1,$3,'active'),($1,$4,'active'),($2,$3,'active'),($2,$4,'active')
     on conflict (organization_id, module_key) do nothing`,
    organizationId,
    otherOrganizationId,
    FRONT_DESK_CAPABILITY.moduleKey,
    FOLIO_CAPABILITY.moduleKey,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled) values
       ($1,$2,$3,true),($1,$2,$4,true)
     on conflict (property_id, capability_key) do nothing`,
    propertyId,
    organizationId,
    FRONT_DESK_CAPABILITY.capabilityKey,
    FOLIO_CAPABILITY.capabilityKey,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, access_scope) values
       ($1,$2,'manager','organization_wide'),
       ($1,$3,'front_desk','organization_wide'),
       ($4,$5,'manager','organization_wide')
     on conflict (organization_id, user_id) do nothing`,
    organizationId,
    managerId,
    deskId,
    otherOrganizationId,
    outsiderId,
  );
}

/**
 * A Guest arriving today and checked in through the module, so the Folio is
 * the one a real check-in opens. The date is the database's, in the
 * Property's own zone, which is what the arrivals query compares against.
 */
export async function checkInGuest(
  owner: OwnerClient,
  reservations: ReturnType<typeof createReservationsModule>,
  fixture: BillingFixture,
  unitId: string,
  guestName: string,
): Promise<{ reservationId: string; stayId: string; folioId: string }> {
  const reservationId = randomUUID();
  await owner.$executeRawUnsafe(
    `with guest as (
       insert into public.guests (organization_id, full_name)
       values ($2::uuid, $5) returning id
     )
     insert into public.reservations
       (id, organization_id, property_id, accommodation_unit_id,
        guest_id, stay_type, status, starts_on, ends_on)
     select $1::uuid, $2::uuid, $3::uuid, $4::uuid, guest.id, 'guest', 'confirmed',
            app.property_today(property.id), app.property_today(property.id) + 3
       from public.properties as property, guest
      where property.id = $3::uuid`,
    reservationId,
    fixture.organizationId,
    fixture.propertyId,
    unitId,
    guestName,
  );
  const stay = await reservations.checkIn(fixture.managerId, reservationId);
  if (!stay.folioId) throw new Error("check-in opened no Folio");
  return {
    reservationId,
    stayId: stay.stayId,
    folioId: stay.folioId,
  };
}

/** Every row of every table that names these Organizations, and the Organizations. */
export async function removeBilling(
  owner: OwnerClient,
  organizationIds: readonly string[],
  userIds: readonly string[],
): Promise<void> {
  const tables = await owner.$queryRawUnsafe<{ qualified: string }[]>(
    `select format('%I.%I', c.table_schema, c.table_name) as qualified
       from information_schema.columns as c
       join information_schema.tables as t
         on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.column_name = 'organization_id' and t.table_type = 'BASE TABLE'
        and c.table_schema not in ('pg_catalog', 'information_schema')`,
  );
  await owner.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`set local session_replication_role = replica`);
    for (const { qualified } of tables) {
      await tx.$executeRawUnsafe(
        `delete from ${qualified} where organization_id = any($1::uuid[])`,
        organizationIds,
      );
    }
    await tx.$executeRawUnsafe(
      `delete from public.organizations where id = any($1::uuid[])`,
      organizationIds,
    );
    await tx.$executeRawUnsafe(
      `delete from public.users where id = any($1::uuid[])`,
      userIds,
    );
  });
}

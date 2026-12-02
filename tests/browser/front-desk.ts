import { randomUUID } from "node:crypto";

import {
  expect,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

import {
  layoutCookieName,
  type TodayLayout,
} from "../../apps/operator-workspace/src/features/today/layouts/model";
import { psql } from "./local-database";

/**
 * What every front-desk browser test needs before it can look at anything: the
 * seeded Staff Member, a Property of the tests' own to work in, and a signed-in
 * page.
 *
 * Shared rather than copied, because the Property is created once and reused by
 * every run — two copies of that statement would be two Properties the moment
 * one of them was edited.
 */

/** From `scripts/db-seed-dev.mjs`, which is the only thing that creates it. */
export const EMAIL = "deniz@example.test";
export const PASSWORD = "correct-horse-battery-staple";

/**
 * Two more people in the seeded Organization, made by `seed.setup.ts`: one
 * holding the shipped Front desk role, who may read the roster and change
 * nothing on it, and an Owner. The seeded Staff Member is a Manager.
 */
export const DESK_EMAIL = "e2e-front-desk@example.test";
export const OWNER_EMAIL = "e2e-owner@example.test";

/**
 * A Housekeeping colleague, made by `seed.setup.ts` for the portfolio: the
 * shipped role that does not hold `finance.manage_folio`, reaching the
 * portfolio Property and one demo Property and no other.
 */
export const HOUSEKEEPER_EMAIL = "e2e-housekeeper@example.test";

/** Kept away from the demo Property, and named so nobody mistakes it for one. */
const TEST_PROPERTY = "E2E Test Property";

/**
 * A Property of the browser tests' own.
 *
 * Created once, in the Organization the seeded Staff Member belongs to, so the
 * rows every run leaves behind land somewhere a person is not looking. The demo
 * Property is what `pnpm dev` opens on, and arrivals nobody arranged
 * accumulating on it is a demonstration getting worse each week.
 *
 * Named so it sorts after the demo Properties, because the workspace opens on
 * the first by name and this one has no business being it.
 */
export function testProperty(): string {
  // Today for the Property switcher, front_desk for the screen itself. Finance
  // as well, so a check-in opens a Folio: the refusal that matters most on this
  // screen is the one a charge causes, and without a Folio there is nowhere to
  // put one. And staff_administration, because the roster is the other screen
  // a browser test signs in to look at; housekeeping for the board; and
  // configuration for the settings screen.
  return aPropertyOfTheTests(TEST_PROPERTY, {
    today: true,
    front_desk: true,
    finance: true,
    staff_administration: true,
    housekeeping: true,
    // Maintenance, for its board and the Rooms hand-over.
    maintenance: true,
    configuration: true,
    // Inventory, for its four tabs.
    inventory: true,
    // Procurement, for its five tabs and the stock a receipt puts on the shelf.
    procurement: true,
  });
}

/**
 * A second Property of the tests' own, where housekeeping is switched off
 * (HK-S1-24): the case in which a screen once showed another Property's rooms
 * under this one's name. Its front desk is on, so it is a Property the viewer
 * plainly reaches and the switcher lists.
 */
export function propertyWithHousekeepingOff(): string {
  return aPropertyOfTheTests(`${TEST_PROPERTY} (housekeeping off)`, {
    today: true,
    front_desk: true,
    housekeeping: false,
  });
}

/**
 * A third Property of the tests' own, with Housekeeping on and Today off: one
 * a page lists and the shell's default never names on its own, which is what
 * let a bare URL show it under another Property's name (OA-S3-02).
 */
export function propertyWithTodayOff(): string {
  return aPropertyOfTheTests(`${TEST_PROPERTY} (Today off)`, {
    today: false,
    front_desk: true,
    housekeeping: true,
  });
}

/**
 * A Property of the tests' own that trades in euros, for the portfolio: beside
 * the lira Properties it is the second currency that must stay a line of its
 * own, and the second Property a Front desk Staff Member reaches (see the
 * portfolio step in seed.setup.ts), so a reader without
 * `finance.manage_folio` has something to compare.
 */
export function portfolioProperty(): string {
  const propertyId = aPropertyOfTheTests(`${TEST_PROPERTY} (portfolio)`, {
    today: true,
    front_desk: true,
    finance: true,
    maintenance: true,
    analytics: true,
  });
  psql(
    `update public.properties set currency = 'EUR'
      where id = '${propertyId}' and currency <> 'EUR'`,
  );
  return propertyId;
}

/**
 * The analytics capability switched on at the browser tests' own Property, so
 * the portfolio reads figures there instead of withholding it. Left on: a
 * Property with analytics is a Property the Analytics screen opens for.
 */
export function analyticsAtTheTestProperty(): void {
  psql(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     select id, organization_id, 'analytics', true
     from public.properties where id = '${testProperty()}'
     on conflict (property_id, capability_key) do update set enabled = true`,
  );
}

/**
 * A Property in an Organization the seeded Staff Member does not belong to,
 * with housekeeping on: a real id the viewer cannot reach, which a stale link,
 * or somebody else's, puts in `?property=`.
 */
export function aPropertyTheViewerDoesNotReach(): string {
  const propertyId = psql(
    `with existing_organization as (
       select id from public.organizations where name = 'E2E Other Organization'
     ), created_organization as (
       insert into public.organizations (name, status)
       select 'E2E Other Organization', 'active'
       where not exists (select 1 from existing_organization)
       returning id
     ), organization as (
       select id from existing_organization
       union all select id from created_organization
     ), existing as (
       select id from public.properties
       where organization_id = (select id from organization)
         and name = 'E2E Unreached Property'
     ), created as (
       insert into public.properties (organization_id, name)
       select (select id from organization), 'E2E Unreached Property'
       where not exists (select 1 from existing)
       returning id
     ), target as (
       select id from existing union all select id from created
     ), capability as (
       insert into public.property_capabilities
         (property_id, organization_id, capability_key, enabled)
       select target.id, (select id from organization), wanted.key, true
       from target, (values ('today'), ('housekeeping')) as wanted (key)
       where not exists (
         select 1 from public.property_capabilities as held
         where held.property_id = target.id
           and held.capability_key = wanted.key
       )
     )
     select id from target`,
  );
  expect(propertyId.split("\n").length).toBe(1);
  return propertyId;
}

/**
 * Finds or creates one of the tests' Properties by name, with the capabilities
 * it starts with. A capability already recorded is left as it is.
 */
function aPropertyOfTheTests(
  name: string,
  capabilities: Record<string, boolean>,
): string {
  const wanted = Object.entries(capabilities)
    .map(([key, enabled]) => `('${key}', ${enabled})`)
    .join(", ");
  const propertyId = psql(
    `with member as (
       select id from public.users where lower(email) = lower('${EMAIL}')
     ), home as (
       -- The Organization the seed granted, reached the way the workspace
       -- reaches it rather than by name.
       select property.organization_id as id
       from public.properties as property
       join public.property_assignments as assignment
         on assignment.property_id = property.id
        and assignment.user_id = (select id from member)
       order by property.name
       limit 1
     ), existing as (
       select id from public.properties
       where organization_id = (select id from home)
         and name = '${name}'
     ), created as (
       insert into public.properties (organization_id, name)
       select (select id from home), '${name}'
       where not exists (select 1 from existing)
         and exists (select 1 from home)
       returning id
     ), target as (
       select id from existing union all select id from created
     ), capability as (
       -- An Entitlement is the Organization's and the seed already granted it.
       insert into public.property_capabilities
         (property_id, organization_id, capability_key, enabled)
       select target.id, (select id from home), wanted.key, wanted.enabled
       from target, (values ${wanted}) as wanted (key, enabled)
       where not exists (
         select 1 from public.property_capabilities as held
         where held.property_id = target.id
           and held.capability_key = wanted.key
       )
     ), entitlement as (
       -- A database seeded before maintenance existed has no Entitlement for
       -- it, and the capability alone would not reveal the screen.
       insert into public.entitlements (organization_id, module_key, status)
       select (select id from home), 'maintenance', 'active'
       where exists (select 1 from home)
       on conflict (organization_id, module_key) do nothing
     ), assignment as (
       insert into public.property_assignments
         (property_id, organization_id, user_id)
       select target.id, (select id from home), (select id from member)
       from target
       where not exists (
         select 1 from public.property_assignments as held
         where held.property_id = target.id
           and held.user_id = (select id from member)
       )
     )
     select id from target`,
  );

  expect(
    propertyId,
    "no seeded Organization to put a test Property in — run pnpm db:seed:dev",
  ).not.toBe("");
  // One id, not two. The statement above can only produce a second row if two
  // of these ran at once and both created the Property, which is exactly the
  // race that made CI fail with `invalid input syntax for type uuid` on a
  // string holding two of them. It is prevented by `seed.setup.ts` creating it
  // before any spec runs; this is the assertion that says so out loud rather
  // than passing the pair into the next query.
  expect(
    propertyId.split("\n").length,
    `expected one test Property, found:\n${propertyId}`,
  ).toBe(1);
  return propertyId;
}

/**
 * A Reservation of this run's own, on a Unit of its own.
 *
 * Checking somebody in is not a repeatable act: the second run would find the
 * first run's Guest already in house, and an exclusion constraint refuses a
 * second current Stay on their Unit. Nothing here can be cleaned up afterwards
 * either — a Stay is operational history and is never deleted — so each run
 * brings rows it does not have to take back, the way the integration suites do.
 */
export function anArrivalToday(
  propertyId: string,
  expectedArrival: string | null = null,
): string {
  const tag = randomUUID().slice(0, 8);
  const guestName = `Test Arrival ${tag}`;

  psql(
    `with target as (
       select id, organization_id, timezone
       from public.properties where id = '${propertyId}'
     ), unit as (
       insert into public.accommodation_units
         (property_id, organization_id, name, unit_type, capacity)
       select id, organization_id, 'E2E-${tag}', 'room', 2 from target
       returning id, property_id, organization_id
     ), guest as (
       -- This run's own Guest, like its own Unit and for the same reason: a
       -- Guest is never deleted either, and a fixed one would collect a
       -- Reservation per run.
       insert into public.guests (organization_id, full_name)
       select organization_id, '${guestName}' from target
       returning id
     )
     insert into public.reservations
       (organization_id, property_id, accommodation_unit_id,
        guest_id, stay_type, status, starts_on, ends_on,
        expected_arrival_time)
     select unit.organization_id, unit.property_id, unit.id,
            guest.id, 'guest', 'confirmed',
            -- The Property's own day, which is what the arrivals list compares
            -- against. The runner's date is somebody else's.
            app.property_today(target.id),
            app.property_today(target.id) + 2,
            ${expectedArrival === null ? "null" : `'${expectedArrival}'::time`}
     from unit, target, guest`,
  );

  return guestName;
}

/**
 * Somebody holding a shipped role, reaching only this Property, with an address
 * of this run's own. Made the way the seed makes a Staff Member, through the
 * application's own sign-up route (ADR 0005), so a run that needs a person to
 * be a cleaner, or to lose a permission halfway, does not have to borrow one
 * of the shared accounts and change what every other spec sees of it.
 */
export async function aStaffMember(
  request: APIRequestContext,
  baseURL: string,
  propertyId: string,
  role: string,
): Promise<{ email: string; userId: string }> {
  const email = `e2e-${role}-${randomUUID().slice(0, 8)}@example.test`;
  const signedUp = await request.post("/api/auth/sign-up/email", {
    headers: { origin: new URL("/", baseURL).origin },
    data: { email, password: PASSWORD, name: role },
  });
  expect(signedUp.ok(), `could not sign up ${email}`).toBe(true);
  // One authenticated request maps the provider subject onto a Ranza user.
  await request.get("/en/today");

  psql(
    `with person as (
       select id from public.users where lower(email) = lower('${email}')
     ), home as (
       select organization_id as id from public.properties
        where id = '${propertyId}'
     ), membership as (
       insert into public.organization_memberships
         (organization_id, user_id, role, access_scope)
       select home.id, person.id, '${role}', 'assigned_properties'
       from home, person
     )
     insert into public.property_assignments
       (property_id, organization_id, user_id)
     select '${propertyId}', home.id, person.id from home, person`,
  );
  const userId = psql(
    `select id from public.users where lower(email) = lower('${email}')`,
  );
  expect(
    userId,
    `the workspace did not create a Ranza user for ${email}`,
  ).not.toBe("");
  return { email, userId };
}

/**
 * A Staff Member whose role is the Organization's own and holds exactly
 * `permissions`, for the case no shipped role is: a role that reaches a page
 * through one permission of its work and lacks another (ADR 0056). Every
 * shipped role either holds all of a page's permissions or none of them.
 */
export async function aStaffMemberHolding(
  request: APIRequestContext,
  baseURL: string,
  propertyId: string,
  permissions: readonly string[],
): Promise<{ email: string; userId: string }> {
  const member = await aStaffMember(request, baseURL, propertyId, "front_desk");
  const organizationId = psql(
    `select organization_id from public.properties where id = '${propertyId}'`,
  );
  const key = `held_${randomUUID().slice(0, 8)}`;
  psql(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
     values ('${organizationId}', '${key}', '${organizationId}', 'Holding ${key}',
             array[${permissions.map((permission) => `'${permission}'`).join(",")}])`,
  );
  psql(
    `update public.organization_memberships
        set role = '${key}', role_scope_id = '${organizationId}'
      where user_id = '${member.userId}'`,
  );
  return member;
}

/**
 * Signs in and lands on Today.
 *
 * Today draws itself as the Staff Member last chose, from a cookie of their own
 * (docs/features/today-layouts), and the specs written before that choice
 * existed are about the cards, so by default the choice made here is the
 * overview. A spec about a layout names it; `null` makes no choice, which is
 * what a person who never opened the switcher has.
 */
export async function signIn(
  page: Page,
  email = EMAIL,
  layout: TodayLayout | null = "overview",
): Promise<void> {
  if (layout) {
    const userId = psql(
      `select id from public.users where lower(email) = lower('${email}')`,
    );
    // A Staff Member who has never been in has no row yet, and no cookie to
    // hold: the first sign-in makes it, and the default is theirs to keep.
    if (userId) {
      await page.context().addCookies([
        {
          name: layoutCookieName(userId),
          value: layout,
          domain: "localhost",
          path: "/",
        },
      ]);
    }
  }
  await page.goto("/en/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  // Today writes the Property it opens on into its URL (OA-S3-01); a viewer
  // with Today nowhere stays on a bare one.
  await expect(page).toHaveURL(/\/en\/today(\?property=[0-9a-f-]+)?$/);
}

/**
 * Until React has hydrated it, a button is the server's copy and a press on it
 * is lost, with no request sent and nothing said (a Check in on CI, clicked 46
 * ms after the page's scripts began). React marks a node it has taken over with
 * a `__reactProps` key, so that is what is waited for, not a delay.
 */
export async function whenHydrated(control: Locator): Promise<void> {
  await expect
    .poll(() =>
      control
        .evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith("__reactProps")),
        )
        .catch(() => false),
    )
    .toBe(true);
}

/** A Guest of this run's own, checked in through the Arrivals screen. */
export async function aGuestInHouse(
  page: Page,
  propertyId: string,
): Promise<void> {
  const guestName = anArrivalToday(propertyId);
  await page.goto(`/en/arrivals?property=${propertyId}`);
  await page.getByRole("searchbox").fill(guestName);
  const row = page.getByRole("row").filter({ hasText: guestName });
  const checkIn = row.getByRole("button", { name: "Check in" });
  await whenHydrated(checkIn);
  await checkIn.click();
  await expect(row.getByText("Checked in")).toBeVisible();
}

/**
 * Chooses a Unit in a dialog's list of rows. Only the first few are drawn, so
 * it is searched for by name first, as the desk would; `state` narrows the row
 * by what it says about the nights (Free, Booked).
 */
export async function pickUnit(
  dialog: Locator,
  unitName: string,
  state = "",
): Promise<void> {
  await dialog
    .getByRole("searchbox", { name: "Search by unit number or type" })
    .fill(unitName);
  await dialog
    .getByRole("radio", { name: new RegExp(`${unitName}.*${state}`) })
    .check();
}

/** An ISO date `days` from the Property's own today, which is not the machine's. */
export function propertyDay(propertyId: string, days: number): string {
  return psql(
    `select to_char(app.property_today(id) + ${days}, 'YYYY-MM-DD')
     from public.properties where id = '${propertyId}'`,
  );
}

/**
 * Presses a day in the open date-range calendar, turning months forward until
 * it is shown. Found by its `data-day`, the ISO date, so the test does not
 * depend on how English spells a weekday.
 */
export async function pickDay(page: Page, iso: string): Promise<void> {
  const day = page.locator(`td:not([data-outside]) [data-day="${iso}"]`);
  for (let turns = 0; turns < 12 && !(await day.isVisible()); turns++) {
    await page.getByRole("button", { name: /next month/i }).click();
  }
  await day.click();
}

/** Opens the date-range calendar from a dialog's Arrival half, once. */
export async function openTheCalendar(
  page: Page,
  dialog: Locator,
): Promise<void> {
  await expect(async () => {
    if (!(await page.getByRole("grid").first().isVisible())) {
      await dialog.getByRole("button", { name: /^Arrival/ }).click();
    }
    await expect(page.getByRole("grid").first()).toBeVisible({
      timeout: 1_000,
    });
  }).toPass();
}

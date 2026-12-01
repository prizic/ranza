// Creates a demo Organization, two Properties with Accommodation Units, a
// Staff Member you can sign in as, and a few Reservations arriving today, on
// the local database.
//
// It exists because the product has no self-service sign-up and never will:
// Prizic Control Plane creates Organizations and Subscriptions, and an
// Organization's owner invites staff (blueprint 4.4). Neither application is
// built yet, so without this there is no way into the workspace by hand.
//
// The account is created through the running application's own sign-up route,
// and the Ranza user is created by the application's first authenticated
// request. Doing either in SQL would duplicate the provider-subject mapping
// that ADR 0005 deliberately keeps in one place.
import { spawnSync } from "node:child_process";

import {
  requireLocalDatabase,
  withoutConnectionOverrides,
} from "./local-url.mjs";

// Local only, by construction: this writes a known password into a database.
const DATABASE = "postgresql://ranza:ranza@localhost:54322/ranza";
const APP = process.env.WORKSPACE_URL ?? "http://localhost:3000";

const EMAIL = "deniz@example.test";
const PASSWORD = "correct-horse-battery-staple";
const ORGANIZATION = "Deniz Otelleri";
const PROPERTIES = ["Deniz Otel Kadıköy", "Deniz Rezidans Beşiktaş"];
// The first Property sells direct here: open /en/p/deniz-otel-kadikoy on the storefront.
const STOREFRONT_SLUG = "deniz-otel-kadikoy";

// Enough to make Front Office show something. Arrivals are dated in the
// Property's own timezone by the statement below rather than from this
// process's clock, because that is what the arrivals query compares against.
const ARRIVALS = [
  { guest: "Ada Lovelace", type: "guest", status: "confirmed", nights: 3 },
  { guest: "Mimar Sinan", type: "guest", status: "confirmed", nights: 2 },
  {
    guest: "Nezihe Muhiddin",
    type: "resident",
    status: "requested",
    nights: 0,
  },
];

/**
 * Everyone the seed books in, and an address each.
 *
 * The addresses are not decoration: `identifyGuestWithin` matches on an exact
 * email within an Organization, so booking Ada again from the Reservations
 * screen finds this row instead of opening a second one. A seeded Guest with no
 * email could not demonstrate that, and it is the whole reason `guests` is a
 * table rather than a column.
 */
const GUESTS = [
  ["Ada Lovelace", "ada@example.test"],
  ["Mimar Sinan", "sinan@example.test"],
  ["Nezihe Muhiddin", "nezihe@example.test"],
  ["Cahit Arf", "arf@example.test"],
  ["Halide Edib", "halide@example.test"],
];

requireLocalDatabase(DATABASE, {
  name: "db:seed:dev's database URL",
  because:
    "this writes demo Organizations, Properties and Reservations, which have\n" +
    "no business appearing in a real one.",
});

function psql(sql) {
  const result = spawnSync(
    "psql",
    [DATABASE, "-v", "ON_ERROR_STOP=1", "-q", "-t", "-A", "-c", sql],
    { encoding: "utf8", env: withoutConnectionOverrides() },
  );
  if (result.status !== 0) {
    console.error(result.stderr.trim());
    process.exit(1);
  }
  return result.stdout.trim();
}

async function signUp() {
  const body = JSON.stringify({
    email: EMAIL,
    password: PASSWORD,
    name: "Deniz",
  });
  // Better Auth refuses a request with no Origin, which is its CSRF guard and
  // is why a browser works where a bare fetch does not.
  const headers = { "content-type": "application/json", origin: APP };

  let response;
  try {
    response = await fetch(`${APP}/api/auth/sign-up/email`, {
      method: "POST",
      headers,
      body,
    });
  } catch {
    console.error(
      `Could not reach ${APP}. Start the workspace first: pnpm dev`,
    );
    process.exit(1);
  }

  // Sign-up is closed unless the workspace was started with ALLOW_PUBLIC_SIGNUP
  // (ADR 0067). Falling through to the sign-in below would report a 401 for an
  // account that was never made, which names the wrong problem.
  if (response.status === 403) {
    console.error(
      "The workspace refused to make the account: public sign-up is closed.\n" +
        "Start it with ALLOW_PUBLIC_SIGNUP=true — `pnpm dev` does, through .env.development.",
    );
    process.exit(1);
  }

  // Already signed up on a previous run: sign in instead, which is equally
  // good — either way we end up holding a session cookie.
  if (!response.ok) {
    response = await fetch(`${APP}/api/auth/sign-in/email`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
    });
  }
  if (!response.ok) {
    console.error(
      `Sign-up failed: ${response.status} ${await response.text()}`,
    );
    process.exit(1);
  }

  const cookie = response.headers.getSetCookie().join("; ");
  if (!cookie) {
    console.error("Sign-up returned no session cookie.");
    process.exit(1);
  }
  return cookie;
}

const cookie = await signUp();

// One authenticated request is what maps the provider subject onto a Ranza
// user. Until that happens there is no row to grant a membership to.
await fetch(`${APP}/tr/today`, { headers: { cookie } });

const userId = psql(
  `select id from public.users where lower(email) = lower('${EMAIL}')`,
);
if (!userId) {
  console.error(
    "The workspace did not create a Ranza user. Is it pointed at this database?",
  );
  process.exit(1);
}

const values = PROPERTIES.map(
  (name) => `('${name.replaceAll("'", "''")}')`,
).join(",");

psql(`
  with organization as (
    insert into public.organizations (name, status)
    values ('${ORGANIZATION}', 'active')
    returning id
  ), subscription as (
    insert into public.subscriptions (organization_id, status)
    select id, 'active' from organization
  ), entitlement as (
    insert into public.entitlements (organization_id, module_key, status)
    select id, 'platform_core', 'active' from organization
  ), property as (
    insert into public.properties (organization_id, name)
    select organization.id, wanted.name
    from organization, (values ${values}) as wanted (name)
    returning id, organization_id, name, timezone, business_date_cutoff, currency
  ), guest as (
    insert into public.guests (organization_id, full_name, email)
    select organization.id, wanted.name, wanted.email
    from organization,
         (values ${GUESTS.map(
           ([name, email]) => `('${name.replaceAll("'", "''")}', '${email}')`,
         ).join(",")}) as wanted (name, email)
    returning id, full_name
  ), capability as (
    insert into public.property_capabilities
      (property_id, organization_id, capability_key, enabled)
    select id, organization_id, 'today', true from property
  ), membership as (
    insert into public.organization_memberships
      (organization_id, user_id, role, access_scope)
    select id, '${userId}', 'manager', 'assigned_properties' from organization
  ), assignment as (
    insert into public.property_assignments (property_id, organization_id, user_id)
    select id, organization_id, '${userId}' from property
  ), front_office as (
    -- Every module the Workspace has a destination for. The screens behind most
    -- of them are stubs, but the gate is real: without these rows the rail
    -- shows two tiles and a developer opening the project sees none of the work
    -- that is waiting. See docs/handover/operator-workspace-screens.md.
    insert into public.entitlements (organization_id, module_key, status)
    select organization.id, wanted.module_key, 'active'
    from organization,
         (values ('front_office'), ('guest_services'), ('housekeeping'),
                 ('food_and_beverage'), ('inventory'), ('procurement'), ('billing_folios'),
                 ('human_resources'), ('analytics'), ('maintenance'),
                 ('turkey_pack'), ('crm'), ('payments'), ('distribution'), ('loyalty'), ('resources'))
           as wanted (module_key)
  ), front_desk as (
    insert into public.property_capabilities
      (property_id, organization_id, capability_key, enabled)
    select property.id, property.organization_id, wanted.capability_key, true
    from property,
         (values ('front_desk'), ('guest_experience'), ('housekeeping'),
                 ('food_and_beverage'), ('inventory'), ('procurement'), ('finance'),
                 ('people'), ('staff_administration'), ('analytics'),
                 ('configuration'), ('maintenance'), ('integrations'), ('human_resources'),
                 ('turkey_pack'), ('crm'), ('direct_booking'), ('payments'), ('distribution'), ('loyalty'), ('resources'))
           as wanted (capability_key)
  ), nightly_rate as (
    -- A price per kind of room: the storefront offers only rooms it can price.
    insert into public.property_rates
      (organization_id, property_id, unit_type, amount_minor, currency)
    select property.organization_id, property.id, wanted.unit_type,
           wanted.amount_minor, property.currency::text
    from property,
         (values ('room', 250000), ('suite', 450000))
           as wanted (unit_type, amount_minor)
  ), storefront as (
    -- The first Property sells direct at ${STOREFRONT_SLUG}; the second stays
    -- unpublished, which is what a Property that has not set one up looks like.
    insert into public.storefront_properties
      (property_id, organization_id, slug, is_published,
       headline_tr, headline_en, headline_ar,
       description_tr, description_en, description_ar,
       city, cancellation_policy_en, updated_by)
    select property.id, property.organization_id, '${STOREFRONT_SLUG}', true,
           'Kadıköy''de denize yakın odalar',
           'Rooms by the sea in Kadıköy',
           'غرف قرب البحر في قاضي كوي',
           'Vapur iskelesine beş dakika; kahvaltı dahil değildir.',
           'Five minutes from the ferry. Breakfast is not included.',
           'خمس دقائق من محطة العبّارات. الإفطار غير مشمول.',
           'Istanbul',
           'Free cancellation up to 48 hours before arrival.',
           '${userId}'
    from property
    where property.id = (select id from property order by name limit 1)
  ), unit as (
    insert into public.accommodation_units
      (property_id, organization_id, name, unit_type, capacity)
    select property.id, property.organization_id, wanted.name, wanted.kind, 2
    from property,
         (values ('101', 'room'), ('102', 'room'), ('201', 'suite'),
                 ('301', 'room'), ('302', 'room'))
           as wanted (name, kind)
    returning id, property_id, organization_id, name
  ), departing_units as (
    -- Rooms 301 and 302, kept away from the arrivals so the two lists never
    -- contend for the same Unit and the exclusion constraint stays out of it.
    select unit.*, row_number() over (order by unit.name) as seat
    from unit
    join property on property.id = unit.property_id
    where property.id = (select id from property order by name limit 1)
      and unit.name in ('301', '302')
  ), departing_reservations as (
    insert into public.reservations
      (organization_id, property_id, accommodation_unit_id,
       guest_id, stay_type, status, starts_on, ends_on)
    select
      d.organization_id, d.property_id, d.id,
      guest.id, 'guest', 'checked_in',
      app.business_date(now(), property.timezone, property.business_date_cutoff) - wanted.arrived,
      app.business_date(now(), property.timezone, property.business_date_cutoff) - wanted.leaves
    from departing_units as d
    join property on property.id = d.property_id
    join (values (1, 'Cahit Arf', 4, 0), (2, 'Halide Edib', 9, 2))
      as wanted (seat, guest, arrived, leaves)
      on wanted.seat = d.seat
    join guest on guest.full_name = wanted.guest
    returning id, organization_id, property_id, accommodation_unit_id,
              starts_on, ends_on
  ), departing_stays as (
    -- In house and due — one leaving today, one that should have left two days
    -- ago. The overdue row is the one a front desk most needs to see.
    insert into public.stays
      (organization_id, property_id, accommodation_unit_id, reservation_id,
       stay_type, status, starts_on, ends_on)
    select organization_id, property_id, accommodation_unit_id, id,
           'guest', 'in_house', starts_on, ends_on
    from departing_reservations
  ), arriving as (
    -- One Property only: a second front desk with identical arrivals would make
    -- the Property switcher look broken rather than demonstrate it.
    --
    -- Chosen by name, not by id. min(id::text) picked a random Property, while
    -- the Workspace opens on the first by name — so the seeded day landed on
    -- whichever one the screen was not showing. (No backticks in this comment:
    -- the statement is a JS template literal.)
    select unit.*, row_number() over (order by unit.name) as seat
    from unit
    join property on property.id = unit.property_id
    where property.id = (select id from property order by name limit 1)
      and unit.name in ('101', '102', '201')
  ), not_ready as (
    -- Room 102 is waiting for cleaning while its Guest arrives today, so the
    -- Housekeeping board has something to mark and the arrivals list shows
    -- what checking into a room that is not ready looks like.
    insert into public.housekeeping_unit_status
      (accommodation_unit_id, property_id, organization_id, status)
    select id, property_id, organization_id, 'dirty'
    from arriving
    where name = '102'
  )
  insert into public.reservations
    (organization_id, property_id, accommodation_unit_id,
     guest_id, stay_type, status, starts_on, ends_on)
  select
    arriving.organization_id,
    arriving.property_id,
    arriving.id,
    guest.id,
    wanted.stay_type,
    wanted.status,
    app.business_date(now(), property.timezone, property.business_date_cutoff),
    case when wanted.nights = 0 then null
         else app.business_date(now(), property.timezone, property.business_date_cutoff) + wanted.nights end
  from arriving
  join property on property.id = arriving.property_id
  join (values ${ARRIVALS.map(
    (arrival, index) =>
      `(${index + 1}, '${arrival.guest.replaceAll("'", "''")}', '${arrival.type}', '${arrival.status}', ${arrival.nights})`,
  ).join(",")}) as wanted (seat, guest, stay_type, status, nights)
    on wanted.seat = arriving.seat
  join guest on guest.full_name = wanted.guest
`);

console.log(`Seeded ${ORGANIZATION} with ${PROPERTIES.length} Properties.`);
console.log(
  `${ARRIVALS.length} Reservations arrive today at the first one, 2 Stays are due to leave, and room 102 is waiting for cleaning.`,
);
console.log(
  `Storefront: http://localhost:3003/en/p/${STOREFRONT_SLUG} (pnpm --filter @ranza/storefront dev)`,
);
console.log(`Sign in at ${APP}/tr/today as ${EMAIL} / ${PASSWORD}`);

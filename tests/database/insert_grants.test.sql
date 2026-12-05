-- A write grant is a column list (IG-01 … IG-11).
--
-- `grant insert on <table>` covers every column the table has AND every column
-- it ever gains. So a grant written once, years before a column, silently
-- widens the day somebody adds one — and the column somebody adds is exactly
-- the kind that should not have been writable: a status, a tombstone, a
-- provenance timestamp.
--
-- WHAT THIS SUITE ASSERTS IS THE REFUSAL, NOT THE GRANT. Checking that a grant
-- exists proves a `GRANT` statement ran. The thing worth knowing is that the
-- withheld column is actually refused, so every table below gets an INSERT that
-- names its withheld column and has to fail 42501. Each of those was watched
-- failing to fail before the migration existed.
--
-- Read the shape of the grant from pg_class.relacl, NOT from
-- information_schema.column_privileges: that view expands a table-level grant
-- into one row per column, so `grant insert on t` and
-- `grant insert (every, column) on t` are byte-identical in it. That is how
-- this defect survived six migrations and every audit run against the schema.
begin;
select plan(41);

-- ---------------------------------------------------------------------------
-- The shape of every write grant (IG-01)
-- ---------------------------------------------------------------------------

-- No allowed set, and that is deliberate. An earlier version of this carried
-- public.guests as a dated exception, on the grounds that another branch
-- narrows it anyway. That is the failure our own rules already name: a carve-out
-- that becomes unnecessary the day a branch merges stops being needed WITHOUT
-- anything going red, so nobody ever checks whether it became wrong instead.
-- guests is narrowed here (IG-15) and the exception is gone. An assertion with
-- no exceptions in it is a stronger instrument than one with a date on it.
--
-- Every schema that is not the system's, and both roles that write on behalf of
-- somebody else: ranza_app for a request, ranza_worker for a job (IG-07). It
-- once named public and outbox only, which left audit unswept, and it once
-- named ranza_app only, which left the worker's table-level insert on
-- outbox.deliveries in place until 20260916009720.
select is_empty(
  $$select a.grantee::regrole::text || ' ' || n.nspname || '.' || c.relname || ' ' || a.privilege_type
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) as a
     where c.relkind in ('r', 'p', 'v', 'm', 'f')
       and n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname !~ '^pg_'
       and (a.grantee in ('ranza_app'::regrole, 'ranza_worker'::regrole)
            -- PUBLIC is every role, ranza_app among them. Ranza's own schemas
            -- only: a managed database's extensions are not ours to hold to it.
            or (a.grantee = 0 and n.nspname in ('public', 'outbox', 'audit')))
       and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE')$$,
  'ranza_app holds no table-level write grant in any schema, nor does ranza_worker or PUBLIC: a write names its columns');

-- ranza_auth is the credential role and the same rule reaches the two tables
-- that are ours rather than Better Auth's. auth_* is deliberately excluded and
-- IG-08 says why: Better Auth owns those columns, a list here is a list this
-- repository does not control, and the next upgrade would break sign-in.
select is_empty(
  $$select c.relname || ' ' || a.privilege_type
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) as a
     where c.relkind = 'r' and n.nspname = 'public'
       and c.relname in ('users', 'auth_identities')
       and a.grantee = 'ranza_auth'::regrole
       and a.privilege_type in ('INSERT', 'UPDATE', 'DELETE')$$,
  'nor does ranza_auth on the two tables ADR 0005 makes ours');

-- Proof this sweep is looking at something. A query that matches nothing passes
-- is_empty, and an empty catalogue would make both assertions above vacuous —
-- the RG-S2-32 failure, where a coverage query run as the wrong role quietly
-- returned nothing.
select ok(
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p')
      and n.nspname not in ('pg_catalog', 'information_schema')
      and n.nspname !~ '^pg_') >= 20
  and array['public', 'outbox', 'audit']::name[] <@ array(
    select distinct n.nspname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p')
       and n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname !~ '^pg_'),
  'and it swept a catalogue with tables in it, audit''s among them');

-- The credential role reaches nothing but credentials (OA-S1-07, ADR 0005).
-- Any privilege at all, table- or column-level, on any relation outside
-- public.users, public.auth_identities and Better Auth's own auth_* tables is a
-- read of Organization data from the connection that holds password hashes.
-- A grant to PUBLIC is one to ranza_auth too, so it is swept in Ranza's own
-- schemas as well — relations an extension owns aside: pgTAP's views grant
-- SELECT to PUBLIC, and they are not Ranza's to hold to this.
select is_empty(
  $$select n.nspname || '.' || c.relname || ' ' || a.privilege_type
      from pg_class as c
      join pg_namespace as n on n.oid = c.relnamespace
      cross join lateral aclexplode(c.relacl) as a
     where n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname !~ '^pg_'
       and (a.grantee = 'ranza_auth'::regrole
            or (a.grantee = 0 and n.nspname in ('public', 'outbox', 'audit')
                and not exists (
                  select 1 from pg_depend as d
                   where d.classid = 'pg_class'::regclass
                     and d.objid = c.oid and d.deptype = 'e')))
       and not (n.nspname = 'public'
                and (c.relname in ('users', 'auth_identities') or c.relname like 'auth\_%'))
    union all
    select n.nspname || '.' || c.relname || '.' || att.attname || ' ' || a.privilege_type
      from pg_attribute as att
      join pg_class as c on c.oid = att.attrelid
      join pg_namespace as n on n.oid = c.relnamespace
      cross join lateral aclexplode(att.attacl) as a
     where n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname !~ '^pg_'
       and (a.grantee = 'ranza_auth'::regrole
            or (a.grantee = 0 and n.nspname in ('public', 'outbox', 'audit')
                and not exists (
                  select 1 from pg_depend as d
                   where d.classid = 'pg_class'::regclass
                     and d.objid = c.oid and d.deptype = 'e')))
       and not (n.nspname = 'public'
                and (c.relname in ('users', 'auth_identities') or c.relname like 'auth\_%'))$$,
  'ranza_auth holds no privilege on any relation but users, auth_identities and Better Auth''s tables, nor does PUBLIC');

-- Proof the grantee filter matches something: sign-in works because ranza_auth
-- does hold privileges, on exactly the tables the sweep excludes.
select ok(
  exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) a
           where c.oid = 'public.auth_session'::regclass
             and a.grantee = 'ranza_auth'::regrole),
  'and the sweep would see a ranza_auth grant: it holds one on auth_session');

-- ---------------------------------------------------------------------------
-- The eight column lists, exactly (IG-02 … IG-11 and IG-15)
-- ---------------------------------------------------------------------------

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='stays'
       and grantee='ranza_app' and privilege_type='INSERT'$$,
  array['organization_id','property_id','accommodation_unit_id','reservation_id',
        'stay_type','status','starts_on','ends_on'],
  'stays: the eight columns check-in writes');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='folio_lines'
       and grantee='ranza_app' and privilege_type='INSERT'$$,
  array['organization_id','property_id','folio_id','line_type','description',
        'amount_minor','reverses_line_id','payment_method'],
  'folio_lines: six for a charge, the seventh for a reversal, and the eighth for a payment');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='folios'
       and grantee='ranza_app' and privilege_type='INSERT'$$,
  array['organization_id','property_id','stay_id','currency'],
  'folios: the four openFolioWithin names');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='reservations'
       and grantee='ranza_app' and privilege_type='INSERT'$$,
  array['organization_id','property_id','accommodation_unit_id','guest_id',
        'stay_type','status','starts_on','ends_on','expected_arrival_time',
        'adults','children','notes','booking_source','booking_group_id',
        'hold_expires_at'],
  'reservations: the nine createReservation names and the six a party, a note, a source, a group and a quote add (ADR 0071)');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='outbox' and table_name='events'
       and grantee='ranza_app' and privilege_type='INSERT'$$,
  array['id','organization_id','event_type','payload'],
  'outbox.events: the four publish() names, and none of the worker''s bookkeeping');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='guests'
       and grantee='ranza_app' and privilege_type='INSERT'$$,
  array['organization_id','full_name','email','phone','gender'],
  'guests: the five identifyGuestWithin names');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='users'
       and grantee='ranza_auth' and privilege_type='INSERT'$$,
  array['email','status','created_at','updated_at'],
  'users: the four Prisma''s model API actually emits');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='public' and table_name='auth_identities'
       and grantee='ranza_auth' and privilege_type='INSERT'$$,
  array['user_id','issuer','subject','created_at'],
  'auth_identities: the four the identity write emits');

select set_eq(
  $$select column_name::text from information_schema.column_privileges
     where table_schema='outbox' and table_name='deliveries'
       and grantee='ranza_worker' and privilege_type='INSERT'$$,
  array['consumer','event_id','organization_id'],
  'outbox.deliveries: the three the dispatcher names, and not when it happened');

-- ---------------------------------------------------------------------------
-- The withheld column is REFUSED — which is the whole point
-- ---------------------------------------------------------------------------

-- Fixture enough to make each statement well-formed. Every INSERT below is
-- refused for the column it names, not for a missing foreign key: the ids are
-- real, so a 23503 here would mean the assertion is passing for the wrong
-- reason.
insert into public.users (id, email) values
  ('c1111111-1111-4111-8111-111111111111', 'grants-probe@example.test');
insert into public.organizations (id, name, status) values
  ('ca111111-1111-4111-8111-111111111111', 'Grants Probe', 'active');
insert into public.properties (id, organization_id, name) values
  ('cb111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111', 'Probe Property');
insert into public.subscriptions (organization_id, status) values
  ('ca111111-1111-4111-8111-111111111111', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('ca111111-1111-4111-8111-111111111111', 'front_office'),
  ('ca111111-1111-4111-8111-111111111111', 'billing_folios');
insert into public.property_capabilities (property_id, organization_id, capability_key, enabled) values
  ('cb111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111', 'front_desk', true),
  ('cb111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111', 'finance', true);
insert into public.organization_memberships (organization_id, user_id, role, access_scope) values
  ('ca111111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111111', 'manager', 'organization_wide');
insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity) values
  ('cc111111-1111-4111-8111-111111111111', 'cb111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111', 'P-1', 'room', 2);
insert into public.guests (id, organization_id, full_name) values
  ('c9111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111', 'Probe Guest');
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id, stay_type, status, starts_on, ends_on) values
  ('ce111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111',
   'cb111111-1111-4111-8111-111111111111', 'cc111111-1111-4111-8111-111111111111',
   'c9111111-1111-4111-8111-111111111111', 'guest', 'confirmed', current_date, current_date + 2);
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id, stay_type, status, starts_on, ends_on) values
  ('cf111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111',
   'cb111111-1111-4111-8111-111111111111', 'cc111111-1111-4111-8111-111111111111',
   'ce111111-1111-4111-8111-111111111111', 'guest', 'in_house', current_date, current_date + 2);
insert into public.folios (id, organization_id, property_id, stay_id, currency) values
  ('cd111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111111',
   'cb111111-1111-4111-8111-111111111111', 'cf111111-1111-4111-8111-111111111111', 'TRY');

set local role ranza_app;
select app.set_request_context('c1111111-1111-4111-8111-111111111111');

-- stays.user_id — the sharpest of the eight. It is what gives somebody a Portal
-- (ADR 0009), app.resident_stay_property_ids() reads it to decide which
-- Property a Resident reaches, and NOTHING under packages/ writes it. A Stay
-- inserted naming an arbitrary user hands that person a Resident's reach.
select throws_ok(
  $$insert into public.stays
      (organization_id, property_id, accommodation_unit_id, reservation_id,
       user_id, stay_type, status, starts_on, ends_on)
    values ('ca111111-1111-4111-8111-111111111111','cb111111-1111-4111-8111-111111111111',
            'cc111111-1111-4111-8111-111111111111','ce111111-1111-4111-8111-111111111111',
            'c1111111-1111-4111-8111-111111111111','guest','reserved',
            current_date + 10, current_date + 12)$$,
  '42501', NULL,
  'a Stay cannot be inserted naming a user_id, which would grant a Portal');

-- folio_lines.posted_at — the table is append-only, so an INSERT is permanent
-- and a caller-chosen date backdates money into a period already reported on.
select throws_ok(
  $$insert into public.folio_lines
      (organization_id, property_id, folio_id, line_type, description,
       amount_minor, posted_at)
    values ('ca111111-1111-4111-8111-111111111111','cb111111-1111-4111-8111-111111111111',
            'cd111111-1111-4111-8111-111111111111','charge','Backdated',
            1000, now() - interval '400 days')$$,
  '42501', NULL,
  'a folio line cannot be inserted with a posted_at of its own choosing');

-- folios.status and closed_at — a Folio born closed satisfies
-- folios_closed_at_check and was never settled.
select throws_ok(
  $$insert into public.folios
      (organization_id, property_id, stay_id, currency, status, closed_at)
    values ('ca111111-1111-4111-8111-111111111111','cb111111-1111-4111-8111-111111111111',
            'cf111111-1111-4111-8111-111111111111','TRY','closed', now())$$,
  '42501', NULL,
  'a Folio cannot be born closed');

select throws_ok(
  $$insert into public.folios
      (organization_id, property_id, stay_id, currency, status)
    values ('ca111111-1111-4111-8111-111111111111','cb111111-1111-4111-8111-111111111111',
            'cf111111-1111-4111-8111-111111111111','TRY','closed')$$,
  '42501', NULL,
  'and cannot state its own status even without the timestamp');

-- outbox.events published_at and dead_at — an event born delivered is never
-- delivered, and the delivery record is the worker's to write.
select throws_ok(
  $$insert into outbox.events (id, organization_id, event_type, payload, published_at)
    values (gen_random_uuid(),'ca111111-1111-4111-8111-111111111111','probe','{}'::jsonb, now())$$,
  '42501', NULL,
  'an event cannot be published at the moment it is written');

select throws_ok(
  $$insert into outbox.events (id, organization_id, event_type, payload, dead_at)
    values (gen_random_uuid(),'ca111111-1111-4111-8111-111111111111','probe','{}'::jsonb, now())$$,
  '42501', NULL,
  'nor be born dead, which would mean it is never attempted');

select throws_ok(
  $$insert into outbox.events (id, organization_id, event_type, payload, available_at)
    values (gen_random_uuid(),'ca111111-1111-4111-8111-111111111111','probe','{}'::jsonb, now() + interval '10 years')$$,
  '42501', NULL,
  'nor defer its own delivery by ten years');

-- reservations: nothing dramatic was withheld, so the assertion is that the
-- provenance columns are refused. A Reservation that can restate when it was
-- taken can be made to look older than the one it double-books.
select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, created_at)
    values ('ca111111-1111-4111-8111-111111111111','cb111111-1111-4111-8111-111111111111',
            'cc111111-1111-4111-8111-111111111111','c9111111-1111-4111-8111-111111111111','guest','requested',
            current_date + 20, current_date + 22, now() - interval '1 year')$$,
  '42501', NULL,
  'a Reservation cannot restate when it was taken');

-- guests, the eighth table (IG-15). Withheld: id, created_at, updated_at. Its
-- UPDATE grant was already a column list — update(updated_at), so that a second
-- booking's no-op conflict update can return an existing row without editing a
-- profile — and INSERT was the door left open beside it.
select throws_ok(
  $$insert into public.guests (id, organization_id, full_name)
    values ('c8111111-1111-4111-8111-111111111111',
            'ca111111-1111-4111-8111-111111111111', 'Chosen Id')$$,
  '42501', NULL,
  'a Guest cannot be recorded with an id of the caller''s choosing');

select throws_ok(
  $$insert into public.guests (organization_id, full_name, created_at)
    values ('ca111111-1111-4111-8111-111111111111', 'Backdated', now() - interval '1 year')$$,
  '42501', NULL,
  'nor claim to have been on file for a year');

select throws_ok(
  $$insert into public.guests (organization_id, full_name, updated_at)
    values ('ca111111-1111-4111-8111-111111111111', 'Touched', now())$$,
  '42501', NULL,
  'nor state when it was last touched, which only the conflict update may move');

-- The control: the four columns a booking actually writes still work. Without
-- this the three refusals above are satisfied by a grant of nothing at all.
select lives_ok(
  $$insert into public.guests (organization_id, full_name, email, phone)
    values ('ca111111-1111-4111-8111-111111111111', 'Recorded Normally',
            'recorded@example.test', '+90 532 000 00 00')$$,
  'and taking a booking still records a Guest');

reset role;

-- The two model-API tables, as the role that writes them.
set local role ranza_auth;

select throws_ok(
  $$insert into public.users (id, email, status, created_at, updated_at)
    values ('c2222222-2222-4222-8222-222222222222','chosen-id@example.test','active',now(),now())$$,
  '42501', NULL,
  'a Ranza user cannot be inserted with an id of the caller''s choosing');

select throws_ok(
  $$insert into public.auth_identities (id, user_id, issuer, subject, created_at)
    values ('c3333333-3333-4333-8333-333333333333','c1111111-1111-4111-8111-111111111111',
            'ranza','probe-subject', now())$$,
  '42501', NULL,
  'nor an identity, whose id is the row other tables would point at');

-- And the four columns sign-up actually writes still work, so the narrowing
-- did not simply break it. This is the half that proves the list is right
-- rather than merely small.
select lives_ok(
  $$insert into public.users (email, status, created_at, updated_at)
    values ('sign-up-still-works@example.test','active',now(),now())$$,
  'and sign-up still writes the four columns Prisma emits');

reset role;

-- The worker's delivery record (IG-07). A real event and a worker context, so
-- the control below succeeds and the refusal after it is the column grant's —
-- not the deliveries_record_worker policy's, which would also say 42501.
insert into outbox.events (id, organization_id, event_type, payload) values
  ('c4444444-4444-4444-8444-444444444444', 'ca111111-1111-4111-8111-111111111111',
   'grants.probe', '{}'::jsonb);

set local role ranza_worker;
select app.set_worker_context('ca111111-1111-4111-8111-111111111111', 'grants.probe');

select lives_ok(
  $$insert into outbox.deliveries (consumer, event_id, organization_id)
    values ('grants.probe_a', 'c4444444-4444-4444-8444-444444444444',
            'ca111111-1111-4111-8111-111111111111')$$,
  'the worker records a delivery with the three columns the dispatcher names');

select throws_ok(
  $$insert into outbox.deliveries (consumer, event_id, organization_id, delivered_at)
    values ('grants.probe_b', 'c4444444-4444-4444-8444-444444444444',
            'ca111111-1111-4111-8111-111111111111', now() - interval '1 year')$$,
  '42501', 'permission denied for table deliveries',
  'and cannot say when the delivery happened');

reset role;

-- ---------------------------------------------------------------------------
-- A definer that writes checks its caller (IG-12)
-- ---------------------------------------------------------------------------

-- `worker_organization_id` joined this list when app.end_sessions_for() was
-- fixed. It is a caller check of the same kind and not a weakening: the worker
-- context is set only by app.set_worker_context(), which is executable by
-- ranza_worker and revoked from everybody else, so a function that consults it
-- is asking who is calling and refusing when the answer is nobody.
--
-- Comments are stripped from each body before either pattern is matched. Nine
-- definers carry comments, and two of them match the patterns — "the
-- membership INSERT would apply" in identify_staff_user(), "UPDATE OF" in
-- amend_reservation() — so without this a comment could count as a write, and
-- a comment naming current_user_id could stand in for the check itself.
--
-- Stripping is by pattern, so it would also cut a string literal holding "--"
-- and hide whatever follows it on that line. None does, and that is asserted
-- rather than assumed: a quote followed by "--" on one line, in any body the
-- stripping decides something about — every function in app, and any function
-- anywhere that mentions capability_is_available (IG-14, below). Not every
-- schema: a managed database's own extensions are not ours to hold to this.
select is_empty(
  $$select n.nspname || '.' || p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname !~ '^pg_'
       and (n.nspname = 'app' or p.prosrc ~ 'capability_is_available')
       and (p.prosrc ~ '''[^''\n]*--'
            -- A block comment is not stripped, so none may exist; nor a
            -- dollar-quoted string nested in a body, which the quote test
            -- above cannot see into.
            or p.prosrc ~ '/\*'
            or p.prosrc ~ '\$[A-Za-z_]*\$')$$,
  'no function body holds "--" inside a string, a block comment, or a nested dollar quote, so stripping comments hides no code');

select is_empty(
  $$select p.proname::text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join lateral (select regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body) as code
     where n.nspname = 'app' and p.prosecdef
       and code.body ~* '(insert|update|delete)\s'
       and code.body !~* '(current_user_id|accessible_|can_use_capability|has_organization_permission|worker_organization_id|storefront_property_by_slug|public_api_key_organization)'$$,
  'every security definer function in app that writes also checks its caller');

-- The storefront's two public writers have no caller to ask about, which is the
-- point of them: anybody may call them. What stands in for the caller check is
-- the Property's own: app.storefront_property_by_slug() (published, an
-- operating Organization in good standing, the Entitlement, direct_booking on),
-- named in the sweep above only so these two are not read as unchecked. This
-- asserts they really are the only functions that rely on that, so the name is
-- not a way to pass the sweep for a writer that reaches Staff data.
select set_eq(
  $$select p.proname::text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join lateral (select regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body) as code
     where n.nspname = 'app' and p.prosecdef
       and code.body ~* '(insert|update|delete)\s'
       and code.body ~* 'storefront_property_by_slug'
       and code.body !~* '(current_user_id|accessible_|can_use_capability|has_organization_permission|worker_organization_id)'$$,
  array['storefront_submit_lead', 'storefront_create_direct_booking'],
  'the two public storefront writers rely on the published-listing gate, and nothing else does (SF-S1-*)');

-- The public API's two writers have no signed-in caller either: what stands in
-- for one is the key. app.public_api_key_organization() resolves the key's hash
-- to its Organization only while the key is active, unexpired, holds the scope
-- asked and its Organization is operating with the integrations capability
-- available. It is named in the sweep above only so these two are not read as
-- unchecked, and this asserts they really are the only functions that rely on
-- it, so the name is not a way to pass the sweep for a writer that reaches
-- Staff data (ADR 0085).
select set_eq(
  $$select p.proname::text
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      cross join lateral (select regexp_replace(p.prosrc, '--[^\n]*', '', 'g') as body) as code
     where n.nspname = 'app' and p.prosecdef
       and code.body ~* '(insert|update|delete)\s'
       and code.body ~* 'public_api_key_organization'
       and code.body !~* '(current_user_id|accessible_|can_use_capability|has_organization_permission|worker_organization_id)'$$,
  array['authenticate_public_api_key', 'public_api_create_reservation'],
  'the two public API writers rely on the key gate, and nothing else does (LY-S3-*)');

-- The assertion above is no longer vacuous, and that is the whole reason the
-- two numbers below are pinned. It swept eleven functions and none of them
-- wrote when it was written; staff and permissions brought ten more, three of
-- which write. All three were made to check their caller —
-- app.identify_staff_user() in 20260916002700, app.end_sessions_for() and
-- app.accept_staff_invitation() in 20260916002800 — rather than added to an
-- exception list, so the assertion still reads zero.
--
-- A coverage assertion that quietly matches nothing is the RG-S2-32 failure,
-- so the inventory is pinned beside it. When either number changes, read the
-- assertion again rather than update it.
--
-- Rooms and beds (20260916002900) brought two more, app.unit_can_be_blocked()
-- and app.unit_is_in_service(). Both are definers for the reason
-- app.unit_is_sellable() is — they consult rows the caller's policies may hide
-- — and neither writes, so the count of writers below is unchanged and the
-- sweep above still reads zero.
--
-- Housekeeping (20260916003000) brought two more. app.housekeeping_status_holder_is_a_room()
-- is a definer so a Unit the caller cannot see is still recognised as a bed,
-- and it does not write. app.mark_unit_dirty_after_check_out() writes: it is
-- the whole of what ranza_worker may do to housekeeping_unit_status, and it
-- names app.worker_organization_id(), which is what IG-12 asks of a writer.
-- The inspection setting (20260916003200) brought two that do not write:
-- app.has_organization_wide_reach(), so a policy can read the caller's
-- membership, and app.housekeeping_inspection_required(), so readiness never
-- reads an invisible setting as "off".
--
-- Maintenance (20260916004400) brought one, and it writes:
-- app.mark_unit_returned_to_service() is the whole of what ranza_worker may do
-- when a room comes back into service, and it names
-- app.worker_organization_id(). The request, hold and setting triggers are
-- invokers — they read only what the acting Staff Member already reaches — and
-- app.unit_is_in_service() was replaced, not added.
--
-- The service plan (20260916004600) brought one more, and it writes:
-- app.maintenance_service_is_recorded() sets an item's last service when its
-- work order is done, because finishing a work order is maintenance.manage and
-- the register is maintenance.equipment. It names
-- app.has_organization_permission() for the first of those before it writes.
-- The audit log's reach (20260916004200) brought five: the four the
-- audit.records read policy consults about its caller — which Properties,
-- which Organizations wholly, which with audit.read, and whether a location
-- belongs to a scope — and app.audit_location_names(), which names an archived
-- Property the ordinary policy hides. All five ask only about the caller and
-- none writes.
-- One guest in one Unit (20260916003700) brought one more,
-- app.unit_holds_one_occupancy(). A definer for the same reason again: whether
-- a Unit is free is not a question the actor's policies may shrink, or a room
-- reads empty because the viewer cannot see who is in it. It writes nothing.
-- The migration after it brought app.stay_and_reservation_agree(), which must
-- see a Reservation's every Stay to say whether they agree. It writes nothing
-- either. Then app.front_desk_closes_only_a_settled_folio(), which reads a
-- Folio's lines the front desk cannot see, to refuse closing one with money on
-- it; nothing written.
-- Suspension (20260916015000) brought two, neither of which writes.
-- app.organization_is_operating() answers whether an Organization has been
-- stopped, from a row the caller's policies would hide from a person who is
-- locked out. app.set_request_context() became a definer because it must read
-- public.users before any context exists, and users_read_self_and_colleagues
-- is written in terms of the context it is about to set: invoker, it would see
-- nothing and publish nobody for everyone.
-- Maintenance and the front desk arrived on separate branches; the counts
-- below are the union of both.
--
-- Close the day (20260916005100) brought two, both for the worker alone.
-- app.properties_due_for_close() is its second cross-Organization read (ADR
-- 0018 amended) and writes nothing; app.close_business_day_automatically()
-- writes a close and its event, and checks worker_organization_id() before
-- anything, which is what keeps the sweep above at zero.
-- Configuration (20260916006000) brought three more, none of which writes.
-- app.property_currency_is_fixed_by_its_first_folio() and
-- app.property_currency_is_fixed() must see every Folio at a Property whatever
-- the caller may read, so that narrowing the Folio read policy later cannot
-- make "none visible" read as "the currency may change".
-- app.folio_currency_is_its_propertys() holds the Property row while a Folio
-- opens, which a caller without update rights on properties cannot do; it is
-- gated on the caller's reach.
-- The Portal's self-service, the guardian's alerts and maintenance's escalation
-- (20260916018500 to 20260916018800) brought twenty-three, and ten write:
--
-- A Resident's own reach is app.resident_own_stay(), a definer nobody may call
-- and the functions below ask: it returns the Stay of the acting user, current
-- and a Resident's, and nothing else. Seven read as the Resident and write
-- nothing: resident_property_portal_info(), resident_announcements(),
-- resident_list_service_requests(), resident_list_maintenance_requests(),
-- resident_list_leave_requests(), resident_folio_statement() and
-- resident_instalment_schedule(). Five write, each beginning with that one
-- question: resident_acknowledge_announcement(), resident_create_service_request(),
-- resident_report_maintenance_fault(), resident_request_leave() and
-- resident_withdraw_leave_request() (20260916018800 made the last say it in its
-- own body). Writes a Resident may not make through a policy are made here, the
-- way ADR 0009 sets out, and never by widening one a Staff Member holds.
--
-- Staff: decide_leave_request() asks reach, attendance and leave.grant, because
-- there is no UPDATE grant on a request, and writes. record_guardian_contact()
-- asks reach, the front desk and front_desk.book, as record_guest_particulars()
-- does, and writes. escalate_service_request_to_maintenance() and
-- report_room_issue_to_maintenance() ask the gates of both screens and write a
-- work order. Eight writers so far.
--
-- The worker's: guardian_alert_candidates() and preventive_maintenance_candidates()
-- are the one definition each of what is due, executable by nobody, asked by
-- the two functions beside each; organizations_with_guardian_alerts_due() and
-- organizations_with_preventive_maintenance_due() list ids across Organizations
-- and nothing else, as properties_due_for_close() does; guardian_alerts_pending()
-- reads inside the worker's Organization and writes nothing; and
-- worker_generate_preventive_maintenance() writes the work orders the plan
-- raises, naming worker_organization_id() first. Nine and ten.
-- Food and beverage (20260916020600, 20260916020700, ADR 0077 Proposed) brought
-- twenty, every one a Staff Member's command that begins with the acting user and
-- asks blueprint 3.5's gates through fnb.gate() before it touches a row. All
-- twenty name insert or update in their own text and are writers: configuring an
-- outlet, a menu item, a modifier, a recipe line and a meal plan, assigning and
-- ending a Stay's plan, and the order's life from opening to settling. The
-- ledger writes of firing and settling go through inventory.write_movement() and
-- an insert into folio_lines inside the same bodies, so the figure that moves is
-- the order's own. They are asserted in food_and_beverage.test.sql (FB-S2, FB-S5,
-- FB-S6, FB-S9).
-- Inventory (20260916019500, 20260916019600, ADR 0075 Proposed) brought eleven,
-- every one a Staff Member's command, and every one begins with the acting user
-- and asks blueprint 3.5's gates through inventory.gate() before it touches a
-- row. Eight of them name insert or update in their own body and are counted as
-- writers below: create and update of a location and of an item, starting,
-- recording a line of, posting and cancelling a stock count. The other three,
-- inventory_post_movement(), inventory_transfer() and inventory_reverse_movement(),
-- write the ledger through inventory.write_movement() and so carry no such word
-- in their own text: the sweep counts them as definers and not as writers,
-- which is why the writers number rises by eight and not eleven. They are
-- asserted in platform_inventory.test.sql instead (INV-S1, INV-S5, INV-S8).
-- Procurement (20260916020000, 20260916020100, 20260916020200, ADR 0076
-- Proposed) brought nineteen, every one a Staff Member's command, and every one
-- begins with the acting user and asks blueprint 3.5's gates through
-- procurement.gate() or procurement.gate_organization() before it touches a
-- row. Eighteen of them name insert or update in their own body and are counted
-- as writers below. The nineteenth, procurement_create_purchase_order(), writes
-- the order through procurement.insert_purchase_order(), as
-- procurement_convert_requisition() does, so its own text carries no such word:
-- the sweep counts it as a definer and not as a writer, which is why the writers
-- number rises by eighteen and not nineteen. It is asserted in
-- platform_procurement.test.sql instead (PR-S1, PR-S3).
-- Webhook keyring rotation (20260916025300, ADR 0086) brought eight, three of
-- which write. update_webhook_endpoint() and rotate_webhook_endpoint_secret()
-- are Staff commands that ask webhook_endpoints_are_managed_by_caller() before
-- they touch a row; reencrypt_webhook_secrets() is the worker's and names
-- worker_organization_id() first. webhook_dispatch_is_allowed() is a gate read
-- by the worker's functions, webhook_endpoint_grace() hands a manager the end of
-- a grace window and never a secret, webhook_delivery_previous_secret() hands
-- the worker the previous secret of a delivery it holds the lease on, and
-- webhook_organizations_to_reencrypt() and webhook_secrets_to_reencrypt() are
-- the worker's two lists; none of the five writes.
-- Payments and distribution (20260916024000 to 024300, ADR 0084) brought
-- sixteen, and thirteen write. Every Staff command names current_user_id() and
-- asks app.payments_reaches() or app.distribution_reaches() before anything
-- else: configure_payment_gateway(), create_payment_intent() and its three
-- follow-ons, save_rate_plan(), save_rate_rule(), save_rate_restriction(),
-- remove_rate_restriction(), save_channel_connection(), record_channel_sync()
-- and import_channel_booking(). payment_gateway_credentials() reads only, and
-- hands the application ciphertext. The provider's side has no user: the three
-- functions a delivery reaches are executable by ranza_worker alone and name
-- worker_organization_id() before they read or write (reconcile_payment_webhook()
-- is the one that writes); payment_webhook_organization() lists one id.
-- quote_stay_rate() and property_revenue_forecast() are invokers.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.prosecdef),
  334,
  'the definer sweep looked at 334 functions; change this number deliberately');

-- The pattern wants whitespace after the verb, so a trigger comparing
-- tg_op = 'UPDATE' does not count as writing — app.unit_holds_one_occupancy
-- does exactly that and writes nothing. Reformatting such a comparison so that
-- a space follows the verb would turn this red for a function that is innocent;
-- read it before changing the number.
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.prosecdef
      and regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~* '(insert|update|delete)\s'),
  200,
  'two hundred of them write, which is what makes the assertion above a test');

-- CRM (20260916022000 to 022200) brought nineteen, sixteen of which write, and
-- every writer asks its caller first, through app.crm_reaches() or the
-- capability and reach functions beside it. The fifteen commands are the only
-- way a CRM row is written, because ranza_app holds SELECT and nothing else on
-- the nine tables; send_crm_campaign() is the sixteenth and the only one that
-- also queues messages, deciding each recipient once through app.crm_decide().
-- preview_crm_audience(), crm_campaign_delivery() and crm_account_production()
-- read and write nothing. Nineteen and sixteen.
--
-- Billing completeness (20260916018000, 018100) brought twelve, eleven of which
-- write, and every writer asks its caller first. line_is_corrected_elsewhere()
-- only answers whether a line may be reversed by a Staff Member's own
-- connection, because the policy that asks cannot read its own table. Seven are
-- the commands whose rule a policy cannot hold: post_taxed_charge() (the charge
-- and its tax are one act), post_folio_adjustment() (a discount is bounded by
-- what is owed), refund_payment() (by what was paid), open_split_folio(),
-- transfer_folio_charge() and reverse_folio_transfer() (a transfer is two lines
-- or none) and issue_folio_receipt() (the next number, with no gap).
-- record_deposit_event() writes the deposit's events, open_cashier_shift() and
-- close_cashier_shift() the drawer; post_deposit_event_to_ledger() is the
-- worker's, naming worker_organization_id() first, like
-- post_folio_line_to_ledger().
--
-- Accounting completeness (20260916021000) brought five, and every one writes
-- and asks its caller first, through finance.caller_keeps_the_books(): the
-- Organization is the caller's, they reach all of it, they hold
-- finance.manage_accounting and the finance capability is on. They are the
-- ledger's only human writers: reverse_journal_entry() (the exact mirror of a
-- manual or payroll entry, once), post_manual_journal_entry() (a balanced
-- adjusting entry), and create_, close_ and reopen_accounting_period(), the
-- last two writing the audit record in the same transaction.
-- The subledgers (20260916021100) brought six more writers, each asking the same
-- questions about the invoice's or bill's own Organization before it reads
-- anything else: record_ar_invoice(), record_ar_payment() and void_ar_invoice(),
-- and the payables' three. Every one posts its ledger entry in the same act.
-- Payroll (20260916021200) brought the seventh, the worker's:
-- post_payroll_run_to_ledger() names worker_organization_id() first and derives
-- every posting from the run and its payslips, never from the event.
-- The last (20260916021300) is open_chart_of_accounts(): the standard chart for
-- an Organization that has none, asking the same four questions first.
--
-- White-label, feature configuration and the command palette (20260916022500,
-- 20260916022600, ADR 0081) brought nine, and five write. verify_brand_domain()
-- and disable_brand_domain() are the only ways a custom domain's status moves:
-- each asks reach to the whole Organization, branding.manage and the
-- Configuration capability, and records itself in audit.records.
-- set_organization_default_locale(), set_property_capability_enabled() and
-- set_feature_configuration() are configuration's commands, each asking
-- accessible_*, configuration.manage and the Configuration capability before
-- anything is read. The capability command is also where Entitlements are held
-- to: a capability is only switched for a module the Organization holds, and
-- the pair is the catalogue's, never the caller's (WL-S2-03). The other four
-- write nothing. resolve_brand_by_host() and brand_logo_by_host() draw a
-- verified hostname's brand for a Portal page before anybody has signed in, so
-- they answer for status verified and return no identifier.
-- verified_email_sender() answers only for an address on a domain the
-- Organization has proved, and brand_email_sender_settings() is the Branding
-- screen's read of the sender columns, which no role is granted to select.
--
-- The Turkey pack (20260916023500 to 20260916023700, ADR 0083) brought fifteen,
-- eleven of which write, and every writer asks the three gates of
-- turkey_pack and a compliance.* permission before anything else:
-- tr_kbs_save_settings(), tr_kbs_record_dispatch() and tr_kbs_mark_dispatch()
-- (compliance.kbs), tr_kbs_identity_for_stay() (compliance.kbs, and the one
-- place an identity number is read out for a report, which it records),
-- tr_gib_configure_series(), tr_gib_issue_document(), tr_gib_record_submission()
-- and tr_gib_cancel_document() (compliance.gib), and tr_kvkk_set_retention(),
-- tr_kvkk_open_request() and tr_kvkk_resolve_request() (compliance.kvkk). The
-- four that read write nothing: tr_kbs_queue(), tr_gib_folio_header() and
-- tr_gib_folio_lines() ask their caller, and tr_gib_invoice_basis() is the one
-- definition of what an invoice of a Folio is made of, executable by nobody, which
-- the others call.
--
-- The public storefront (20260916023100, 20260916023200, ADR 0082) brought six,
-- and three write. They are the first definers whose caller has no identity, so
-- none asks one: storefront_resolve_property(), storefront_list_properties()
-- and storefront_search_availability() read what a published Property says and
-- sells, through the published-listing gate (storefront_property_by_slug(), an
-- invoker nobody may execute), and return no identifier but the offered room's.
-- storefront_submit_lead() and storefront_create_direct_booking() write a lead
-- and a booking and name that same gate before anything, and count the caller
-- first. storefront_save_property_listing() is the Staff command that publishes
-- a page, and asks reach, configuration.manage and both capabilities itself.
-- app.reservation_is_priced_when_taken() was replaced, not added, so a booking
-- taken with nobody signed in is stamped with its price.
--
-- Loyalty, bookable resources and the public API (20260916024500 to 024800)
-- brought twenty-two, fifteen of which write, and every writer asks its caller
-- first: through app.loyalty_reaches(), app.resources_reaches() and
-- app.api_keys_reach(), or, for the two public API writers, the key itself
-- (above). Eight of the loyalty definers write (the tier, the point entry, the
-- offer and the orders, three of those the Resident's own path, which asks
-- app.resident_own_stay() and the Resident form of the capability gate); the
-- two Resident readers, the key's six readers and the three resource definers'
-- reads write nothing. Twenty-two and fifteen.
--
-- Notification deliverability (20260916025500, 20260916025600, ADR 0087)
-- brought five, and none writes: the worker's reads of what to say and to whom.
-- direct_booking_notification_details() answers what the confirmation of a
-- storefront booking says; resident_overdue_alert_candidates() is the one
-- definition of which Resident is told an instalment is overdue, executable by
-- nobody, asked by organizations_with_resident_overdue_alerts_due() and
-- resident_overdue_alerts_pending(); inventory_low_stock_alert_targets() names
-- who is told an item is low. Every callable one names worker_organization_id()
-- before it reads. storefront_create_direct_booking() gained two arguments and
-- was replaced under its own name, so the sweep neither gained nor lost it.
--
-- Part B: the inventory itself, so a hundred-and-sixty-third definer is a red test
-- rather than a silent addition. The first eleven are the ones IG-12 gives a
-- reason for; the ten after are staff and permissions; two are rooms and beds;
-- four are housekeeping; two are maintenance; five are the audit log's reach;
-- three are the front desk's; two are the worker's close; three are
-- configuration's; and the last is has_organization_wide_administrator(), which
-- the staff triggers ask so an Organization keeps somebody organization-wide
-- who can add staff (SP-S1-38). It reads memberships whatever the caller may
-- see and is granted to nobody. After it, reservation_is_priced_when_taken()
-- stamps a Guest booking with its price (ADR 0038): a definer only so it may
-- hold the Property row FOR SHARE against a currency change, reach-gated like
-- folio_currency_is_its_propertys(), and it writes nothing but NEW. The last
-- two post room nights (ADR 0038): post_room_nights() for the close and
-- post_room_nights_for_departure() for check-out. Posting a night is the
-- close's and the check-out's act rather than finance.post_charge's, so they
-- are definers; both write, and both check their caller — close_day or the
-- worker in its Organization, and check_out — which is what makes nine
-- writers. Amending a booking (ADR 0039) brought two more.
-- amend_reservation() is the command: the update policy on reservations is
-- keyed on the new status, so the dates and Unit are changed by a definer that
-- asks can_use_capability and has_organization_permission for front_desk.amend
-- before anything else, rather than by a grant every check-in holder would
-- share. It writes, and is the tenth writer.
-- reservation_is_priced_for_its_new_kind() re-stamps a booking moved to another
-- kind of Unit, a definer for the insert stamp's reason, and writes only NEW.
-- change_departure() is slice 2's command, an in-house Stay's planned end and
-- its booking's, checked like amend_reservation(); the eleventh writer.
-- Slice 3 brought two more writers. move_stay() is its command, checked the
-- same way. mark_unit_dirty_after_move() is the worker's half, as
-- mark_unit_dirty_after_check_out() is: it names worker_organization_id()
-- first, and reads which room was left from the revision, never from the
-- event's payload.
-- The other seven are named in the comments above.
-- The decision sheet (20260916009500-009720) brought none. Its closed-day
-- triggers, app.reservations_keep_closed_days() among them, are invokers, and
-- the three access migrations replaced two definers and changed a grant.
-- Integrations (20260916010000) brought two writers, record_integration_failure()
-- and resolve_failed_operation(), both checking their caller. 20260916011200
-- replaced both: the first is gone, the second takes a reason, and nine more
-- came with the webhook (ADR 0045), all of them writers. Four of the writers are the worker's
-- and name worker_organization_id() first: enqueue_webhook_deliveries() (from an
-- event, never from its payload), webhook_delivery_secret(),
-- record_webhook_attempt() and claim_webhook_delivery(), which leases one due
-- delivery in its Organization. A fifth, due_webhook_deliveries(), only lists
-- which are due across Organizations, as the export lists do, and writes
-- nothing. Five are Staff
-- Members' commands and ask blueprint 3.5's gates themselves because a definer
-- bypasses the policies: create_webhook_endpoint(), remove_webhook_endpoint()
-- and send_webhook_test() with reach to the whole Organization, and
-- retry_failed_operation() and cancel_failed_operation() with reach to the
-- failure's Property. resolve_failed_operation() asks the same.
-- The review of the webhook added two readers to 20260916011200, and neither
-- writes. app.webhook_event_source() reads the reservation, stay or folio line an
-- outbox event names, whatever the worker's absent policies would show, because
-- what is sent is built from that row and not from the event's payload; only
-- app.enqueue_webhook_deliveries() calls it. app.webhook_endpoint_urls() hands
-- back each endpoint's address in full to someone who manages endpoints and cut
-- at the query string to anyone else, the column itself having no grant, and asks
-- the same gates as the read policy before it answers.
-- Data export (20260916010100) brought two lists for the worker,
-- export_schedules_due() and pending_data_exports(), neither of which writes.
-- Its second half (20260916010710) brought thirteen, and the worker is how every
-- one of them is reached but one. Four write an export and all four name
-- worker_organization_id() first: claim_data_export(), complete_data_export(),
-- fail_data_export() and expire_data_export(); a fifth, run_export_schedule(),
-- starts one from a schedule. Five read a dataset for the export's requester,
-- not for the caller — export_guests(), export_reservations(), export_units(),
-- export_folio_lines() and export_audit_records() — and two list work across
-- Organizations, stalled_data_exports() and expired_data_exports(), as the
-- close-the-day list does. The last, read_data_export_file(), is the runtime
-- role's way to a file and asks who is asking. None of the readers writes. They
-- call capability_is_available() because a worker has no Staff Member for
-- can_use_capability() to ask about.
-- Stored files (20260916019050) brought three. The file of an export may be in
-- the object store rather than in its row: data_export_file_name() tells the
-- worker what to register the object under and writes nothing,
-- complete_data_export_stored() is complete_data_export()'s twin and writes
-- (the export and its event), and read_data_export_stored_file() is
-- read_data_export_file()'s for the runtime role, asking the same questions.
-- The first two name worker_organization_id() before anything; the third names
-- the acting user.
-- The ledger (20260916010600) brought one, and it writes:
-- post_folio_line_to_ledger() is the only way a journal entry exists. It is the
-- worker's, it names worker_organization_id() first, and it derives every
-- posting from the Folio line rather than from the event it was handed.
-- HR (20260916010800) brought three, and none writes:
-- app.hr_employee_is_reachable() and app.hr_employee_is_manageable() answer, for
-- a leave request or a payslip that carries no Property, whether the acting
-- Staff Member reaches the employee it belongs to and, for a write, whether the
-- gates hold where the employee is. Definers so that each policy asking owns
-- the answer and does not lean on the employee read policy it would otherwise
-- go through, which a test could not tell from a clause of its own. The third,
-- app.hr_today(), is what "a period has ended" and "a termination has happened"
-- are measured against: a Property's calendar date, or the earliest one across
-- an Organization's. A definer so the triggers that ask it can ask it of
-- whoever is writing; it reads time zones and returns a date.
-- HR payroll production (20260916021600) brought four, and all four write:
-- reverse_payroll_run() is the only way a reversal exists, and checks
-- hr.approve_payroll across the Organization before it reads a payslip;
-- record_payslip_payout() is the only way a payout record exists, checks
-- hr.manage_payroll or hr.approve_payroll, and is idempotent by key;
-- hr_clock_in() and hr_clock_out() find the employee record linked to the
-- acting login for somebody who may not read the directory, and write one time
-- entry for that employee and for nobody else.
-- The reversal's posting (20260916025000) is a fifth, and the worker's, and it
-- is the one of the five that does not write by its own hand:
-- post_payroll_reversal_to_ledger() names worker_organization_id() first and
-- has the finance module write the exact mirror of the entry the reversed run
-- made, never a figure of its own.
-- The expected arrival (20260916011000) brought one, and it writes:
-- change_expected_arrival() is the only way a booking's expected time changes
-- after it is taken, checked like amend_reservation() with the gates and
-- front_desk.amend before it reads anything.
-- An invitation link (20260916011900) brought one, and it writes nothing:
-- staff_invitation_state() tells the page behind a link what state it is in,
-- for somebody who cannot sign in yet, from the digest of a token alone.
-- A dated wage (20260916011910) brought one, and it writes nothing:
-- hr_payroll_approved_through() tells the trigger that refuses a wage in an
-- approved month which month that is, for a manager who cannot read the runs;
-- it answers null to anybody who may not manage HR in the Organization.
-- A brand (20260916011100) brought one, and it writes nothing:
-- resident_organization_ids() is the Resident's counterpart of
-- accessible_organization_ids() (ADR 0009, ADR 0046): the Organizations the
-- acting user has a current Stay with. A definer, as resident_stay_property_ids()
-- is, so that each policy asking owns the answer and does not lean on the Stays
-- read policy beneath it.
-- Which gender a room admits (20260916013600) brought six, and one writes.
-- Four triggers, booking_is_admitted(), stay_is_admitted(),
-- room_keeps_whom_it_admits() and guest_keeps_their_rooms(), and room_admits(),
-- which the first two ask: definers for unit_is_sellable()'s reason, so the
-- rule holds whatever the writer may read, and none writes but NEW. set_room_admits() is the only way a room's
-- gender changes after it is added, because a column grant would be shared by
-- the maintenance policy on the same table; it asks reach, the front desk
-- capability and accommodation.configure before it writes, the thirtieth
-- writer.
-- A Guest's particulars (20260916013700) brought one, and it writes:
-- record_guest_particulars() is the only way a row of guest_particulars is
-- written, because a plain upsert would need the writer to pass the read policy
-- too, and a role may book without reading particulars. It asks reach, the
-- front desk capability and front_desk.book before it writes, the thirty-first.
-- A Portal invitation (20260916013900) brought five, and three write:
-- invite_guest_to_portal() and withdraw_portal_invitation() ask reach, the front
-- desk, the Portal capability and guests.invite_to_portal before they write, and
-- accept_portal_invitation() asks only that the user is signed in, because the
-- link is its credential: the thirty-second to thirty-fourth. The holder of a
-- link cannot sign in yet, so portal_invitation_state() reads without a user and
-- answers only to the digest of a token. stay_follows_its_guests_login() writes
-- NEW alone, to give a Stay the login its Guest has already.
-- A Resident's room and balance (20260916013910) brought two, and neither
-- writes: resident_stay_room_ids() is resident_stay_accommodation_unit_ids()'s
-- parent, for a policy that may not ask the table it guards, and
-- resident_folio_balances() sums the acting user's own current Folios because a
-- policy on folio_lines would hand them every line the desk typed.
-- A Guest's identity document (20260916014200) brought one more, and it writes
-- nothing: reveal_guest_identity_document() is the only way a document number
-- leaves the database, because the runtime role is not granted the column. A
-- definer to read what its caller may not select, it asks reach and
-- guests.read_particulars, and the module records, in its own transaction,
-- that somebody looked. The record function was replaced, not added to.
-- A Resident's next instalment (20260916013920) brought one, and it writes
-- nothing: resident_next_instalments() reads app.payment_plan_standing(), the
-- one definition of overdue, as its owner, because a student has no reach and
-- the standing is security invoker. What keeps it to the student's own Stays
-- is its body (the user, the booking, current, the Resident's gates), asserted
-- in resident_next_instalment.test.sql.
-- A Resident's instalments (20260916013810) brought five, and three write.
-- create_payment_plan() and revise_payment_plan() are the only ways a plan or
-- an instalment is written, because nothing is granted on either table: the
-- first asks reach, the front desk, billing and front_desk.book, the second
-- reach, billing and finance.post_charge. post_due_instalments() is the
-- worker's, names worker_organization_id() first, and charges what has fallen
-- due: the thirty-fifth to thirty-seventh writers. The other two write
-- nothing and are the worker's: instalments_ready() is the one definition of
-- what may be charged, granted to nobody and asked by the other two, and
-- properties_with_instalments_due() lists which Properties have something to
-- charge, as properties_due_for_close() does, because every Property's clock
-- must be read before any Organization's context can be set.
--
-- Four are guided import's (ADR 0065). Two are triggers: the counts of an
-- import follow its rows, which the uploader may settle and whose counts they
-- may not write, and closing an import leaves its ready rows unimported, which
-- whoever stops somebody else's import cannot see. Each asks that its caller
-- reaches the import's Property or is the worker for its Organization, and
-- they are the thirty-eighth and thirty-ninth writers. forget_import_rows() is
-- the worker's, names worker_organization_id() and deletes what a file held
-- after seven days: the fortieth. imports_past_retention() writes nothing and
-- lists which imports are due across Organizations, for the reason
-- properties_due_for_close() does.
-- Two are reversing a check-out (20260916015600, ADR 0068). reverse_check_out()
-- is the command: it asks the five gates and front_desk.reverse_check_out
-- itself, and is the forty-first writer. stay_status_is_recorded() is the
-- trigger that keeps a Stay's history, a definer because a request has no
-- insert grant on it, and writes the actor from app.current_user_id(): the
-- forty-second.
--
-- reopen_business_day() (20260916015700) reopens the latest closed day. It asks
-- the five gates and front_desk.reopen_day itself, and is the forty-third writer:
-- the one thing that marks a close reopened and writes the record of it.
--
-- reinstate_reservation() (20260916015800) puts a cancelled or no-show booking
-- back as confirmed. It asks the five gates and front_desk.amend itself, and is
-- the forty-fourth writer: the one thing that draws the arrow out of cancelled
-- and writes the revision that says why.
select set_eq(
  $$select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'app' and p.prosecdef$$,
  array['accessible_organization_ids','accessible_property_ids',
        'can_use_capability','can_use_capability_in_organization',
        'capability_is_available','property_today','resident_can_use_capability',
        'resident_stay_accommodation_unit_ids','resident_stay_property_ids',
        'unit_has_no_current_occupant','unit_is_sellable',
        'accept_staff_invitation','end_sessions_for','has_organization_permission',
        'identify_staff_user','membership_role_is_active',
        'organization_keeps_an_administrator','organization_permissions',
        'role_change_keeps_an_administrator','role_is_not_held',
        'role_permissions_are_in_the_catalogue',
        'unit_can_be_blocked','unit_is_in_service',
        'housekeeping_status_holder_is_a_room','mark_unit_dirty_after_check_out',
        'has_organization_wide_reach','housekeeping_inspection_required',
        'mark_unit_returned_to_service', 'maintenance_service_is_recorded',
        'audit_reachable_locations','audit_whole_organization_ids',
        'audit_reader_organization_ids','audit_location_is_in_scope',
        'audit_location_names',
        'unit_holds_one_occupancy','stay_and_reservation_agree',
        'front_desk_closes_only_a_settled_folio',
        'properties_due_for_close','close_business_day_automatically',
        'property_currency_is_fixed_by_its_first_folio',
        'folio_currency_is_its_propertys','property_currency_is_fixed',
        'has_organization_wide_administrator',
        'reservation_is_priced_when_taken',
        'post_room_nights', 'post_room_nights_for_departure',
        'amend_reservation', 'reservation_is_priced_for_its_new_kind',
        'change_departure', 'move_stay', 'mark_unit_dirty_after_move',
        'resolve_failed_operation', 'enqueue_webhook_deliveries',
        'claim_webhook_delivery', 'due_webhook_deliveries',
        'webhook_delivery_secret',
        'record_webhook_attempt', 'create_webhook_endpoint',
        'remove_webhook_endpoint', 'send_webhook_test',
        'retry_failed_operation', 'cancel_failed_operation',
        'webhook_event_source', 'webhook_endpoint_urls',
        'export_schedules_due', 'pending_data_exports',
        'stalled_data_exports', 'expired_data_exports', 'claim_data_export',
        'export_guests', 'export_reservations', 'export_units',
        'export_folio_lines', 'export_audit_records', 'complete_data_export',
        'fail_data_export', 'expire_data_export', 'run_export_schedule',
        'read_data_export_file',
        'post_folio_line_to_ledger', 'change_expected_arrival',
        'hr_employee_is_reachable', 'hr_employee_is_manageable', 'hr_today',
        'resident_organization_ids', 'staff_invitation_state',
        'hr_payroll_approved_through',
        'room_admits',
        'booking_is_admitted', 'stay_is_admitted',
        'room_keeps_whom_it_admits', 'guest_keeps_their_rooms',
        'set_room_admits', 'record_guest_particulars',
        'invite_guest_to_portal', 'withdraw_portal_invitation',
        'portal_invitation_state', 'portal_invitation_matches_email',
        'accept_portal_invitation',
        'stay_follows_its_guests_login',
        'resident_stay_room_ids', 'resident_folio_balances',
        'resident_next_instalments',
        'reveal_guest_identity_document',
        'create_payment_plan', 'revise_payment_plan', 'instalments_ready',
        'properties_with_instalments_due', 'post_due_instalments',
        'import_counts_follow_rows', 'import_closing_leaves_rows',
        'imports_past_retention', 'forget_import_rows',
        'organization_is_operating', 'set_request_context',
        'reverse_check_out', 'stay_status_is_recorded', 'reopen_business_day',
        'reinstate_reservation',
        'resident_own_stay', 'resident_property_portal_info',
        'resident_announcements', 'resident_acknowledge_announcement',
        'resident_create_service_request', 'resident_list_service_requests',
        'resident_report_maintenance_fault', 'resident_list_maintenance_requests',
        'resident_request_leave', 'resident_list_leave_requests',
        'resident_withdraw_leave_request', 'decide_leave_request',
        'resident_folio_statement', 'resident_instalment_schedule',
        'record_guardian_contact', 'guardian_alert_candidates',
        'organizations_with_guardian_alerts_due', 'guardian_alerts_pending',
        'escalate_service_request_to_maintenance',
        'report_room_issue_to_maintenance', 'preventive_maintenance_candidates',
        'organizations_with_preventive_maintenance_due',
        'worker_generate_preventive_maintenance',
        'update_guest', 'guest_privacy_status', 'set_guest_legal_hold',
        'anonymize_guest', 'find_guest_duplicate_candidates',
        'preview_guest_merge', 'merge_guests',
        'confirm_tentative_reservation', 'release_expired_holds',
        'line_is_corrected_elsewhere', 'post_taxed_charge', 'post_folio_adjustment',
        'refund_payment', 'open_split_folio', 'transfer_folio_charge',
        'reverse_folio_transfer', 'issue_folio_receipt', 'record_deposit_event',
        'post_deposit_event_to_ledger', 'open_cashier_shift', 'close_cashier_shift',
        'data_export_file_name', 'complete_data_export_stored',
        'read_data_export_stored_file',
        'reverse_journal_entry', 'post_manual_journal_entry',
        'create_accounting_period', 'close_accounting_period',
        'reopen_accounting_period',
        'record_ar_invoice', 'record_ar_payment', 'void_ar_invoice',
        'record_ap_bill', 'record_ap_payment', 'void_ap_bill',
        'post_payroll_run_to_ledger', 'open_chart_of_accounts',
        'reverse_payroll_run', 'record_payslip_payout', 'hr_clock_in',
        'hr_clock_out', 'post_payroll_reversal_to_ledger',
        'verify_brand_domain', 'disable_brand_domain', 'resolve_brand_by_host',
        'brand_logo_by_host', 'verified_email_sender',
        'brand_email_sender_settings', 'set_organization_default_locale',
        'set_property_capability_enabled', 'set_feature_configuration',
        'inventory_create_location', 'inventory_update_location',
        'inventory_create_item', 'inventory_update_item',
        'inventory_post_movement', 'inventory_transfer',
        'inventory_reverse_movement', 'inventory_start_stock_count',
        'inventory_record_count_line', 'inventory_post_stock_count',
        'inventory_cancel_stock_count',
        'tr_kbs_save_settings', 'tr_kbs_queue', 'tr_kbs_identity_for_stay',
        'tr_kbs_record_dispatch', 'tr_kbs_mark_dispatch',
        'tr_gib_invoice_basis', 'tr_gib_folio_header', 'tr_gib_folio_lines',
        'tr_gib_configure_series', 'tr_gib_issue_document',
        'tr_gib_record_submission', 'tr_gib_cancel_document',
        'tr_kvkk_set_retention', 'tr_kvkk_open_request',
        'tr_kvkk_resolve_request',
        'create_crm_account', 'update_crm_account', 'link_crm_account_guest',
        'unlink_crm_account_guest', 'link_crm_account_booking_group',
        'unlink_crm_account_booking_group', 'record_guest_marketing_consent',
        'create_crm_segment', 'update_crm_segment', 'create_crm_campaign',
        'update_crm_campaign', 'cancel_crm_campaign', 'send_crm_campaign',
        'record_crm_interaction', 'record_crm_feedback',
        'respond_to_crm_feedback', 'preview_crm_audience',
        'crm_campaign_delivery', 'crm_account_production',
        'storefront_resolve_property', 'storefront_list_properties',
        'storefront_search_availability', 'storefront_create_direct_booking',
        'storefront_submit_lead', 'storefront_save_property_listing',
        'procurement_create_supplier', 'procurement_update_supplier',
        'procurement_set_approval_threshold', 'procurement_create_requisition',
        'procurement_submit_requisition', 'procurement_decide_requisition',
        'procurement_convert_requisition', 'procurement_create_purchase_order',
        'procurement_submit_purchase_order', 'procurement_approve_purchase_order',
        'procurement_cancel_purchase_order', 'procurement_close_purchase_order',
        'procurement_post_goods_receipt', 'procurement_post_supplier_return',
        'procurement_record_supplier_invoice', 'procurement_approve_supplier_invoice',
        'procurement_dispute_supplier_invoice', 'procurement_void_supplier_invoice',
        'procurement_book_invoice_to_ap',
        'configure_payment_gateway', 'payment_gateway_credentials',
        'create_payment_intent', 'record_payment_intent_checkout',
        'fail_payment_intent', 'cancel_payment_intent',
        'payment_webhook_organization', 'payment_gateway_webhook_material',
        'reconcile_payment_webhook', 'save_rate_plan', 'save_rate_rule',
        'save_rate_restriction', 'remove_rate_restriction',
        'save_channel_connection', 'record_channel_sync',
        'import_channel_booking',
        'fnb_create_outlet', 'fnb_update_outlet',
        'fnb_create_menu_item', 'fnb_update_menu_item',
        'fnb_create_modifier', 'fnb_update_modifier',
        'fnb_set_recipe_line', 'fnb_remove_recipe_line',
        'fnb_create_meal_plan', 'fnb_update_meal_plan',
        'fnb_assign_stay_meal_plan', 'fnb_end_stay_meal_plan',
        'fnb_open_order', 'fnb_add_line',
        'fnb_fire_order', 'fnb_advance_kot_line',
        'fnb_void_line', 'fnb_void_order',
        'fnb_apply_discount', 'fnb_settle_order',
        'save_loyalty_tier', 'delete_loyalty_tier', 'loyalty_record_points',
        'save_upsell_offer', 'create_upsell_order', 'decide_upsell_order',
        'resident_upsell_offers', 'resident_request_upsell',
        'resident_upsell_orders', 'resident_cancel_upsell',
        'save_bookable_resource', 'book_resource', 'set_resource_booking_status',
        'create_public_api_key', 'revoke_public_api_key',
        'authenticate_public_api_key', 'public_api_properties',
        'public_api_availability', 'public_api_reservations',
        'public_api_folios', 'public_api_resources',
        'public_api_create_reservation',
        'webhook_dispatch_is_allowed', 'webhook_delivery_previous_secret',
        'update_webhook_endpoint', 'rotate_webhook_endpoint_secret',
        'webhook_endpoint_grace', 'webhook_organizations_to_reencrypt',
        'webhook_secrets_to_reencrypt', 'reencrypt_webhook_secrets',
        'direct_booking_notification_details',
        'resident_overdue_alert_candidates',
        'organizations_with_resident_overdue_alerts_due',
        'resident_overdue_alerts_pending',
        'inventory_low_stock_alert_targets'],
  'and they are exactly the three hundred and thirty-four the design gives a reason for');

-- ---------------------------------------------------------------------------
-- Who asks the three-gate question (IG-14)
-- ---------------------------------------------------------------------------
-- app.capability_is_available() is gates 1-3 and deliberately lacks reach. The
-- two names are one word apart, and only app.can_use_capability() is a whole
-- gate, so calling the three-gate one where the four-gate one was meant reads
-- as correct at the call site and removes the reach check silently.
--
-- Its callers are pinned from the catalogue, comments stripped, in every
-- schema. can_use_capability() adds a Staff Member's reach and
-- resident_can_use_capability() a Resident's; every other caller asks whether a
-- Property has something switched on — housekeeping for readiness and the
-- worker's room writers, the front desk for the worker's close and the nights
-- it posts — not whether whoever is calling may reach it. The four export
-- readers (20260916010710) are the same case with the reach written beside it:
-- the caller is the worker, so the reach asked is the export requester's own,
-- from app.export_requester_properties(). The last two are the guardian's and
-- the service plan's candidate lists (20260916018600, 20260916018700): the
-- caller is the worker again, scoped to one Organization, and "does this
-- Property keep billing, attendance or maintenance" is the whole of the gate.
-- The Resident's overdue-instalment list and the low-stock recipients
-- (20260916025600) are the same case: the worker, one Organization, and whether
-- the Property keeps billing, or inventory, is the whole of the gate.
-- app.public_api_key_organization() is the public API's: the caller is a key,
-- whose reach is its own Organization, and "does one of its Properties have
-- integrations on" is the whole of the gate. A new caller is a red test that
-- makes somebody decide which of the two they meant.
select set_eq(
  $$select n.nspname || '.' || p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname !~ '^pg_'
       and regexp_replace(p.prosrc, '--[^\n]*', '', 'g') ~ 'capability_is_available\s*\('
       and not (n.nspname = 'app' and p.proname = 'capability_is_available')$$,
  array['app.can_use_capability', 'app.resident_can_use_capability',
        'app.status_is_ready', 'app.mark_unit_dirty_after_check_out',
        'app.mark_unit_returned_to_service', 'app.mark_unit_dirty_after_move',
        'app.properties_due_for_close', 'app.close_business_day_automatically',
        'app.room_nights_due',
        'app.instalments_ready', 'app.post_due_instalments',
        'app.export_guests', 'app.export_reservations', 'app.export_units',
        'app.export_folio_lines',
        'app.guardian_alert_candidates', 'app.resident_overdue_alert_candidates',
        'app.inventory_low_stock_alert_targets',
        'app.preventive_maintenance_candidates',
        'app.storefront_property_by_slug', 'app.storefront_resolve_property',
        'app.storefront_list_properties', 'app.public_api_key_organization'],
  'app.capability_is_available() is called by exactly the functions that mean gates 1-3');

-- A policy is where app.can_use_capability() is consulted, so a policy is the
-- likeliest place for the three-gate one to be called by mistake; a view is
-- the other place a query can hide. Both hold deparsed text, with no comments.
select is_empty(
  $$select 'policy ' || schemaname || '.' || tablename || ' ' || policyname
      from pg_policies
     where coalesce(qual, '') || ' ' || coalesce(with_check, '')
           ~ 'capability_is_available\s*\('
    union all
    select 'view ' || schemaname || '.' || viewname
      from pg_views
     where schemaname not in ('pg_catalog', 'information_schema')
       and definition ~ 'capability_is_available\s*\('$$,
  'and no policy or view calls it');

-- Proof the policy sweep reads text that names gates: dozens of policies ask
-- app.can_use_capability(), in the same deparsed form.
select ok(
  (select count(*) from pg_policies
    where coalesce(qual, '') || ' ' || coalesce(with_check, '')
          ~ 'can_use_capability\s*\(') > 0,
  'and the policy sweep would see a gate named in a policy');

select finish();
rollback;

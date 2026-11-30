-- The shipped front desk closes only a settled Folio (FO-DIFF-02, ADR 0030, ADR 0068; 20260916015500).
--
-- front_desk_permissions.test.sql proves the settled-only rule for a custom
-- check-out-only role, which never held finance.manage_folio. The shipped
-- front_desk role does, and that permission used to exempt its holder from the
-- rule. Everything here is the SHIPPED roles (role_scope_id all zeros), so the
-- suite fails for the role Ranza actually ships and not for one nobody has.
--
-- Fixtures are relative to the Property's own today.
begin;
select plan(16);

insert into public.users (id, email) values
  ('c1111111-1111-4111-8111-111111111111', 'fc-desk@example.test'),
  ('c2222222-2222-4222-8222-222222222222', 'fc-finance@example.test'),
  ('c3333333-3333-4333-8333-333333333333', 'fc-manager@example.test'),
  ('c4444444-4444-4444-8444-444444444444', 'fc-custom-desk@example.test');

insert into public.organizations (id, name, status) values
  ('c0a11111-1111-4111-8111-111111111111', 'Folio Close Organization', 'active');
insert into public.properties (id, organization_id, name, currency) values
  ('c0b11111-1111-4111-8111-111111111111',
   'c0a11111-1111-4111-8111-111111111111', 'Folio Close Property', 'TRY');
insert into public.subscriptions (organization_id, status) values
  ('c0a11111-1111-4111-8111-111111111111', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('c0a11111-1111-4111-8111-111111111111', 'front_office'),
  ('c0a11111-1111-4111-8111-111111111111', 'billing_folios');
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('c0b11111-1111-4111-8111-111111111111',
   'c0a11111-1111-4111-8111-111111111111', 'front_desk', true),
  ('c0b11111-1111-4111-8111-111111111111',
   'c0a11111-1111-4111-8111-111111111111', 'finance', true);

-- A desk the Organization composed itself: it can read money and check out, and
-- is not the shipped front_desk. It must not override the settled-only rule.
insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
  ('c0a11111-1111-4111-8111-111111111111', 'money_desk',
   'c0a11111-1111-4111-8111-111111111111', 'Desk that reads money',
   array['front_desk.check_out', 'finance.manage_folio']);

insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('c0a11111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111111',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c0a11111-1111-4111-8111-111111111111', 'c2222222-2222-4222-8222-222222222222',
   'finance', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c0a11111-1111-4111-8111-111111111111', 'c3333333-3333-4333-8333-333333333333',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('c0a11111-1111-4111-8111-111111111111', 'c4444444-4444-4444-8444-444444444444',
   'money_desk', 'c0a11111-1111-4111-8111-111111111111', 'organization_wide');

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity)
select ('c0c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c0b11111-1111-4111-8111-111111111111',
       'c0a11111-1111-4111-8111-111111111111', 'FC-' || n, 'room', 2
from generate_series(1, 6) as n;

-- Six Stays, all begun a day ago: 1 owing and departed, 2 settled and departed,
-- 3 in house with money on it, 4 owing and departed (the custom desk's), 5
-- owing and departed (finance's), 6 settled and departed, closed already.
insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, stay_type, status,
   starts_on, ends_on)
select ('c0f1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'c0a11111-1111-4111-8111-111111111111',
       'c0b11111-1111-4111-8111-111111111111',
       ('c0c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'guest', 'in_house',
       app.property_today('c0b11111-1111-4111-8111-111111111111') - 1,
       app.property_today('c0b11111-1111-4111-8111-111111111111') + 2
from generate_series(1, 6) as n;

insert into public.folios (id, organization_id, property_id, stay_id, currency)
select ('c0f2222' || n || '-2222-4222-8222-222222222222')::uuid,
       'c0a11111-1111-4111-8111-111111111111',
       'c0b11111-1111-4111-8111-111111111111',
       ('c0f1111' || n || '-1111-4111-8111-111111111111')::uuid, 'TRY'
from generate_series(1, 6) as n;

-- Every Folio carries a charge; the settled ones also carry the payment that
-- cancels it. Posted before the Stays depart, while the Folio is open.
insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor)
select 'c0a11111-1111-4111-8111-111111111111',
       'c0b11111-1111-4111-8111-111111111111',
       ('c0f2222' || n || '-2222-4222-8222-222222222222')::uuid,
       'charge', 'Minibar', 5000
from generate_series(1, 6) as n;

insert into public.folio_lines
  (organization_id, property_id, folio_id, line_type, description, amount_minor,
   payment_method)
select 'c0a11111-1111-4111-8111-111111111111',
       'c0b11111-1111-4111-8111-111111111111',
       ('c0f2222' || n || '-2222-4222-8222-222222222222')::uuid,
       'payment', 'Cash', -5000, 'cash'
from unnest(array[2, 6]) as n;

update public.stays set status = 'departed', ends_on = app.property_today(property_id)
 where id in (
   'c0f11111-1111-4111-8111-111111111111', 'c0f11112-1111-4111-8111-111111111111',
   'c0f11114-1111-4111-8111-111111111111', 'c0f11115-1111-4111-8111-111111111111',
   'c0f11116-1111-4111-8111-111111111111');

-- ---------------------------------------------------------------------------
-- The catalogue
-- ---------------------------------------------------------------------------

select set_eq(
  $$select key from public.staff_roles
     where organization_id is null and 'finance.close_folio' = any (permissions)$$,
  array['owner', 'manager', 'finance'],
  'finance.close_folio belongs to the owner, the manager and finance; the shipped front desk does not hold it');

select ok(
  exists (select 1 from public.staff_roles
           where organization_id is null and key = 'front_desk'
             and 'finance.manage_folio' = any (permissions)),
  'and the shipped front desk still holds finance.manage_folio, which is what lets a balance through on Departures');

set local role ranza_app;

-- ---------------------------------------------------------------------------
-- The shipped front desk
-- ---------------------------------------------------------------------------

select app.set_request_context('c1111111-1111-4111-8111-111111111111');

select throws_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22221-2222-4222-8222-222222222222'$$,
  '55000', null,
  'the shipped front desk cannot close the Folio of a departed Guest who still owes');

select throws_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22223-2222-4222-8222-222222222222'$$,
  '55000', null,
  'nor the Folio of a Guest still in house');

select lives_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22222-2222-4222-8222-222222222222'$$,
  'but closes the settled Folio of a Stay that ended');

select throws_ok(
  $$update public.folios set status = 'open', closed_at = null, updated_at = now()
     where id = 'c0f22222-2222-4222-8222-222222222222'$$,
  '42501', null,
  'and cannot open it again: reopening is finance''s');

-- ---------------------------------------------------------------------------
-- A desk the Organization composed, holding finance.manage_folio
-- ---------------------------------------------------------------------------

select app.set_request_context('c4444444-4444-4444-8444-444444444444');

select throws_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22224-2222-4222-8222-222222222222'$$,
  '55000', null,
  'a custom role holding finance.manage_folio and check-out is a desk, and is bound the same way');

-- ---------------------------------------------------------------------------
-- Finance, and the manager
-- ---------------------------------------------------------------------------

select app.set_request_context('c2222222-2222-4222-8222-222222222222');

select lives_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22225-2222-4222-8222-222222222222'$$,
  'finance closes a departed Guest''s Folio that still owes: that is what finance.close_folio is for');

select throws_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22223-2222-4222-8222-222222222222'$$,
  '55000', null,
  'finance too is refused a Guest still in house (ADR 0038)');

select lives_ok(
  $$update public.folios set status = 'open', closed_at = null, updated_at = now()
     where id = 'c0f22225-2222-4222-8222-222222222222'$$,
  'and finance opens a closed Folio again');

select app.set_request_context('c3333333-3333-4333-8333-333333333333');

select lives_ok(
  $$update public.folios set status = 'closed', closed_at = now(), updated_at = now()
     where id = 'c0f22221-2222-4222-8222-222222222222'$$,
  'the manager closes an owing Folio');

-- ---------------------------------------------------------------------------
-- Read back as the owner
-- ---------------------------------------------------------------------------

set local role none;

select is(
  (select status from public.folios where id = 'c0f22221-2222-4222-8222-222222222222'),
  'closed', 'the manager''s closure stands');
select is(
  (select status from public.folios where id = 'c0f22222-2222-4222-8222-222222222222'),
  'closed', 'the desk''s settled closure stands, and its attempt to reopen changed nothing');
select is(
  (select status from public.folios where id = 'c0f22223-2222-4222-8222-222222222222'),
  'open', 'the Folio of the Guest in house was never closed, by anybody');
select is(
  (select status from public.folios where id = 'c0f22224-2222-4222-8222-222222222222'),
  'open', 'the custom desk''s refused closure left the Folio open');
select is(
  (select status from public.folios where id = 'c0f22225-2222-4222-8222-222222222222'),
  'open', 'finance''s reopening stands');

select * from finish();
rollback;

-- Guest 360, manual merge, KVKK, quotes and group bookings
-- (20260916017500 to 20260916017700; ADR 0071).
--
-- Proves:
--   - the shipped roles hold the new permissions as the design says: guests.edit
--     for owner, manager and front desk; merge, privacy and management notes
--     for owner and manager only
--   - a profile is changed by a command and never by a statement: the column
--     grants are unchanged (gender and updated_at only), the hold's reason is
--     not readable, and an edit records which fields changed and never what
--     they changed to
--   - a note is read only by the people its visibility names, appended only by
--     them as themselves, and cannot be rewritten or deleted
--   - a legal hold is set and released by privacy managers, and anonymization
--     refuses a hold, a booking to come, a stay in house and an open Folio,
--     and otherwise erases what identifies a person while the Guest row, the
--     bookings, the stays and the audit log stay
--   - a merge is suggested, previewed and done only by a person with
--     guests.merge, within one Organization, refuses each conflict with its
--     own code, moves everything it says it moves, and is atomic
--   - a quote does not hold its Unit, cannot be checked in, is confirmed only
--     while it is live and its Unit is free, and lapsed quotes are released
--   - a booking group needs all the gates and a reservation can name only a
--     group of its own Property
--
-- Fixtures are relative to the Property's own today.
begin;
select plan(113);

insert into public.users (id, email) values
  ('d7111111-1111-4111-8111-111111111111', 'g360-owner@example.test'),
  ('d7222222-2222-4222-8222-222222222222', 'g360-desk@example.test'),
  ('d7333333-3333-4333-8333-333333333333', 'g360-housekeeping@example.test'),
  ('d7444444-4444-4444-8444-444444444444', 'g360-outsider@example.test'),
  ('d7555555-5555-4555-8555-555555555555', 'g360-manager@example.test'),
  ('d7666666-6666-4666-8666-666666666666', 'g360-finance@example.test');

insert into public.organizations (id, name, status) values
  ('d7a11111-1111-4111-8111-111111111111', 'Guest 360 Organization', 'active'),
  ('d7a22222-2222-4222-8222-222222222222', 'Elsewhere Organization', 'active');
insert into public.properties (id, organization_id, name, currency) values
  ('d7b11111-1111-4111-8111-111111111111',
   'd7a11111-1111-4111-8111-111111111111', 'Guest 360 Property', 'TRY'),
  ('d7b22222-2222-4222-8222-222222222222',
   'd7a22222-2222-4222-8222-222222222222', 'Elsewhere Property', 'TRY');
insert into public.subscriptions (organization_id, status) values
  ('d7a11111-1111-4111-8111-111111111111', 'active'),
  ('d7a22222-2222-4222-8222-222222222222', 'active');
insert into public.entitlements (organization_id, module_key) values
  ('d7a11111-1111-4111-8111-111111111111', 'front_office'),
  ('d7a11111-1111-4111-8111-111111111111', 'billing_folios'),
  ('d7a22222-2222-4222-8222-222222222222', 'front_office');
insert into public.property_capabilities
  (property_id, organization_id, capability_key, enabled) values
  ('d7b11111-1111-4111-8111-111111111111',
   'd7a11111-1111-4111-8111-111111111111', 'front_desk', true),
  ('d7b11111-1111-4111-8111-111111111111',
   'd7a11111-1111-4111-8111-111111111111', 'finance', true),
  ('d7b22222-2222-4222-8222-222222222222',
   'd7a22222-2222-4222-8222-222222222222', 'front_desk', true);

-- The SHIPPED roles, so the suite fails for what Ranza ships.
insert into public.organization_memberships
  (organization_id, user_id, role, role_scope_id, access_scope) values
  ('d7a11111-1111-4111-8111-111111111111', 'd7111111-1111-4111-8111-111111111111',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d7a11111-1111-4111-8111-111111111111', 'd7222222-2222-4222-8222-222222222222',
   'front_desk', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d7a11111-1111-4111-8111-111111111111', 'd7333333-3333-4333-8333-333333333333',
   'housekeeping', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d7a22222-2222-4222-8222-222222222222', 'd7444444-4444-4444-8444-444444444444',
   'owner', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d7a11111-1111-4111-8111-111111111111', 'd7555555-5555-4555-8555-555555555555',
   'manager', '00000000-0000-0000-0000-000000000000', 'organization_wide'),
  ('d7a11111-1111-4111-8111-111111111111', 'd7666666-6666-4666-8666-666666666666',
   'finance', '00000000-0000-0000-0000-000000000000', 'organization_wide');

insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity)
select ('d7c1111' || n || '-1111-4111-8111-111111111111')::uuid,
       'd7b11111-1111-4111-8111-111111111111',
       'd7a11111-1111-4111-8111-111111111111', 'G3-' || n, 'room', 2
from generate_series(1, 9) as n;
insert into public.accommodation_units
  (id, property_id, organization_id, name, unit_type, capacity) values
  ('d7c22221-2222-4222-8222-222222222222',
   'd7b22222-2222-4222-8222-222222222222',
   'd7a22222-2222-4222-8222-222222222222', 'EL-1', 'room', 2);
-- Unit 9 is a men's room, for the merge that cannot finish.
update public.accommodation_units set admits = 'male'
 where id = 'd7c11119-1111-4111-8111-111111111111';
update public.accommodation_units
   set status = 'blocked', status_reason = 'Plumbing fault'
 where id = 'd7c11118-1111-4111-8111-111111111111';

-- Guests. survivor and duplicate are the merge; edit and holder are the edit's
-- and its address collision; anon is clean; busy, stay, folio and hold are
-- each the reason anonymization refuses; phone a and b are a suggestion;
-- atom s and d are the merge that cannot finish.
insert into public.guests (id, organization_id, full_name, email, phone, gender,
                           accessibility_notes, preferences_json) values
  ('d7d11111-1111-4111-8111-111111111111',
   'd7a11111-1111-4111-8111-111111111111', 'Merge Survivor',
   'survivor@example.test', null, null, null, '{"pillow":"firm"}'),
  ('d7d22222-2222-4222-8222-222222222222',
   'd7a11111-1111-4111-8111-111111111111', 'Merge Duplicate',
   'dup@example.test', '+90 555 000 1111', 'female', 'needs a ramp',
   '{"floor":"high","pillow":"soft"}'),
  ('d7d33333-3333-4333-8333-333333333333',
   'd7a11111-1111-4111-8111-111111111111', 'Edit Guest',
   'edit@example.test', '+90 555 222 3333', null, null, null),
  ('d7d44444-4444-4444-8444-444444444444',
   'd7a11111-1111-4111-8111-111111111111', 'Taken Email Holder',
   'taken@example.test', null, 'male', null, null),
  ('d7d55555-5555-4555-8555-555555555555',
   'd7a11111-1111-4111-8111-111111111111', 'Erase Me',
   'erase@example.test', '+90 555 444 5555', 'male', 'allergic to feathers',
   '{"diet":"vegan"}'),
  ('d7d66666-6666-4666-8666-666666666666',
   'd7a11111-1111-4111-8111-111111111111', 'Booked Guest',
   'booked@example.test', null, null, null, null),
  ('d7d77777-7777-4777-8777-777777777777',
   'd7a11111-1111-4111-8111-111111111111', 'In House Guest',
   'inhouse@example.test', null, null, null, null),
  ('d7d88888-8888-4888-8888-888888888888',
   'd7a11111-1111-4111-8111-111111111111', 'Owes Guest',
   'owes@example.test', null, null, null, null),
  ('d7d99999-9999-4999-8999-999999999999',
   'd7a11111-1111-4111-8111-111111111111', 'Held Guest',
   'held@example.test', null, null, null, null),
  ('d7da1111-1111-4111-8111-111111111111',
   'd7a11111-1111-4111-8111-111111111111', 'Phone One',
   null, '+90 555 777 8899', null, null, null),
  ('d7da2222-2222-4222-8222-222222222222',
   'd7a11111-1111-4111-8111-111111111111', 'Somebody Else',
   null, '90 555 777 88 99', null, null, null),
  ('d7db1111-1111-4111-8111-111111111111',
   'd7a11111-1111-4111-8111-111111111111', 'Atom Survivor',
   'atom-s@example.test', null, null, null, null),
  ('d7db2222-2222-4222-8222-222222222222',
   'd7a11111-1111-4111-8111-111111111111', 'Atom Duplicate',
   'atom-d@example.test', null, 'female', null, null),
  ('d7e11111-1111-4111-8111-111111111111',
   'd7a22222-2222-4222-8222-222222222222', 'Elsewhere Guest',
   'elsewhere@example.test', null, null, null, null);

insert into public.guest_particulars
  (guest_id, organization_id, date_of_birth, institution, guardian_name,
   nationality, document_type, document_number) values
  ('d7d22222-2222-4222-8222-222222222222',
   'd7a11111-1111-4111-8111-111111111111', date '2001-05-06',
   'Merge University', 'Duplicate Guardian', 'TR', 'passport', 'U1234567'),
  ('d7d55555-5555-4555-8555-555555555555',
   'd7a11111-1111-4111-8111-111111111111', date '2000-01-02',
   'Erase University', 'Erase Guardian', 'TR', 'passport', 'E7654321');

-- Bookings. Fixtures skip the triggers that price and admit a booking: they
-- are the statements being tested elsewhere.
set local session_replication_role = replica;
insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on, notes, reference) values
  -- the duplicate's two, one of them past
  ('d7e1111a-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11111-1111-4111-8111-111111111111',
   'd7d22222-2222-4222-8222-222222222222', 'guest', 'confirmed',
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 10,
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 12, null, 'RG36001'),
  ('d7e1111b-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11112-1111-4111-8111-111111111111',
   'd7d22222-2222-4222-8222-222222222222', 'guest', 'checked_out',
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 6,
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 4, null, 'RG36002'),
  -- the guest to erase: finished, with a note on it
  ('d7e1111c-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11112-1111-4111-8111-111111111111',
   'd7d55555-5555-4555-8555-555555555555', 'guest', 'checked_out',
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 20,
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 18,
   'phone number of her sister is 555 000', 'RG36003'),
  -- a booking still to come, a stay in house, a folio still open
  ('d7e1111d-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11113-1111-4111-8111-111111111111',
   'd7d66666-6666-4666-8666-666666666666', 'guest', 'confirmed',
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 20,
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 22, null, 'RG36004'),
  ('d7e1111e-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11114-1111-4111-8111-111111111111',
   'd7d77777-7777-4777-8777-777777777777', 'guest', 'checked_in',
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 1,
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 2, null, 'RG36005'),
  ('d7e1111f-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11115-1111-4111-8111-111111111111',
   'd7d88888-8888-4888-8888-888888888888', 'guest', 'checked_out',
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 9,
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 7, null, 'RG36006'),
  -- the merge that cannot finish: a booking in a men's room for a Guest with
  -- no gender recorded
  ('d7e11120-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11119-1111-4111-8111-111111111111',
   'd7db1111-1111-4111-8111-111111111111', 'guest', 'confirmed',
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 30,
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 32, null, 'RG36007');

insert into public.stays
  (id, organization_id, property_id, accommodation_unit_id, reservation_id,
   stay_type, status, starts_on, ends_on, departed_at) values
  ('d7f1111e-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11114-1111-4111-8111-111111111111',
   'd7e1111e-1111-4111-8111-111111111111', 'guest', 'in_house',
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 1,
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 2, null),
  ('d7f1111f-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11115-1111-4111-8111-111111111111',
   'd7e1111f-1111-4111-8111-111111111111', 'guest', 'departed',
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 9,
   app.property_today('d7b11111-1111-4111-8111-111111111111') - 7, now());
insert into public.folios
  (id, organization_id, property_id, stay_id, currency, status) values
  ('d7f2111f-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7f1111f-1111-4111-8111-111111111111',
   'TRY', 'open');
set local session_replication_role = origin;

insert into public.service_requests
  (id, organization_id, property_id, number, title, guest_id) values
  ('d7f3111a-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 1, 'Extra towels',
   'd7d22222-2222-4222-8222-222222222222');

insert into public.guest_notes
  (id, organization_id, property_id, guest_id, visibility, body, author_user_id) values
  ('d7f4111a-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7d22222-2222-4222-8222-222222222222',
   'front_desk', 'Duplicate asked for a quiet room',
   'd7222222-2222-4222-8222-222222222222'),
  ('d7f4111b-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7d55555-5555-4555-8555-555555555555',
   'management', 'Erase guest complained to the owner',
   'd7555555-5555-4555-8555-555555555555');

-- ---------------------------------------------------------------------------
-- Who holds what
-- ---------------------------------------------------------------------------

select is(
  (select array_agg(key order by key) from public.staff_roles
    where organization_id is null and 'guests.edit' = any (permissions)),
  array['front_desk', 'manager', 'owner'],
  'guests.edit is held by the owner, the manager and the front desk');

select is(
  (select array_agg(key order by key) from public.staff_roles
    where organization_id is null
      and 'guests.merge' = any (permissions)
      and 'guests.privacy_manage' = any (permissions)
      and 'guests.read_management_notes' = any (permissions)),
  array['manager', 'owner'],
  'merging, privacy and management notes are the owner''s and the manager''s alone');

-- ---------------------------------------------------------------------------
-- A profile is changed by a command, never by a statement
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');

select throws_ok(
  $$update public.guests set full_name = 'Rewritten'
     where id = 'd7d33333-3333-4333-8333-333333333333'$$,
  '42501', null,
  'a front desk cannot rewrite a name by a statement');

select throws_ok(
  $$update public.guests set marketing_consent = true
     where id = 'd7d33333-3333-4333-8333-333333333333'$$,
  '42501', null,
  'nor give consent on the Guest''s behalf by one');

select throws_ok(
  $$update public.guests set legal_hold = true, legal_hold_reason = 'Pretend'
     where id = 'd7d33333-3333-4333-8333-333333333333'$$,
  '42501', null,
  'nor set a legal hold by one');

select throws_ok(
  $$update public.guests set anonymized_at = now()
     where id = 'd7d33333-3333-4333-8333-333333333333'$$,
  '42501', null,
  'nor mark a Guest anonymized');

select throws_ok(
  $$select legal_hold_reason from public.guests limit 1$$,
  '42501', null,
  'the reason for a hold is not readable by a statement');

select lives_ok(
  $$update public.guests set gender = 'female', updated_at = now()
     where id = 'd7d33333-3333-4333-8333-333333333333'$$,
  'the one column grant there always was is unchanged: gender may still be recorded');

-- ---------------------------------------------------------------------------
-- app.update_guest
-- ---------------------------------------------------------------------------

select app.set_request_context('d7333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select * from app.update_guest('d7d33333-3333-4333-8333-333333333333',
      'Edit Guest', 'edit@example.test', null, null, null, null, false, 'Typo fix')$$,
  '42501', null,
  'housekeeping may not edit a Guest');

select app.set_request_context('d7444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select * from app.update_guest('d7d33333-3333-4333-8333-333333333333',
      'Edit Guest', 'edit@example.test', null, null, null, null, false, 'Typo fix')$$,
  '42501', null,
  'the owner of another Organization may not, and is told no more than for a Guest who does not exist');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.update_guest('d7d33333-3333-4333-8333-333333333333',
      'Edit Guest', 'edit@example.test', null, null, null, null, false, 'ab')$$,
  'RZG01', null,
  'a reason of two characters is refused');

select throws_ok(
  $$select * from app.update_guest('d7d33333-3333-4333-8333-333333333333',
      'Edit Guest', 'taken@example.test', null, null, null, null, false, 'Typo fix')$$,
  'RZG03', null,
  'an address that is another Guest''s is refused with its own code');

select throws_ok(
  $$select * from app.update_guest('d7d33333-3333-4333-8333-333333333333',
      '', 'edit@example.test', null, null, null, null, false, 'Typo fix')$$,
  '23514', null,
  'an empty name is refused by the table');

select is(
  (select out_changed from app.update_guest(
      'd7d33333-3333-4333-8333-333333333333',
      'Edited Guest', 'Edited@Example.test', null, 'female',
      '{"pillow":"firm"}', 'Uses a wheelchair', true, 'Guest rang to correct details')),
  array['full_name', 'email', 'phone', 'preferences', 'accessibility_notes',
        'marketing_consent'],
  'the front desk''s edit says which fields changed');

reset role;
select is(
  (select row(full_name, email, phone, gender, marketing_consent,
              accessibility_notes, consent_recorded_at is not null)::text
     from public.guests where id = 'd7d33333-3333-4333-8333-333333333333'),
  '("Edited Guest",edited@example.test,,female,t,"Uses a wheelchair",t)',
  'the profile holds the new values, the address stored lowercased, consent stamped');

select is(
  (select context::text from audit.records
    where subject_id = 'd7d33333-3333-4333-8333-333333333333'
      and action = 'guest.updated'),
  '{"changed": ["full_name", "email", "phone", "preferences", "accessibility_notes", "marketing_consent"]}',
  'the audit record names fields only');

select ok(
  (select reason = 'Guest rang to correct details'
          and actor_id = 'd7222222-2222-4222-8222-222222222222'
     from audit.records
    where subject_id = 'd7d33333-3333-4333-8333-333333333333'
      and action = 'guest.updated'),
  'with the actor and the reason');

select is(
  (select count(*)::int from audit.records
    where subject_id = 'd7d33333-3333-4333-8333-333333333333'
      and (context::text ~* 'edited|example|wheelchair|firm' or reason ~* 'edited@')),
  0,
  'and never a value: an address in the log could not be erased with its owner');

set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');

select is(
  (select out_changed from app.update_guest(
      'd7d33333-3333-4333-8333-333333333333',
      'Edited Guest', 'edited@example.test', null, 'female',
      '{"pillow":"firm"}', 'Uses a wheelchair', true, 'Nothing new to say')),
  '{}'::text[],
  'saving what is already there changes nothing and records nothing');

reset role;
select is(
  (select count(*)::int from audit.records
    where subject_id = 'd7d33333-3333-4333-8333-333333333333'
      and action = 'guest.updated'),
  1,
  'one record, not two');

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------

set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');

select lives_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'front_desk',
            'Prefers a quiet room', 'd7222222-2222-4222-8222-222222222222')$$,
  'the front desk writes a note for the front desk');

select throws_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'management',
            'Disputed the bill', 'd7222222-2222-4222-8222-222222222222')$$,
  '42501', null,
  'but not one for management, which it could not read back');

select throws_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'finance',
            'Pays by transfer', 'd7222222-2222-4222-8222-222222222222')$$,
  '42501', null,
  'nor one for finance');

select throws_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'front_desk',
            'Written as somebody else', 'd7555555-5555-4555-8555-555555555555')$$,
  '42501', null,
  'a note is written as its writer and nobody else');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select lives_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'management',
            'Disputed the bill', 'd7555555-5555-4555-8555-555555555555')$$,
  'the manager writes one for management');

select app.set_request_context('d7666666-6666-4666-8666-666666666666');
select lives_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'finance',
            'Pays by transfer', 'd7666666-6666-4666-8666-666666666666')$$,
  'finance writes one for finance');

select is(
  (select array_agg(visibility order by visibility) from public.guest_notes
    where guest_id = 'd7d33333-3333-4333-8333-333333333333'),
  array['finance'],
  'and reads only that one: it holds finance.view_ledger and not the front desk''s');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select is(
  (select array_agg(visibility order by visibility) from public.guest_notes
    where guest_id = 'd7d33333-3333-4333-8333-333333333333'),
  array['front_desk'],
  'the front desk reads the front desk''s notes and not management''s or finance''s');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select is(
  (select array_agg(visibility order by visibility) from public.guest_notes
    where guest_id = 'd7d33333-3333-4333-8333-333333333333'),
  array['finance', 'front_desk', 'management'],
  'the manager reads all three');

select app.set_request_context('d7333333-3333-4333-8333-333333333333');
select is(
  (select count(*)::int from public.guest_notes), 0,
  'housekeeping reads none');

select app.set_request_context('d7444444-4444-4444-8444-444444444444');
select is(
  (select count(*)::int from public.guest_notes), 0,
  'and another Organization''s owner none');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select throws_ok(
  $$update public.guest_notes set body = 'rewritten'$$,
  '42501', null,
  'a note is not rewritten, even by the manager');
select throws_ok(
  $$delete from public.guest_notes$$,
  '42501', null,
  'nor deleted');

-- ---------------------------------------------------------------------------
-- Legal hold
-- ---------------------------------------------------------------------------

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select app.set_guest_legal_hold('d7d99999-9999-4999-8999-999999999999', true, 'Court order 2026/1')$$,
  '42501', null,
  'the front desk may not set a legal hold');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select throws_ok(
  $$select app.set_guest_legal_hold('d7d99999-9999-4999-8999-999999999999', true, 'x')$$,
  'RZG01', null,
  'a hold with no reason is refused');
select lives_ok(
  $$select app.set_guest_legal_hold('d7d99999-9999-4999-8999-999999999999', true, 'Court order 2026/1')$$,
  'the manager sets one');
select is(
  (select out_legal_hold_reason from app.guest_privacy_status('d7d99999-9999-4999-8999-999999999999')),
  'Court order 2026/1',
  'and reads why through the one function that says');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select is(
  (select count(*)::int from app.guest_privacy_status('d7d99999-9999-4999-8999-999999999999')),
  0,
  'the front desk is told nothing of the reason');
select is(
  (select legal_hold from public.guests where id = 'd7d99999-9999-4999-8999-999999999999'),
  true,
  'though it can see that a hold exists, which a booking needs to say');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select throws_ok(
  $$select * from app.anonymize_guest('d7d99999-9999-4999-8999-999999999999', 'Guest asked to be forgotten')$$,
  'RZG04', null,
  'a Guest under a legal hold is not anonymized');
select throws_ok(
  $$select * from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
      'd7d99999-9999-4999-8999-999999999999', 'Same person')$$,
  'RZG07', null,
  'nor merged away');
select lives_ok(
  $$select app.set_guest_legal_hold('d7d99999-9999-4999-8999-999999999999', false, 'Order lifted')$$,
  'the hold is released with a reason');
select is(
  (select out_legal_hold_reason is null from app.guest_privacy_status('d7d99999-9999-4999-8999-999999999999')),
  true,
  'and its reason goes with it');

-- ---------------------------------------------------------------------------
-- Anonymization
-- ---------------------------------------------------------------------------

select throws_ok(
  $$select * from app.anonymize_guest('d7d66666-6666-4666-8666-666666666666', 'Guest asked to be forgotten')$$,
  'RZG05', null,
  'a Guest with a booking to come is not anonymized');
select throws_ok(
  $$select * from app.anonymize_guest('d7d77777-7777-4777-8777-777777777777', 'Guest asked to be forgotten')$$,
  'RZG05', null,
  'nor one in house');
select throws_ok(
  $$select * from app.anonymize_guest('d7d88888-8888-4888-8888-888888888888', 'Guest asked to be forgotten')$$,
  'RZG05', null,
  'nor one whose Folio is still open, though they have left');
select throws_ok(
  $$select * from app.anonymize_guest('d7d55555-5555-4555-8555-555555555555', 'no')$$,
  'RZG01', null,
  'a reason is required');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.anonymize_guest('d7d55555-5555-4555-8555-555555555555', 'Guest asked to be forgotten')$$,
  '42501', null,
  'the front desk may not anonymize');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select is(
  (select out_notes_erased from app.anonymize_guest(
     'd7d55555-5555-4555-8555-555555555555', 'Guest asked to be forgotten')),
  1,
  'the manager anonymizes a Guest with nothing outstanding, and is told what was erased');

reset role;
select is(
  (select row(full_name, email, phone, gender, accessibility_notes,
              preferences_json is null, marketing_consent,
              anonymized_at is not null)::text
     from public.guests where id = 'd7d55555-5555-4555-8555-555555555555'),
  '("Anonymized Guest #d7d55555",,,,,t,f,t)',
  'nothing that identifies the person is left on the profile');
select is(
  (select count(*)::int from public.guest_particulars
    where guest_id = 'd7d55555-5555-4555-8555-555555555555'),
  0,
  'nor their particulars or identity document');
select is(
  (select body from public.guest_notes where id = 'd7f4111b-1111-4111-8111-111111111111'),
  '[removed under KVKK]',
  'nor what staff wrote about them');
select is(
  (select notes from public.reservations where id = 'd7e1111c-1111-4111-8111-111111111111'),
  null,
  'nor what was written on their booking');
select is(
  (select count(*)::int from public.reservations
    where guest_id = 'd7d55555-5555-4555-8555-555555555555'),
  1,
  'while the booking itself stays, joined to the same Guest row');
select is(
  (select count(*)::int from audit.records
    where subject_id = 'd7d55555-5555-4555-8555-555555555555'
      and action = 'guest.anonymized' and reason = 'Guest asked to be forgotten'
      and context::text !~* 'example|feather|vegan|erase me'),
  1,
  'and an audit record says who did it and why, carrying counts and no values');

set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.update_guest('d7d55555-5555-4555-8555-555555555555',
      'Back Again', null, null, null, null, null, false, 'Typo fix')$$,
  'RZG02', null,
  'an anonymized Guest is not edited back to life');
select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11116-1111-4111-8111-111111111111',
            'd7d55555-5555-4555-8555-555555555555', 'guest', 'confirmed',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 5,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 7)$$,
  'RZG02', null,
  'nor booked again');
select throws_ok(
  $$insert into public.guest_notes
      (organization_id, property_id, guest_id, visibility, body, author_user_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7d55555-5555-4555-8555-555555555555', 'front_desk',
            'Late note', 'd7222222-2222-4222-8222-222222222222')$$,
  'RZG02', null,
  'nor written about');
select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select throws_ok(
  $$select app.set_guest_legal_hold('d7d55555-5555-4555-8555-555555555555', true, 'Too late')$$,
  'RZG02', null,
  'nor placed under a hold after the fact');

-- ---------------------------------------------------------------------------
-- Duplicates: suggested, previewed, merged
-- ---------------------------------------------------------------------------

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.find_guest_duplicate_candidates('d7a11111-1111-4111-8111-111111111111')$$,
  '42501', null,
  'the front desk is not shown suggestions: merging is the manager''s');

select app.set_request_context('d7444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select * from app.find_guest_duplicate_candidates('d7a11111-1111-4111-8111-111111111111')$$,
  '42501', null,
  'nor is another Organization''s owner');

select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select is(
  (select out_reasons from app.find_guest_duplicate_candidates('d7a11111-1111-4111-8111-111111111111')
    where least(out_guest_id, out_other_guest_id) = 'd7da1111-1111-4111-8111-111111111111'
      and greatest(out_guest_id, out_other_guest_id) = 'd7da2222-2222-4222-8222-222222222222'),
  array['same_phone'],
  'the manager is shown two Guests sharing a telephone number written two ways');
select is(
  (select count(*)::int from app.find_guest_duplicate_candidates('d7a11111-1111-4111-8111-111111111111')
    where out_guest_id = 'd7d55555-5555-4555-8555-555555555555'
       or out_other_guest_id = 'd7d55555-5555-4555-8555-555555555555'),
  0,
  'and never a Guest already anonymized');

select throws_ok(
  $$select * from app.preview_guest_merge('d7d11111-1111-4111-8111-111111111111',
      'd7e11111-1111-4111-8111-111111111111')$$,
  '42501', null,
  'a Guest of another Organization is not previewable');
select throws_ok(
  $$select * from app.preview_guest_merge('d7d11111-1111-4111-8111-111111111111',
      'd7d11111-1111-4111-8111-111111111111')$$,
  'RZG06', null,
  'nor a Guest with themselves');

select is(
  (select row(out_reservations, out_stays, out_folios, out_service_requests,
              out_notes, out_portal_invitations, out_has_particulars,
              out_conflicts)::text
     from app.preview_guest_merge('d7d11111-1111-4111-8111-111111111111',
                                  'd7d22222-2222-4222-8222-222222222222')),
  '(2,0,0,1,1,0,t,{})',
  'the preview counts what would move');

select is(
  (select out_conflicts from app.preview_guest_merge(
     'd7d11111-1111-4111-8111-111111111111', 'd7d22222-2222-4222-8222-222222222222')
   ),
  '{}'::text[],
  'and finds no conflict between a Guest with no gender and one with');

select is(
  (select out_conflicts from app.preview_guest_merge(
     'd7d33333-3333-4333-8333-333333333333', 'd7d22222-2222-4222-8222-222222222222')),
  '{}'::text[],
  'two Guests of the same gender do not conflict');

select throws_ok(
  $$select * from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
      'd7d22222-2222-4222-8222-222222222222', 'no')$$,
  'RZG01', null,
  'a merge needs a reason');
select throws_ok(
  $$select * from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
      'd7e11111-1111-4111-8111-111111111111', 'Same person')$$,
  'RZG06', null,
  'a merge across Organizations is refused');
select throws_ok(
  $$select * from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
      'd7d55555-5555-4555-8555-555555555555', 'Same person')$$,
  'RZG02', null,
  'and so is one with an anonymized Guest');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
      'd7d22222-2222-4222-8222-222222222222', 'Same person')$$,
  '42501', null,
  'the front desk may not merge');
select app.set_request_context('d7444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select * from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
      'd7d22222-2222-4222-8222-222222222222', 'Same person')$$,
  '42501', null,
  'nor another Organization''s owner');

-- Two different genders: a person decides which is wrong.
select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select throws_ok(
  $$select * from app.merge_guests('d7d33333-3333-4333-8333-333333333333',
      'd7d44444-4444-4444-8444-444444444444', 'Same person')$$,
  'RZG07', null,
  'two Guests recorded as different genders are not merged until somebody says which is right');

-- A portal login on the duplicate.
reset role;
insert into public.guest_portal_invitations
  (organization_id, guest_id, token_hash, status, expires_at, invited_by,
   accepted_by, accepted_at)
values ('d7a11111-1111-4111-8111-111111111111',
        'd7da2222-2222-4222-8222-222222222222', repeat('a', 64), 'accepted',
        now() + interval '1 day', 'd7555555-5555-4555-8555-555555555555',
        'd7666666-6666-4666-8666-666666666666', now());
set local role ranza_app;
select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select is(
  (select out_conflicts from app.preview_guest_merge(
     'd7da1111-1111-4111-8111-111111111111', 'd7da2222-2222-4222-8222-222222222222')),
  array['duplicate_has_portal_login'],
  'the preview names a portal login on the duplicate');
select throws_ok(
  $$select * from app.merge_guests('d7da1111-1111-4111-8111-111111111111',
      'd7da2222-2222-4222-8222-222222222222', 'Same person')$$,
  'RZG07', null,
  'and the merge refuses it: the Guest with the login is the survivor');

-- A merge that fails halfway leaves nothing done.
select throws_ok(
  $$select * from app.merge_guests('d7db1111-1111-4111-8111-111111111111',
      'd7db2222-2222-4222-8222-222222222222', 'Same person')$$,
  'RZ006', null,
  'a merge that would strand a booking in a men''s room is refused by the room');
reset role;
select is(
  (select row(email, merged_into_guest_id is null)::text from public.guests
    where id = 'd7db2222-2222-4222-8222-222222222222'),
  '(atom-d@example.test,t)',
  'and the duplicate still has its address and is not merged: the whole command rolled back');

-- The merge.
set local role ranza_app;
select app.set_request_context('d7555555-5555-4555-8555-555555555555');
select is(
  (select row(out_reservations, out_service_requests, out_notes)::text
     from app.merge_guests('d7d11111-1111-4111-8111-111111111111',
                           'd7d22222-2222-4222-8222-222222222222', 'Same person, rang twice')),
  '(2,1,1)',
  'the manager merges, and is told what moved');

reset role;
select is(
  (select row(count(*) filter (where guest_id = 'd7d11111-1111-4111-8111-111111111111'),
              count(*) filter (where guest_id = 'd7d22222-2222-4222-8222-222222222222'))::text
     from public.reservations
    where id in ('d7e1111a-1111-4111-8111-111111111111',
                 'd7e1111b-1111-4111-8111-111111111111')),
  '(2,0)',
  'both bookings now name the survivor');
select is(
  (select guest_id from public.service_requests where id = 'd7f3111a-1111-4111-8111-111111111111'),
  'd7d11111-1111-4111-8111-111111111111'::uuid,
  'and the service request');
select is(
  (select guest_id from public.guest_notes where id = 'd7f4111a-1111-4111-8111-111111111111'),
  'd7d11111-1111-4111-8111-111111111111'::uuid,
  'and the note');
select is(
  (select row(email, phone, gender, accessibility_notes, preferences_json::text)::text
     from public.guests where id = 'd7d11111-1111-4111-8111-111111111111'),
  '(survivor@example.test,"+90 555 000 1111",female,"needs a ramp","{""floor"": ""high"", ""pillow"": ""firm""}")',
  'the survivor keeps its own address and preferences and takes what it lacked');
select is(
  (select row(email, merged_into_guest_id)::text from public.guests
    where id = 'd7d22222-2222-4222-8222-222222222222'),
  '(,d7d11111-1111-4111-8111-111111111111)',
  'the duplicate stays, marked, with no address');
select is(
  (select row(count(*), min(document_last_four))::text from public.guest_particulars
    where guest_id = 'd7d11111-1111-4111-8111-111111111111'),
  '(1,4567)',
  'its particulars went to the survivor, who had none');
select is(
  (select count(*)::int from audit.records
    where subject_id = 'd7d11111-1111-4111-8111-111111111111'
      and action = 'guest.merged' and reason = 'Same person, rang twice'
      and context ->> 'duplicateGuestId' = 'd7d22222-2222-4222-8222-222222222222'),
  1,
  'and the audit record says who merged what into what, and why');

set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.update_guest('d7d22222-2222-4222-8222-222222222222',
      'Merged Guest', null, null, null, null, null, false, 'Typo fix')$$,
  'RZG02', null,
  'a merged Guest is not edited');
select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11116-1111-4111-8111-111111111111',
            'd7d22222-2222-4222-8222-222222222222', 'guest', 'confirmed',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 5,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 7)$$,
  'RZG02', null,
  'nor booked');

-- ---------------------------------------------------------------------------
-- Quotes
-- ---------------------------------------------------------------------------

select app.set_request_context('d7222222-2222-4222-8222-222222222222');

select lives_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, hold_expires_at, adults, children,
       booking_source, notes)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11116-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'guest', 'requested',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 40,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 42,
            now() + interval '2 days', 2, 1, 'phone', 'Cot for the child')$$,
  'the front desk takes a quote with its party, source and note');

select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, adults)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11117-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'guest', 'confirmed',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 50,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 52, 0)$$,
  '23514', null,
  'a party needs an adult');
select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, booking_source)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11117-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'guest', 'confirmed',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 50,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 52, 'carrier pigeon')$$,
  '23514', null,
  'and a source is one of the six');

select throws_ok(
  $$update public.reservations set status = 'checked_in'
     where id = (select id from public.reservations where notes = 'Cot for the child')$$,
  '23514', null,
  'a quote cannot be checked in before it is confirmed');

select lives_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id,
       stay_type, status, starts_on, ends_on, hold_expires_at, notes)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11116-1111-4111-8111-111111111111',
            'd7d44444-4444-4444-8444-444444444444', 'guest', 'requested',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 40,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 42,
            now() + interval '2 days', 'Second quote')$$,
  'a second quote over the same nights is allowed: a quote does not hold the room');

select app.set_request_context('d7333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select * from app.confirm_tentative_reservation((select id from public.reservations where notes = 'Cot for the child'))$$,
  '42501', null,
  'housekeeping may not confirm a quote');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select lives_ok(
  $$select * from app.confirm_tentative_reservation((select id from public.reservations where notes = 'Cot for the child'))$$,
  'the front desk confirms the first');
select throws_ok(
  $$select * from app.confirm_tentative_reservation((select id from public.reservations where notes = 'Second quote'))$$,
  'RZB03', null,
  'and the second is then refused: its room has been taken since the quote');
select throws_ok(
  $$select * from app.confirm_tentative_reservation((select id from public.reservations where notes = 'Cot for the child'))$$,
  'RZB01', null,
  'a confirmed booking is not a quote');

reset role;
select is(
  (select row(status, hold_expires_at is null)::text from public.reservations
    where id = (select id from public.reservations where notes = 'Cot for the child')),
  '(confirmed,t)',
  'the confirmed quote is a firm booking with no lapse');

insert into public.reservations
  (id, organization_id, property_id, accommodation_unit_id, guest_id,
   stay_type, status, starts_on, ends_on, hold_expires_at) values
  ('d7e22223-1111-4111-8111-111111111111', 'd7a11111-1111-4111-8111-111111111111',
   'd7b11111-1111-4111-8111-111111111111', 'd7c11117-1111-4111-8111-111111111111',
   'd7d33333-3333-4333-8333-333333333333', 'guest', 'requested',
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 60,
   app.property_today('d7b11111-1111-4111-8111-111111111111') + 62,
   now() + interval '2 days');
update public.reservations set hold_expires_at = now() - interval '1 hour'
 where id = 'd7e22223-1111-4111-8111-111111111111';

set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$select * from app.confirm_tentative_reservation('d7e22223-1111-4111-8111-111111111111')$$,
  'RZB02', null,
  'a lapsed quote is not confirmed');
select app.set_request_context('d7333333-3333-4333-8333-333333333333');
select throws_ok(
  $$select app.release_expired_holds('d7b11111-1111-4111-8111-111111111111')$$,
  '42501', null,
  'housekeeping may not release lapsed quotes: it takes front_desk.cancel');

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select is(
  (select app.release_expired_holds('d7b11111-1111-4111-8111-111111111111')),
  1,
  'so it releases the one lapsed quote and no live one');

select app.set_request_context('d7444444-4444-4444-8444-444444444444');
select throws_ok(
  $$select app.release_expired_holds('d7b11111-1111-4111-8111-111111111111')$$,
  '42501', null,
  'another Organization''s owner cannot release this Property''s quotes');

-- ---------------------------------------------------------------------------
-- Groups
-- ---------------------------------------------------------------------------

select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select lives_ok(
  $$insert into public.booking_groups
      (organization_id, property_id, group_name, contact_guest_id, created_by)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111', 'Yilmaz wedding',
            'd7d33333-3333-4333-8333-333333333333',
            'd7222222-2222-4222-8222-222222222222')$$,
  'the front desk opens a group');
select is(
  (select group_code ~ '^G[0-9A-F]{6}$' from public.booking_groups
    where id = (select id from public.booking_groups where group_name = 'Yilmaz wedding')),
  true,
  'and the database gives it a code to read out');

select throws_ok(
  $$insert into public.booking_groups
      (organization_id, property_id, group_name, created_by)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111', 'Pretend',
            'd7555555-5555-4555-8555-555555555555')$$,
  '42501', null,
  'a group is opened as its opener and nobody else');

select app.set_request_context('d7333333-3333-4333-8333-333333333333');
select throws_ok(
  $$insert into public.booking_groups
      (organization_id, property_id, group_name, created_by)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111', 'Housekeeping group',
            'd7333333-3333-4333-8333-333333333333')$$,
  '42501', null,
  'housekeeping may not (the permission)');

select app.set_request_context('d7444444-4444-4444-8444-444444444444');
select throws_ok(
  $$insert into public.booking_groups
      (organization_id, property_id, group_name, created_by)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111', 'Intruder group',
            'd7444444-4444-4444-8444-444444444444')$$,
  '42501', null,
  'nor another Organization''s owner (reach)');
select is(
  (select count(*)::int from public.booking_groups), 0,
  'who also cannot read this Organization''s groups');

reset role;
update public.property_capabilities set enabled = false
 where property_id = 'd7b11111-1111-4111-8111-111111111111'
   and capability_key = 'front_desk';
set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.booking_groups
      (organization_id, property_id, group_name, created_by)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111', 'Switched off',
            'd7222222-2222-4222-8222-222222222222')$$,
  '42501', null,
  'nor a front desk whose capability is switched off at the Property (the capability)');
reset role;
update public.property_capabilities set enabled = true
 where property_id = 'd7b11111-1111-4111-8111-111111111111'
   and capability_key = 'front_desk';
update public.organizations set status = 'suspended'
 where id = 'd7a11111-1111-4111-8111-111111111111';
set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.booking_groups
      (organization_id, property_id, group_name, created_by)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111', 'Suspended',
            'd7222222-2222-4222-8222-222222222222')$$,
  '42501', null,
  'nor one whose Organization is suspended (the Organization)');
reset role;
update public.organizations set status = 'active'
 where id = 'd7a11111-1111-4111-8111-111111111111';

-- A reservation names only a group of its own Property.
insert into public.booking_groups
  (id, organization_id, property_id, group_name, created_by) values
  ('d7a32222-2222-4222-8222-222222222222', 'd7a22222-2222-4222-8222-222222222222',
   'd7b22222-2222-4222-8222-222222222222', 'Elsewhere group',
   'd7444444-4444-4444-8444-444444444444');
set local role ranza_app;
select app.set_request_context('d7222222-2222-4222-8222-222222222222');
select throws_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on, booking_group_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11117-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'guest', 'confirmed',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 70,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 72,
            'd7a32222-2222-4222-8222-222222222222')$$,
  '23503', null,
  'a booking cannot name another Organization''s group');
select lives_ok(
  $$insert into public.reservations
      (organization_id, property_id, accommodation_unit_id, guest_id, stay_type,
       status, starts_on, ends_on, booking_group_id)
    values ('d7a11111-1111-4111-8111-111111111111',
            'd7b11111-1111-4111-8111-111111111111',
            'd7c11117-1111-4111-8111-111111111111',
            'd7d33333-3333-4333-8333-333333333333', 'guest', 'confirmed',
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 70,
            app.property_today('d7b11111-1111-4111-8111-111111111111') + 72,
            (select id from public.booking_groups where group_name = 'Yilmaz wedding'))$$,
  'but names its own');
select is(
  (select count(*)::int from public.reservations
    where booking_group_id = (select id from public.booking_groups where group_name = 'Yilmaz wedding')),
  1,
  'and the group lists it');

select * from finish();
rollback;

-- Guest 360: a profile that can be edited, noted, held and erased (ADR 0071).
--
-- Until now a Guest was written once, by a booking, and read forever: the only
-- column anybody could change was `gender`, because the column grant said so,
-- and a typo in a telephone number outlived the stay. This gives the profile
-- an editor, notes, preferences, and the two things KVKK asks a controller to
-- be able to do: keep a record under a legal hold, and erase a person who has
-- the right to ask.
--
-- The boundary is the same one `guests` already has. The runtime role is
-- granted columns, never the table: `gender` and `updated_at` stay the only
-- columns it may update directly, and every other change is made by a command
-- that asks the five gates itself and writes its audit record in the same
-- transaction (ADR 0012). A record the command could not write is a change
-- that did not happen.
--
-- What the audit record carries, and what it never does. It names the fields
-- that changed and the reason; it never carries a name, an email, a telephone
-- number, a document or a note. The audit table is append-only, so a value
-- written there could never be erased, and a Guest who was anonymized would
-- still be readable in the log of their own edits.
--
-- Refusals have codes of their own, as the reinstatement's do:
--   RZG01  the reason is not between its bounds (3 to 500)
--   RZG02  the Guest is anonymized or merged into another, and is not edited
--   RZG03  that email address is another Guest's
--   RZG04  a legal hold keeps the record
--   RZG05  the Guest still has a booking, a stay or an open Folio
--   RZG06  not the same Organization, or not two Guests
--   RZG07  the merge has a conflict a person has to resolve first

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key)
values ('guests.edit', 'front_office'),
       ('guests.merge', 'front_office'),
       ('guests.privacy_manage', 'front_office'),
       ('guests.read_management_notes', 'front_office');

update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['guests.edit']) as wanted
                   where not (wanted = any (permissions))),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager', 'front_desk');

update public.staff_roles
   set permissions = permissions
         || array(select wanted
                    from unnest(array['guests.merge', 'guests.privacy_manage',
                                      'guests.read_management_notes']) as wanted
                   where not (wanted = any (permissions))),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager');

-- ---------------------------------------------------------------------------
-- The profile
-- ---------------------------------------------------------------------------

alter table public.guests
  add column preferences_json jsonb,
  add column accessibility_notes text,
  add column marketing_consent boolean not null default false,
  add column consent_recorded_at timestamptz,
  add column legal_hold boolean not null default false,
  add column legal_hold_reason text,
  add column anonymized_at timestamptz,
  add column merged_into_guest_id uuid;

alter table public.guests
  add constraint guests_preferences_are_an_object
    check (preferences_json is null
           or (jsonb_typeof(preferences_json) = 'object'
               and octet_length(preferences_json::text) <= 4000)),
  add constraint guests_accessibility_notes_check
    check (accessibility_notes is null
           or (accessibility_notes = btrim(accessibility_notes)
               and char_length(accessibility_notes) between 1 and 2000)),
  -- A hold is never held without saying why, and a reason with no hold is a
  -- stale one.
  add constraint guests_a_hold_has_a_reason
    check (legal_hold = (legal_hold_reason is not null)),
  add constraint guests_a_hold_reason_check
    check (legal_hold_reason is null
           or (legal_hold_reason = btrim(legal_hold_reason)
               and char_length(legal_hold_reason) between 3 and 500)),
  -- The record kept under a hold is the one that is not erased.
  add constraint guests_a_hold_is_not_erased
    check (not (legal_hold and anonymized_at is not null)),
  -- What anonymization leaves behind is nothing that identifies a person.
  add constraint guests_anonymized_hold_nothing
    check (anonymized_at is null
           or (email is null and phone is null and gender is null
               and preferences_json is null and accessibility_notes is null
               and not marketing_consent)),
  -- A merged Guest hands its address to the survivor; the partial unique on
  -- (organization_id, email) is why it must let go of it.
  add constraint guests_merged_hold_no_email
    check (merged_into_guest_id is null or email is null),
  add constraint guests_merged_into_another
    check (merged_into_guest_id is null or merged_into_guest_id <> id),
  add constraint guests_merged_into_guest_fkey
    foreign key (merged_into_guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action;

create index guests_merged_into_idx
  on public.guests (merged_into_guest_id)
  where merged_into_guest_id is not null;

comment on column public.guests.preferences_json is
  'What a Guest likes, as a flat object of short strings: a pillow, a floor, a diet. Written only through app.update_guest (ADR 0071).';
comment on column public.guests.accessibility_notes is
  'What the desk must know to receive this Guest well. Written only through app.update_guest (ADR 0071).';
comment on column public.guests.marketing_consent is
  'Whether the Guest agreed to be written to for marketing. False until somebody records that they did; written only through app.update_guest (KVKK).';
comment on column public.guests.consent_recorded_at is
  'When marketing_consent last changed.';
comment on column public.guests.legal_hold is
  'A record that must not be erased while a legal obligation holds it (KVKK). Set only through app.set_guest_legal_hold.';
comment on column public.guests.legal_hold_reason is
  'Why the hold exists. Not granted to the runtime role: read through app.guest_privacy_status by whoever holds guests.privacy_manage.';
comment on column public.guests.anonymized_at is
  'When the Guest was erased under KVKK. The row stays, so reservations, stays and folios keep their integrity; nothing in it identifies a person.';
comment on column public.guests.merged_into_guest_id is
  'The Guest this one was found to be a duplicate of, after staff review (blueprint 18.7). The row stays; its bookings were re-pointed to the survivor.';

-- The runtime role read the table whole; it now reads it by column, every
-- column but the hold's reason, because a column grant is the only boundary
-- that can keep one column from a role that may read the row. A column added
-- later is not readable until it is granted, which is the default wanted.
revoke select on public.guests from ranza_app;
grant select (
  id, organization_id, full_name, email, phone, gender, created_at, updated_at,
  preferences_json, accessibility_notes, marketing_consent,
  consent_recorded_at, legal_hold, anonymized_at, merged_into_guest_id
) on public.guests to ranza_app;

-- ---------------------------------------------------------------------------
-- A retired Guest takes no new booking and no new note
-- ---------------------------------------------------------------------------

-- Security invoker on purpose: it reads two columns the runtime role may read,
-- and a trigger that need not be a definer is one more not in the sweep. A
-- Guest the caller cannot read is not found, and the foreign key refuses the
-- row on its own account.
create function app.guest_is_not_retired()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1
      from public.guests as guest
     where guest.id = new.guest_id
       and (guest.anonymized_at is not null
            or guest.merged_into_guest_id is not null)
  ) then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZG02';
  end if;
  return new;
end;
$$;

create trigger reservations_guest_is_not_retired
  before insert or update of guest_id on public.reservations
  for each row execute function app.guest_is_not_retired();

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------

-- Written at a Property by somebody there, and read by the people the note was
-- written for. The visibility is a permission, not a role name: an
-- Organization can give a role of its own the finance permission and the note
-- follows it. Append-only, as the audit table is: no UPDATE or DELETE grant,
-- and the one writer that changes a body is anonymization.
create table public.guest_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  guest_id uuid not null,
  visibility text not null,
  body text not null,
  author_user_id uuid not null,
  created_at timestamptz not null default current_timestamp,
  constraint guest_notes_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id)
    on delete restrict on update no action,
  constraint guest_notes_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint guest_notes_author_fkey
    foreign key (author_user_id) references public.users (id)
    on delete restrict on update no action,
  constraint guest_notes_visibility_check
    check (visibility in ('front_desk', 'management', 'finance')),
  constraint guest_notes_body_check
    check (body = btrim(body) and char_length(body) between 1 and 2000)
);

comment on table public.guest_notes is
  'What staff wrote about a Guest, for the people named by visibility: front_desk (front_desk.book), management (guests.read_management_notes) or finance (finance.view_ledger). Append-only (ADR 0071).';

create index guest_notes_guest_idx
  on public.guest_notes (guest_id, created_at desc);
create index guest_notes_organization_idx
  on public.guest_notes (organization_id);

alter table public.guest_notes enable row level security;
alter table public.guest_notes force row level security;

-- Who may see a note of a given visibility, in one place so the read policy
-- and the insert policy cannot disagree. Finance is `finance.view_ledger`, not
-- `finance.manage_folio`: the shipped front desk holds the second, to settle a
-- Guest's bill at the desk, and a note for finance is not for the desk. Gates 1-4 of blueprint 3.5 are in
-- the two helpers each branch calls; the fifth, the Property's module
-- entitlement, is the capability.
create function app.can_see_guest_notes(
  target_organization_id uuid,
  target_property_id uuid,
  target_visibility text
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select case target_visibility
    when 'front_desk' then
      app.can_use_capability(target_property_id, 'front_office', 'front_desk')
      and app.has_organization_permission(
            target_organization_id, 'front_desk.book')
    when 'management' then
      app.can_use_capability(target_property_id, 'front_office', 'front_desk')
      and app.has_organization_permission(
            target_organization_id, 'guests.read_management_notes')
    when 'finance' then
      app.can_use_capability(target_property_id, 'billing_folios', 'finance')
      and app.has_organization_permission(
            target_organization_id, 'finance.view_ledger')
    else false
  end;
$$;

revoke execute on function app.can_see_guest_notes(uuid, uuid, text) from public;
grant execute on function app.can_see_guest_notes(uuid, uuid, text) to ranza_app;

create policy guest_notes_read_by_visibility
  on public.guest_notes for select
  using (app.can_see_guest_notes(organization_id, property_id, visibility));

create policy guest_notes_append_by_visibility
  on public.guest_notes for insert
  with check (
    author_user_id = app.current_user_id()
    and app.can_see_guest_notes(organization_id, property_id, visibility)
  );

grant select on public.guest_notes to ranza_app;
grant insert (organization_id, property_id, guest_id, visibility, body,
              author_user_id)
  on public.guest_notes to ranza_app;

create trigger guest_notes_guest_is_not_retired
  before insert on public.guest_notes
  for each row execute function app.guest_is_not_retired();

-- ---------------------------------------------------------------------------
-- app.update_guest
-- ---------------------------------------------------------------------------

-- The whole of the profile the dialog shows, replaced: a field left empty is
-- cleared, because the person pressing Save saw it and emptied it. The caller
-- sends what they saw, not a patch.
create function app.update_guest(
  p_guest_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_gender text,
  p_preferences jsonb,
  p_accessibility_notes text,
  p_marketing_consent boolean,
  p_reason text
)
returns table (out_organization_id uuid, out_changed text[])
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  before_row public.guests%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  wanted_name text := pg_catalog.btrim(coalesce(p_full_name, ''));
  wanted_email text := pg_catalog.lower(nullif(pg_catalog.btrim(coalesce(p_email, '')), ''));
  wanted_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  wanted_notes text := nullif(pg_catalog.btrim(coalesce(p_accessibility_notes, '')), '');
  wanted_preferences jsonb := case
    when p_preferences is null or p_preferences = '{}'::jsonb then null
    else p_preferences end;
  consent boolean := coalesce(p_marketing_consent, false);
  changed text[] := '{}';
begin
  select guest.* into before_row
    from public.guests as guest
   where guest.id = p_guest_id
     for update;

  -- One answer for "no such Guest", "out of reach" and "not permitted".
  if not found
     or app.current_user_id() is null
     or before_row.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              before_row.organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              before_row.organization_id, 'guests.edit') then
    raise exception 'that Guest cannot be edited'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZG01';
  end if;

  if before_row.anonymized_at is not null
     or before_row.merged_into_guest_id is not null then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZG02';
  end if;

  if wanted_name is distinct from before_row.full_name then
    changed := pg_catalog.array_append(changed, 'full_name');
  end if;
  if wanted_email is distinct from before_row.email then
    changed := pg_catalog.array_append(changed, 'email');
  end if;
  if wanted_phone is distinct from before_row.phone then
    changed := pg_catalog.array_append(changed, 'phone');
  end if;
  if p_gender is distinct from before_row.gender then
    changed := pg_catalog.array_append(changed, 'gender');
  end if;
  if wanted_preferences is distinct from before_row.preferences_json then
    changed := pg_catalog.array_append(changed, 'preferences');
  end if;
  if wanted_notes is distinct from before_row.accessibility_notes then
    changed := pg_catalog.array_append(changed, 'accessibility_notes');
  end if;
  if consent is distinct from before_row.marketing_consent then
    changed := pg_catalog.array_append(changed, 'marketing_consent');
  end if;

  if pg_catalog.cardinality(changed) = 0 then
    return query select before_row.organization_id, changed;
    return;
  end if;

  begin
    update public.guests as guest
       set full_name = wanted_name,
           email = wanted_email,
           phone = wanted_phone,
           gender = p_gender,
           preferences_json = wanted_preferences,
           accessibility_notes = wanted_notes,
           marketing_consent = consent,
           consent_recorded_at = case
             when consent is distinct from before_row.marketing_consent
               then pg_catalog.now()
             else guest.consent_recorded_at end,
           updated_at = pg_catalog.now()
     where guest.id = before_row.id;
  exception
    when unique_violation then
      raise exception 'that email address belongs to another Guest'
        using errcode = 'RZG03';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    before_row.organization_id, app.current_user_id(), 'guest.updated',
    'guest', before_row.id, explanation,
    pg_catalog.jsonb_build_object('changed', pg_catalog.to_jsonb(changed))
  );

  return query select before_row.organization_id, changed;
end;
$$;

comment on function app.update_guest(uuid, text, text, text, text, jsonb, text, boolean, text) is
  'Replaces a Guest''s profile for a caller holding guests.edit within the front desk''s gates, and records the names of the fields that changed and the reason, never their values (ADR 0071).';

revoke execute on function app.update_guest(
  uuid, text, text, text, text, jsonb, text, boolean, text) from public;
grant execute on function app.update_guest(
  uuid, text, text, text, text, jsonb, text, boolean, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.guest_privacy_status
-- ---------------------------------------------------------------------------

-- The one read of a hold's reason, because a column grant cannot vary by role.
create function app.guest_privacy_status(p_guest_id uuid)
returns table (
  out_legal_hold boolean,
  out_legal_hold_reason text,
  out_marketing_consent boolean,
  out_consent_recorded_at timestamptz,
  out_anonymized_at timestamptz,
  out_merged_into_guest_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select guest.legal_hold, guest.legal_hold_reason, guest.marketing_consent,
         guest.consent_recorded_at, guest.anonymized_at,
         guest.merged_into_guest_id
    from public.guests as guest
   where guest.id = p_guest_id
     and app.current_user_id() is not null
     and guest.organization_id in (select app.accessible_organization_ids())
     and app.has_organization_permission(
           guest.organization_id, 'guests.privacy_manage');
$$;

revoke execute on function app.guest_privacy_status(uuid) from public;
grant execute on function app.guest_privacy_status(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.set_guest_legal_hold
-- ---------------------------------------------------------------------------

create function app.set_guest_legal_hold(
  p_guest_id uuid,
  p_hold boolean,
  p_reason text
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.guests%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
begin
  select guest.* into target
    from public.guests as guest
   where guest.id = p_guest_id
     for update;

  if not found
     or p_hold is null
     or app.current_user_id() is null
     or target.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              target.organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              target.organization_id, 'guests.privacy_manage') then
    raise exception 'that legal hold cannot be set'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZG01';
  end if;

  if target.anonymized_at is not null
     or target.merged_into_guest_id is not null then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZG02';
  end if;

  update public.guests as guest
     set legal_hold = p_hold,
         legal_hold_reason = case when p_hold then explanation end,
         updated_at = pg_catalog.now()
   where guest.id = target.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    target.organization_id, app.current_user_id(),
    case when p_hold then 'guest.legal_hold_set' else 'guest.legal_hold_released' end,
    'guest', target.id, explanation,
    pg_catalog.jsonb_build_object('wasHeld', target.legal_hold)
  );
end;
$$;

comment on function app.set_guest_legal_hold(uuid, boolean, text) is
  'Sets or releases a legal hold on a Guest for a caller holding guests.privacy_manage, with the reason, and records it (KVKK, ADR 0071).';

revoke execute on function app.set_guest_legal_hold(uuid, boolean, text) from public;
grant execute on function app.set_guest_legal_hold(uuid, boolean, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.anonymize_guest
-- ---------------------------------------------------------------------------

-- Erasure that keeps the books. The Guest row stays so that every reservation,
-- stay and folio that names it still joins to something; what goes is
-- everything that says who the person was, in every table that held it. What
-- it refuses is erasing somebody the business still owes something: a legal
-- hold, a booking still to come or in progress, a stay in house, a folio still
-- open. Money, stay history and the audit log are never touched.
create function app.anonymize_guest(p_guest_id uuid, p_reason text)
returns table (out_organization_id uuid, out_notes_erased integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.guests%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  erased integer;
  had_particulars boolean;
  withdrawn integer;
  kept_login boolean;
begin
  select guest.* into target
    from public.guests as guest
   where guest.id = p_guest_id
     for update;

  if not found
     or app.current_user_id() is null
     or target.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              target.organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              target.organization_id, 'guests.privacy_manage') then
    raise exception 'that Guest cannot be anonymized'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZG01';
  end if;

  if target.anonymized_at is not null
     or target.merged_into_guest_id is not null then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZG02';
  end if;

  if target.legal_hold then
    raise exception 'a legal hold keeps that Guest''s record'
      using errcode = 'RZG04';
  end if;

  if exists (
       select 1
         from public.reservations as booking
        where booking.guest_id = target.id
          and booking.status in ('requested', 'confirmed', 'checked_in'))
     or exists (
       select 1
         from public.stays as stay
         join public.reservations as booking on booking.id = stay.reservation_id
        where booking.guest_id = target.id
          and stay.status in ('reserved', 'in_house'))
     or exists (
       select 1
         from public.folios as folio
         join public.stays as stay on stay.id = folio.stay_id
         join public.reservations as booking on booking.id = stay.reservation_id
        where booking.guest_id = target.id
          and folio.status = 'open') then
    raise exception 'that Guest has a booking, a stay or an open Folio'
      using errcode = 'RZG05';
  end if;

  select exists (select 1 from public.guest_particulars as p
                  where p.guest_id = target.id)
    into had_particulars;
  delete from public.guest_particulars as particulars
   where particulars.guest_id = target.id;

  update public.guest_notes as note
     set body = '[removed under KVKK]'
   where note.guest_id = target.id
     and note.body <> '[removed under KVKK]';
  get diagnostics erased = row_count;

  update public.reservations as booking
     set notes = null
   where booking.guest_id = target.id
     and booking.notes is not null;

  update public.guest_portal_invitations as invitation
     set status = 'revoked',
         revoked_by = app.current_user_id(),
         revoked_at = pg_catalog.now()
   where invitation.guest_id = target.id
     and invitation.status = 'pending';
  get diagnostics withdrawn = row_count;

  select exists (select 1 from public.guest_portal_invitations as invitation
                  where invitation.guest_id = target.id
                    and invitation.status = 'accepted')
    into kept_login;

  update public.guests as guest
     set full_name = 'Anonymized Guest #' || pg_catalog.left(guest.id::text, 8),
         email = null,
         phone = null,
         gender = null,
         preferences_json = null,
         accessibility_notes = null,
         marketing_consent = false,
         anonymized_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where guest.id = target.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    target.organization_id, app.current_user_id(), 'guest.anonymized',
    'guest', target.id, explanation,
    pg_catalog.jsonb_build_object(
      'notesErased', erased,
      'particularsErased', had_particulars,
      'invitationsWithdrawn', withdrawn,
      'portalLoginRemains', kept_login)
  );

  return query select target.organization_id, erased;
end;
$$;

comment on function app.anonymize_guest(uuid, text) is
  'Erases what identifies a Guest under KVKK for a caller holding guests.privacy_manage, refusing a legal hold, a booking to come or in progress, a stay in house and an open Folio, and never touching money, history or the audit log (ADR 0071).';

revoke execute on function app.anonymize_guest(uuid, text) from public;
grant execute on function app.anonymize_guest(uuid, text) to ranza_app;

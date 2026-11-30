-- Merging two Guests who are one person, by a person (blueprint 18.7, ADR 0071).
--
-- The blueprint forbids merging ambiguous people automatically and asks for
-- staff review with the evidence in front of them. So there are three
-- commands and the first two are only reads: one that suggests who might be
-- the same person, one that says what a merge would move and what stands in
-- its way, and one that does it when a person with `guests.merge` has read the
-- answer and written a reason. Nothing here runs by itself.
--
-- What a merge is. The survivor keeps its id, so every link to it holds. The
-- duplicate row stays, marked `merged_into_guest_id`, with its email handed
-- to the survivor (the partial unique is over the stored address), so the
-- history says what happened and a booking that names the old id can still be
-- traced. Its reservations, service requests and notes are re-pointed; its
-- particulars fill the survivor's blanks; its pending portal invitations are
-- withdrawn. Stays and folios are reached through the reservation, so they
-- follow without being touched.
--
-- What a merge refuses, because a person has to decide it first (RZG07):
--   * the two have different genders recorded: one of them is wrong, and a
--     gendered room was let on it;
--   * the duplicate has a portal login: the Guest with the login is the
--     survivor, and a login is not moved from one record to another;
--   * either is under a legal hold: a record kept for a legal obligation is
--     not rewritten.

-- ---------------------------------------------------------------------------
-- Who looks like whom
-- ---------------------------------------------------------------------------

-- A pair is a suggestion with the evidence that raised it. Three kinds, each
-- the narrowest that is still useful:
--   same_phone            the same last ten telephone digits, seven or more, so
--                         "+90 532 777 66 55" and "0532 777 66 55" are one number
--   same_name             the same words in the same order or any order,
--                         case and spacing aside
--   last_name_and_domain  the same last word of the name and the same email
--                         domain, where that domain is not a public mailbox
--                         provider (everybody has one of those)
-- Anonymized and merged Guests are not suggested. At most 200 pairs, the
-- strongest first.
create function app.find_guest_duplicate_candidates(p_organization_id uuid)
returns table (
  out_guest_id uuid,
  out_other_guest_id uuid,
  out_reasons text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.current_user_id() is null
     or p_organization_id is null
     or p_organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              p_organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(p_organization_id, 'guests.merge') then
    raise exception 'duplicates cannot be listed'
      using errcode = '42501';
  end if;

  return query
  with live as (
    select guest.id,
           guest.full_name,
           pg_catalog.right(
             pg_catalog.regexp_replace(coalesce(guest.phone, ''), '[^0-9]', '', 'g'),
             10) as phone_digits,
           (select pg_catalog.string_agg(word, ' ' order by word)
              from pg_catalog.regexp_split_to_table(
                     pg_catalog.lower(pg_catalog.btrim(guest.full_name)), '\s+') as word) as name_key,
           (pg_catalog.regexp_split_to_array(
              pg_catalog.lower(pg_catalog.btrim(guest.full_name)), '\s+'))[
              pg_catalog.cardinality(pg_catalog.regexp_split_to_array(
                pg_catalog.lower(pg_catalog.btrim(guest.full_name)), '\s+'))] as last_word,
           pg_catalog.split_part(coalesce(guest.email, ''), '@', 2) as domain
      from public.guests as guest
     where guest.organization_id = p_organization_id
       and guest.anonymized_at is null
       and guest.merged_into_guest_id is null
  ),
  pairs as (
    select a.id as first_id, b.id as second_id, 'same_phone' as reason
      from live as a join live as b
        on a.id < b.id and pg_catalog.length(a.phone_digits) >= 7
       and a.phone_digits = b.phone_digits
    union all
    select a.id, b.id, 'same_name'
      from live as a join live as b
        on a.id < b.id and a.name_key = b.name_key
    union all
    select a.id, b.id, 'last_name_and_domain'
      from live as a join live as b
        on a.id < b.id and a.domain <> '' and a.domain = b.domain
       and a.domain not in ('gmail.com', 'googlemail.com', 'hotmail.com',
                            'outlook.com', 'live.com', 'yahoo.com',
                            'icloud.com', 'me.com', 'yandex.com', 'yandex.ru',
                            'proton.me', 'protonmail.com', 'msn.com')
       and a.last_word = b.last_word
  )
  select pairs.first_id, pairs.second_id,
         pg_catalog.array_agg(distinct pairs.reason order by pairs.reason)
    from pairs
   group by pairs.first_id, pairs.second_id
   order by pg_catalog.count(distinct pairs.reason) desc,
            pairs.first_id, pairs.second_id
   limit 200;
end;
$$;

comment on function app.find_guest_duplicate_candidates(uuid) is
  'Suggests pairs of Guests who may be one person, with what raised each suggestion, for a caller holding guests.merge. Suggests only; merging is app.merge_guests, by a person (blueprint 18.7).';

revoke execute on function app.find_guest_duplicate_candidates(uuid) from public;
grant execute on function app.find_guest_duplicate_candidates(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- What a merge would do
-- ---------------------------------------------------------------------------

-- Counts and conflicts, and nothing of either Guest's content: the person
-- reading it sees both Guests on the screen already, by the permission they
-- hold, and the conflict codes are what the screen says in a sentence.
create function app.preview_guest_merge(
  p_survivor_guest_id uuid,
  p_duplicate_guest_id uuid
)
returns table (
  out_organization_id uuid,
  out_reservations integer,
  out_stays integer,
  out_folios integer,
  out_service_requests integer,
  out_notes integer,
  out_portal_invitations integer,
  out_has_particulars boolean,
  out_conflicts text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  survivor public.guests%rowtype;
  duplicate public.guests%rowtype;
  found_conflicts text[] := '{}';
begin
  select guest.* into survivor from public.guests as guest
   where guest.id = p_survivor_guest_id;
  select guest.* into duplicate from public.guests as guest
   where guest.id = p_duplicate_guest_id;

  if survivor.id is null or duplicate.id is null
     or survivor.organization_id <> duplicate.organization_id
     or app.current_user_id() is null
     or survivor.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              survivor.organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              survivor.organization_id, 'guests.merge') then
    raise exception 'those Guests cannot be merged'
      using errcode = '42501';
  end if;

  if survivor.id = duplicate.id then
    raise exception 'a Guest cannot be merged into themselves'
      using errcode = 'RZG06';
  end if;

  if survivor.anonymized_at is not null or survivor.merged_into_guest_id is not null
     or duplicate.anonymized_at is not null or duplicate.merged_into_guest_id is not null then
    found_conflicts := pg_catalog.array_append(found_conflicts, 'retired');
  end if;
  if survivor.gender is not null and duplicate.gender is not null
     and survivor.gender <> duplicate.gender then
    found_conflicts := pg_catalog.array_append(found_conflicts, 'gender_differs');
  end if;
  if exists (select 1 from public.guest_portal_invitations as invitation
              where invitation.guest_id = duplicate.id
                and invitation.status = 'accepted') then
    found_conflicts := pg_catalog.array_append(found_conflicts, 'duplicate_has_portal_login');
  end if;
  if survivor.legal_hold or duplicate.legal_hold then
    found_conflicts := pg_catalog.array_append(found_conflicts, 'legal_hold');
  end if;

  return query
  select survivor.organization_id,
         (select pg_catalog.count(*)::integer from public.reservations as r
           where r.guest_id = duplicate.id),
         (select pg_catalog.count(*)::integer from public.stays as s
            join public.reservations as r on r.id = s.reservation_id
           where r.guest_id = duplicate.id),
         (select pg_catalog.count(*)::integer from public.folios as f
            join public.stays as s on s.id = f.stay_id
            join public.reservations as r on r.id = s.reservation_id
           where r.guest_id = duplicate.id),
         (select pg_catalog.count(*)::integer from public.service_requests as q
           where q.guest_id = duplicate.id),
         (select pg_catalog.count(*)::integer from public.guest_notes as n
           where n.guest_id = duplicate.id),
         (select pg_catalog.count(*)::integer from public.guest_portal_invitations as i
           where i.guest_id = duplicate.id),
         exists (select 1 from public.guest_particulars as p
                  where p.guest_id = duplicate.id),
         found_conflicts;
end;
$$;

comment on function app.preview_guest_merge(uuid, uuid) is
  'Counts what merging the duplicate into the survivor would move and names what stands in its way, for a caller holding guests.merge (blueprint 18.7, ADR 0071).';

revoke execute on function app.preview_guest_merge(uuid, uuid) from public;
grant execute on function app.preview_guest_merge(uuid, uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Merging
-- ---------------------------------------------------------------------------

create function app.merge_guests(
  p_survivor_guest_id uuid,
  p_duplicate_guest_id uuid,
  p_reason text
)
returns table (
  out_organization_id uuid,
  out_reservations integer,
  out_service_requests integer,
  out_notes integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  survivor public.guests%rowtype;
  duplicate public.guests%rowtype;
  explanation text := pg_catalog.btrim(coalesce(p_reason, ''));
  moved_reservations integer;
  moved_requests integer;
  moved_notes integer;
  duplicate_particulars public.guest_particulars%rowtype;
  survivor_has_particulars boolean;
  merged_notes text;
begin
  -- Both rows, in id order, so two people merging the same pair from opposite
  -- ends wait for each other rather than deadlock.
  perform 1 from public.guests as guest
   where guest.id in (p_survivor_guest_id, p_duplicate_guest_id)
   order by guest.id
     for update;

  select guest.* into survivor from public.guests as guest
   where guest.id = p_survivor_guest_id;
  select guest.* into duplicate from public.guests as guest
   where guest.id = p_duplicate_guest_id;

  if survivor.id is null or duplicate.id is null
     or app.current_user_id() is null
     or survivor.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              survivor.organization_id, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              survivor.organization_id, 'guests.merge') then
    raise exception 'those Guests cannot be merged'
      using errcode = '42501';
  end if;

  if survivor.organization_id <> duplicate.organization_id
     or survivor.id = duplicate.id then
    raise exception 'those are not two Guests of one Organization'
      using errcode = 'RZG06';
  end if;

  if pg_catalog.char_length(explanation) not between 3 and 500 then
    raise exception 'a reason must be between 3 and 500 characters'
      using errcode = 'RZG01';
  end if;

  if survivor.anonymized_at is not null or survivor.merged_into_guest_id is not null
     or duplicate.anonymized_at is not null or duplicate.merged_into_guest_id is not null then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZG02';
  end if;

  if (survivor.gender is not null and duplicate.gender is not null
      and survivor.gender <> duplicate.gender)
     or survivor.legal_hold or duplicate.legal_hold
     or exists (select 1 from public.guest_portal_invitations as invitation
                 where invitation.guest_id = duplicate.id
                   and invitation.status = 'accepted') then
    raise exception 'these Guests have a conflict to resolve before they can be merged'
      using errcode = 'RZG07';
  end if;

  -- The duplicate lets go of its address first: the survivor may take it, and
  -- the partial unique is over the stored value.
  update public.guests as guest
     set email = null,
         merged_into_guest_id = survivor.id,
         updated_at = pg_catalog.now()
   where guest.id = duplicate.id;

  if survivor.accessibility_notes is not null
     and duplicate.accessibility_notes is not null
     and survivor.accessibility_notes <> duplicate.accessibility_notes then
    merged_notes := pg_catalog.left(
      survivor.accessibility_notes || E'\n' || duplicate.accessibility_notes, 2000);
  else
    merged_notes := coalesce(survivor.accessibility_notes,
                             duplicate.accessibility_notes);
  end if;

  -- A gender filled in before the bookings move, so the room a booking names
  -- is asked about the Guest it will belong to.
  update public.guests as guest
     set email = coalesce(guest.email, duplicate.email),
         phone = coalesce(guest.phone, duplicate.phone),
         gender = coalesce(guest.gender, duplicate.gender),
         preferences_json = case
           when guest.preferences_json is null then duplicate.preferences_json
           when duplicate.preferences_json is null then guest.preferences_json
           else duplicate.preferences_json || guest.preferences_json end,
         accessibility_notes = merged_notes,
         -- Consent is the person's, and two records of them agree only when
         -- both do.
         marketing_consent = guest.marketing_consent and duplicate.marketing_consent,
         consent_recorded_at = case
           when guest.marketing_consent and not duplicate.marketing_consent
             then pg_catalog.now()
           else guest.consent_recorded_at end,
         updated_at = pg_catalog.now()
   where guest.id = survivor.id;

  update public.reservations as booking
     set guest_id = survivor.id
   where booking.guest_id = duplicate.id;
  get diagnostics moved_reservations = row_count;

  update public.service_requests as request
     set guest_id = survivor.id
   where request.guest_id = duplicate.id;
  get diagnostics moved_requests = row_count;

  update public.guest_notes as note
     set guest_id = survivor.id
   where note.guest_id = duplicate.id;
  get diagnostics moved_notes = row_count;

  select * into duplicate_particulars from public.guest_particulars as p
   where p.guest_id = duplicate.id;
  if found then
    select exists (select 1 from public.guest_particulars as p
                    where p.guest_id = survivor.id)
      into survivor_has_particulars;
    if survivor_has_particulars then
      update public.guest_particulars as p
         set date_of_birth = coalesce(p.date_of_birth, duplicate_particulars.date_of_birth),
             institution = coalesce(p.institution, duplicate_particulars.institution),
             study_year = coalesce(p.study_year, duplicate_particulars.study_year),
             guardian_name = coalesce(p.guardian_name, duplicate_particulars.guardian_name),
             guardian_phone = coalesce(p.guardian_phone, duplicate_particulars.guardian_phone),
             emergency_name = coalesce(p.emergency_name, duplicate_particulars.emergency_name),
             emergency_phone = coalesce(p.emergency_phone, duplicate_particulars.emergency_phone),
             nationality = coalesce(p.nationality, duplicate_particulars.nationality),
             -- A document is a pair: both are the survivor's, or both come.
             document_type = case when p.document_number is null
               then duplicate_particulars.document_type else p.document_type end,
             document_number = coalesce(p.document_number, duplicate_particulars.document_number),
             updated_at = pg_catalog.now()
       where p.guest_id = survivor.id;
      delete from public.guest_particulars as p where p.guest_id = duplicate.id;
    else
      update public.guest_particulars as p
         set guest_id = survivor.id,
             updated_at = pg_catalog.now()
       where p.guest_id = duplicate.id;
    end if;
  end if;

  update public.guest_portal_invitations as invitation
     set status = 'revoked',
         revoked_by = app.current_user_id(),
         revoked_at = pg_catalog.now()
   where invitation.guest_id = duplicate.id
     and invitation.status = 'pending';

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    survivor.organization_id, app.current_user_id(), 'guest.merged',
    'guest', survivor.id, explanation,
    pg_catalog.jsonb_build_object(
      'duplicateGuestId', duplicate.id,
      'reservations', moved_reservations,
      'serviceRequests', moved_requests,
      'notes', moved_notes,
      'particularsMoved', found)
  );

  return query select survivor.organization_id, moved_reservations,
                      moved_requests, moved_notes;
end;
$$;

comment on function app.merge_guests(uuid, uuid, text) is
  'Merges a duplicate Guest into a survivor of the same Organization for a caller holding guests.merge, after review and with a reason; re-points bookings, requests and notes, never deletes a row, and records what moved (blueprint 18.7, ADR 0071).';

revoke execute on function app.merge_guests(uuid, uuid, text) from public;
grant execute on function app.merge_guests(uuid, uuid, text) to ranza_app;

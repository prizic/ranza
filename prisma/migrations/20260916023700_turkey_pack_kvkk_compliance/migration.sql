-- Turkey Regional Capability Pack, part 3: the KVKK register (blueprint 10.1,
-- ADR 0083, edge cases TR-*).
--
-- Hand-written. 20260916023500 to 20260916023900 belong to the Turkey pack lane.
--
--   1. tr_kvkk_retention_policies: how long an Organization keeps each category
--      of record, and on what legal basis. Rows an Organization writes; none is
--      seeded, because the legal period for a category is for its lawyer and not
--      for a migration.
--   2. tr_kvkk_requests: the register of requests a person makes under KVKK
--      article 11 (access, rectification, erasure, objection, portability), each
--      with the statutory thirty days to answer.
--   3. app.tr_kvkk_set_retention(), app.tr_kvkk_open_request() and
--      app.tr_kvkk_resolve_request().
--
-- ONE ERASURE TRUTH. Fulfilling an erasure request calls app.anonymize_guest():
-- the same function, with the same refusals, that the Guest 360 screen calls. A
-- Guest under a legal hold is not erased; the request is closed as
-- rejected_legal_hold with the hold named in its note. A Guest with a booking
-- still to come, a Stay in house or an open Folio is refused by that function
-- and the request stays open, as it should: the answer is owed, not given.

-- ---------------------------------------------------------------------------
-- tr_kvkk_retention_policies
-- ---------------------------------------------------------------------------

create table public.tr_kvkk_retention_policies (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  record_category text not null,
  retention_days  integer not null,
  legal_basis     text not null,
  updated_by      uuid references public.users (id) on delete restrict,
  updated_at      timestamptz not null default now(),

  constraint tr_kvkk_retention_category_check
    check (record_category in ('guest_identity', 'folio_fiscal', 'kbs_dispatch',
                               'hr_records', 'marketing_consent', 'access_logs')),
  constraint tr_kvkk_retention_days_check
    check (retention_days > 0 and retention_days <= 36500),
  constraint tr_kvkk_retention_basis_check
    check (char_length(btrim(legal_basis)) between 3 and 500),
  constraint tr_kvkk_retention_unique unique (organization_id, record_category)
);

comment on table public.tr_kvkk_retention_policies is
  'How long an Organization keeps each category of record, and why. Written only by app.tr_kvkk_set_retention(). Nothing here deletes anything: it is the schedule the Organization answers to (ADR 0083).';

alter table public.tr_kvkk_retention_policies enable row level security;
alter table public.tr_kvkk_retention_policies force row level security;

create policy tr_kvkk_retention_policies_read
  on public.tr_kvkk_retention_policies for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability_in_organization(organization_id, 'turkey_pack', 'turkey_pack')
    and (app.has_organization_permission(organization_id, 'compliance.view')
         or app.has_organization_permission(organization_id, 'compliance.kvkk'))
  );

revoke all on public.tr_kvkk_retention_policies from ranza_app;
grant select on public.tr_kvkk_retention_policies to ranza_app;

-- ---------------------------------------------------------------------------
-- tr_kvkk_requests
-- ---------------------------------------------------------------------------

create table public.tr_kvkk_requests (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id) on delete restrict,
  guest_id                uuid not null,
  request_type            text not null,
  status                  text not null default 'open',
  received_on             date not null,
  due_on                  date not null,
  request_note            text,
  resolution_note         text,
  linked_anonymization_at timestamptz,
  opened_by               uuid not null references public.users (id) on delete restrict,
  closed_by               uuid references public.users (id) on delete restrict,
  created_at              timestamptz not null default now(),
  closed_at               timestamptz,

  constraint tr_kvkk_requests_guest_fkey
    foreign key (guest_id, organization_id)
    references public.guests (id, organization_id) on delete restrict,
  constraint tr_kvkk_requests_type_check
    check (request_type in ('access', 'rectification', 'erasure', 'objection', 'portability')),
  constraint tr_kvkk_requests_status_check
    check (status in ('open', 'in_review', 'fulfilled', 'rejected_legal_hold')),
  -- The statutory thirty days run from the day the request was received.
  constraint tr_kvkk_requests_due_check check (due_on = received_on + 30),
  constraint tr_kvkk_requests_note_check
    check (request_note is null or char_length(request_note) <= 1000),
  constraint tr_kvkk_requests_closed_check
    check ((status in ('fulfilled', 'rejected_legal_hold')) = (closed_at is not null)
           and (closed_at is not null) = (closed_by is not null)
           and ((status in ('fulfilled', 'rejected_legal_hold')) = (resolution_note is not null))),
  constraint tr_kvkk_requests_erasure_link_check
    check (linked_anonymization_at is null
           or (request_type = 'erasure' and status = 'fulfilled'))
);

create index tr_kvkk_requests_open_idx
  on public.tr_kvkk_requests (organization_id, due_on)
  where status in ('open', 'in_review');
create index tr_kvkk_requests_guest_idx
  on public.tr_kvkk_requests (guest_id);

comment on table public.tr_kvkk_requests is
  'The register of requests under KVKK article 11, each with its statutory due date. Never deleted; only its progress and its answer move. Written by app.tr_kvkk_open_request() and app.tr_kvkk_resolve_request() (ADR 0083).';

create function public.tr_kvkk_requests_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op <> 'UPDATE' then
    raise exception 'a KVKK request is never deleted: it is the proof that it was answered'
      using errcode = '55000';
  end if;

  if (pg_catalog.to_jsonb(new)
        - 'status' - 'resolution_note' - 'linked_anonymization_at'
        - 'closed_by' - 'closed_at')
     is distinct from
     (pg_catalog.to_jsonb(old)
        - 'status' - 'resolution_note' - 'linked_anonymization_at'
        - 'closed_by' - 'closed_at') then
    raise exception 'a KVKK request says what was asked: only its answer moves'
      using errcode = '55000';
  end if;

  if old.status in ('fulfilled', 'rejected_legal_hold') then
    raise exception 'a KVKK request that has been answered stays answered'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger tr_kvkk_requests_guard_trg
  before update or delete on public.tr_kvkk_requests
  for each row
  execute function public.tr_kvkk_requests_guard();

create function public.tr_kvkk_requests_never_truncated()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'a KVKK request is never deleted: it is the proof that it was answered'
    using errcode = '55000';
end;
$$;

create trigger tr_kvkk_requests_never_truncated_trg
  before truncate on public.tr_kvkk_requests
  for each statement
  execute function public.tr_kvkk_requests_never_truncated();

alter table public.tr_kvkk_requests enable row level security;
alter table public.tr_kvkk_requests force row level security;

create policy tr_kvkk_requests_read
  on public.tr_kvkk_requests for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.can_use_capability_in_organization(organization_id, 'turkey_pack', 'turkey_pack')
    and (app.has_organization_permission(organization_id, 'compliance.view')
         or app.has_organization_permission(organization_id, 'compliance.kvkk'))
  );

revoke all on public.tr_kvkk_requests from ranza_app;
grant select on public.tr_kvkk_requests to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kvkk_set_retention
-- ---------------------------------------------------------------------------

create function app.tr_kvkk_set_retention(
  p_organization_id uuid,
  p_record_category text,
  p_retention_days integer,
  p_legal_basis text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  basis text := pg_catalog.btrim(coalesce(p_legal_basis, ''));
  policy_id uuid;
  was_days integer;
begin
  if p_organization_id is null
     or app.current_user_id() is null
     or p_organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              p_organization_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(p_organization_id, 'compliance.kvkk') then
    raise exception 'that retention schedule cannot be changed'
      using errcode = '42501';
  end if;

  if p_record_category is null
     or p_record_category not in ('guest_identity', 'folio_fiscal', 'kbs_dispatch',
                                  'hr_records', 'marketing_consent', 'access_logs')
     or p_retention_days is null or p_retention_days not between 1 and 36500
     or pg_catalog.char_length(basis) not between 3 and 500 then
    raise exception 'a retention period is a number of days, with the legal basis it rests on'
      using errcode = 'RZV01';
  end if;

  select policy.retention_days into was_days
    from public.tr_kvkk_retention_policies as policy
   where policy.organization_id = p_organization_id
     and policy.record_category = p_record_category;

  insert into public.tr_kvkk_retention_policies
    (organization_id, record_category, retention_days, legal_basis, updated_by,
     updated_at)
  values
    (p_organization_id, p_record_category, p_retention_days, basis,
     app.current_user_id(), pg_catalog.now())
  on conflict (organization_id, record_category) do update
    set retention_days = excluded.retention_days,
        legal_basis = excluded.legal_basis,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
  returning id into policy_id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    p_organization_id, app.current_user_id(), 'kvkk_retention.set',
    'kvkk_retention_policy', policy_id,
    pg_catalog.jsonb_build_object(
      'recordCategory', p_record_category,
      'retentionDays', p_retention_days,
      'wasRetentionDays', was_days)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    p_organization_id, 'tr_kvkk.retention_set',
    pg_catalog.jsonb_build_object(
      'policyId', policy_id,
      'recordCategory', p_record_category)
  );

  return policy_id;
end;
$$;

comment on function app.tr_kvkk_set_retention(uuid, text, integer, text) is
  'Sets how long an Organization keeps a category of record and on what legal basis. Needs compliance.kvkk (ADR 0083).';

revoke execute on function app.tr_kvkk_set_retention(uuid, text, integer, text) from public;
grant execute on function app.tr_kvkk_set_retention(uuid, text, integer, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kvkk_open_request
-- ---------------------------------------------------------------------------

create function app.tr_kvkk_open_request(
  p_guest_id uuid,
  p_request_type text,
  p_received_on date,
  p_request_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.guests%rowtype;
  note text := nullif(pg_catalog.btrim(coalesce(p_request_note, '')), '');
  request_id uuid;
begin
  select guest.* into target
    from public.guests as guest
   where guest.id = p_guest_id;

  if not found
     or app.current_user_id() is null
     or target.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              target.organization_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.kvkk') then
    raise exception 'that request cannot be registered'
      using errcode = '42501';
  end if;

  if p_request_type is null
     or p_request_type not in ('access', 'rectification', 'erasure', 'objection', 'portability')
     or p_received_on is null
     or p_received_on > current_date + 1
     or p_received_on < current_date - 365
     or (note is not null and pg_catalog.char_length(note) > 1000) then
    raise exception 'a request is one of the five of article 11, received within the last year and not after today'
      using errcode = 'RZV01';
  end if;

  if target.anonymized_at is not null or target.merged_into_guest_id is not null then
    raise exception 'that Guest has been anonymized or merged into another'
      using errcode = 'RZV02';
  end if;

  insert into public.tr_kvkk_requests
    (organization_id, guest_id, request_type, status, received_on, due_on,
     request_note, opened_by)
  values
    (target.organization_id, target.id, p_request_type, 'open', p_received_on,
     p_received_on + 30, note, app.current_user_id())
  returning id into request_id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    target.organization_id, app.current_user_id(), 'kvkk_request.opened',
    'kvkk_request', request_id,
    pg_catalog.jsonb_build_object(
      'guestId', target.id,
      'requestType', p_request_type,
      'dueOn', p_received_on + 30)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_kvkk.request_opened',
    pg_catalog.jsonb_build_object(
      'requestId', request_id,
      'requestType', p_request_type,
      'dueOn', p_received_on + 30)
  );

  return request_id;
end;
$$;

comment on function app.tr_kvkk_open_request(uuid, text, date, text) is
  'Registers a request under KVKK article 11 with its thirty-day due date. Needs compliance.kvkk (ADR 0083).';

revoke execute on function app.tr_kvkk_open_request(uuid, text, date, text) from public;
grant execute on function app.tr_kvkk_open_request(uuid, text, date, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- app.tr_kvkk_resolve_request
-- ---------------------------------------------------------------------------

-- p_decision is in_review (somebody has it), fulfilled (it was answered; an
-- erasure is carried out by app.anonymize_guest) or rejected (the Guest is under
-- a legal hold, which is the only ground this register knows to refuse on).
create function app.tr_kvkk_resolve_request(
  p_request_id uuid,
  p_decision text,
  p_note text default null
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.tr_kvkk_requests%rowtype;
  subject public.guests%rowtype;
  explanation text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
  new_status text;
  erased_at timestamptz;
begin
  select request.* into target
    from public.tr_kvkk_requests as request
   where request.id = p_request_id
     for update;

  if not found
     or app.current_user_id() is null
     or target.organization_id not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              target.organization_id, 'turkey_pack', 'turkey_pack')
     or not app.has_organization_permission(target.organization_id, 'compliance.kvkk') then
    raise exception 'that request cannot be answered'
      using errcode = '42501';
  end if;

  if p_decision is null or p_decision not in ('in_review', 'fulfilled', 'rejected') then
    raise exception 'a request is taken into review, fulfilled or rejected'
      using errcode = 'RZV01';
  end if;
  if target.status in ('fulfilled', 'rejected_legal_hold') then
    raise exception 'that request has been answered'
      using errcode = 'RZV03';
  end if;
  if p_decision <> 'in_review'
     and (explanation is null or pg_catalog.char_length(explanation) not between 3 and 500) then
    raise exception 'an answer carries a note of 3 to 500 characters'
      using errcode = 'RZV01';
  end if;

  select guest.* into subject
    from public.guests as guest
   where guest.id = target.guest_id
     for update;

  if p_decision = 'in_review' then
    if target.status = 'in_review' then
      return target.status;
    end if;
    update public.tr_kvkk_requests as request
       set status = 'in_review'
     where request.id = target.id;
    new_status := 'in_review';
  elsif p_decision = 'rejected' then
    if not subject.legal_hold then
      raise exception 'only a legal hold is grounds to refuse a request'
        using errcode = 'RZV04';
    end if;
    update public.tr_kvkk_requests as request
       set status = 'rejected_legal_hold',
           resolution_note = explanation,
           closed_by = app.current_user_id(),
           closed_at = pg_catalog.now()
     where request.id = target.id;
    new_status := 'rejected_legal_hold';
  else
    if target.request_type = 'erasure' then
      if subject.legal_hold then
        update public.tr_kvkk_requests as request
           set status = 'rejected_legal_hold',
               resolution_note = explanation,
               closed_by = app.current_user_id(),
               closed_at = pg_catalog.now()
         where request.id = target.id;
        new_status := 'rejected_legal_hold';
      else
        perform 1 from app.anonymize_guest(target.guest_id, explanation);
        select guest.anonymized_at into erased_at
          from public.guests as guest
         where guest.id = target.guest_id;
        update public.tr_kvkk_requests as request
           set status = 'fulfilled',
               resolution_note = explanation,
               linked_anonymization_at = erased_at,
               closed_by = app.current_user_id(),
               closed_at = pg_catalog.now()
         where request.id = target.id;
        new_status := 'fulfilled';
      end if;
    else
      update public.tr_kvkk_requests as request
         set status = 'fulfilled',
             resolution_note = explanation,
             closed_by = app.current_user_id(),
             closed_at = pg_catalog.now()
       where request.id = target.id;
      new_status := 'fulfilled';
    end if;
  end if;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    target.organization_id, app.current_user_id(), 'kvkk_request.resolved',
    'kvkk_request', target.id, explanation,
    pg_catalog.jsonb_build_object(
      'guestId', target.guest_id,
      'requestType', target.request_type,
      'status', new_status,
      'anonymized', erased_at is not null)
  );

  insert into outbox.events (organization_id, event_type, payload)
  values (
    target.organization_id, 'tr_kvkk.request_resolved',
    pg_catalog.jsonb_build_object(
      'requestId', target.id,
      'requestType', target.request_type,
      'status', new_status)
  );

  return new_status;
end;
$$;

comment on function app.tr_kvkk_resolve_request(uuid, text, text) is
  'Takes a KVKK request into review, fulfils it or rejects it for a legal hold. An erasure is carried out by app.anonymize_guest(), so there is one erasure and one set of refusals; a Guest under a legal hold closes the request as rejected_legal_hold. Needs compliance.kvkk (ADR 0083).';

revoke execute on function app.tr_kvkk_resolve_request(uuid, text, text) from public;
grant execute on function app.tr_kvkk_resolve_request(uuid, text, text) to ranza_app;

-- AlterTable
ALTER TABLE "guest_particulars" ADD COLUMN     "guardian_alerts" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "guardian_email" TEXT;

-- ---------------------------------------------------------------------------
-- Hand-written from here down (RANZ-112, PS-S4-*, ADR 0073 Proposed)
-- ---------------------------------------------------------------------------

-- A Turkish dormitory writes to a student's guardian (veli) when the student
-- falls behind on an instalment, when leave they asked for is decided, and when
-- they are not in at the curfew and not on leave. The student may be seventeen
-- and the guardian pays; the yurt has always rung them.
--
-- This migration holds the three things the database owns of that:
--
--   the contact     the guardian's email, beside the phone already kept, and
--                   whether the guardian is written to at all
--   the pending     which alerts are due and to whom, asked by the worker and
--                   by nobody else: it is the one place the guardian's phone and
--                   email leave the table, and only into a message addressed to
--                   the guardian
--   the queue       the notification queue's worker path, which carries no
--                   vocabulary of ours (ADR 0069 keeps the platform free of
--                   Guest, Stay and Guardian)
--
-- Who is written to, and in what words, is the adapter's. Whether a message
-- is sent twice is the queue's idempotency key.

alter table public.guest_particulars
  add constraint guest_particulars_guardian_email_check
    check (guardian_email is null
           or (guardian_email = lower(btrim(guardian_email))
               and char_length(guardian_email) between 3 and 254
               and guardian_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

grant select (guardian_email, guardian_alerts)
  on public.guest_particulars to ranza_app;

-- ---------------------------------------------------------------------------
-- Recording the contact
-- ---------------------------------------------------------------------------

-- The same gates as app.record_guest_particulars(), which this sits beside
-- rather than inside: that function's signature is called by the booking dialog,
-- the guided import and the seed, and changing it would have changed all three
-- for one more field. An empty email clears it; a null leaves it be.
create function app.record_guardian_contact(
  target_guest uuid,
  wanted_email text default null,
  wanted_alerts boolean default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  guest_organization uuid;
  clean_email text := lower(nullif(btrim(wanted_email), ''));
begin
  select guest.organization_id into guest_organization
    from public.guests as guest
   where guest.id = target_guest;

  if guest_organization is null
     or guest_organization not in (select app.accessible_organization_ids())
     or not app.can_use_capability_in_organization(
              guest_organization, 'front_office', 'front_desk')
     or not app.has_organization_permission(
              guest_organization, 'front_desk.book') then
    raise exception 'that guardian contact cannot be recorded'
      using errcode = '42501';
  end if;

  insert into public.guest_particulars as particulars
    (guest_id, organization_id, guardian_email, guardian_alerts)
  values
    (target_guest, guest_organization, clean_email, coalesce(wanted_alerts, true))
  on conflict (guest_id) do update set
    guardian_email = case
      when wanted_email is null then particulars.guardian_email
      else excluded.guardian_email
    end,
    guardian_alerts = coalesce(wanted_alerts, particulars.guardian_alerts),
    updated_at = current_timestamp;
end;
$$;

comment on function app.record_guardian_contact(uuid, text, boolean) is
  'Records where a guest''s guardian is written to and whether they are, under the gates of the particulars (RANZ-112, ADR 0058).';

revoke execute on function app.record_guardian_contact(uuid, text, boolean) from public;
grant execute on function app.record_guardian_contact(uuid, text, boolean) to ranza_app;

-- ---------------------------------------------------------------------------
-- The worker's way into the queue
-- ---------------------------------------------------------------------------

-- A request queues a message under its own membership (NT-S1-11) and the worker
-- is nobody's member, so it queues here. The Organization is the one its
-- transaction is scoped to and no other: a worker that queued into any
-- Organization it named would be a way to write to anybody, and a null scope
-- denies. Nothing else about the queue changes: the key is still the Organization
-- and the cause, and the same cause queued twice is one message.
create function notifications.enqueue_for_worker(
  target_organization uuid,
  wanted_channel text,
  wanted_recipient text,
  wanted_locale text,
  wanted_template_key text,
  wanted_subject text,
  wanted_body_text text,
  wanted_body_html text,
  wanted_idempotency_key text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  written integer;
begin
  if app.worker_organization_id() is distinct from target_organization then
    raise exception 'queueing a message as the worker requires that Organization''s context'
      using errcode = '42501';
  end if;

  insert into notifications.messages
    (organization_id, channel, recipient, locale, template_key, subject,
     body_text, body_html, idempotency_key)
  values
    (target_organization, wanted_channel, btrim(wanted_recipient),
     wanted_locale, wanted_template_key, coalesce(wanted_subject, ''),
     wanted_body_text, wanted_body_html, wanted_idempotency_key)
  on conflict (organization_id, idempotency_key) do nothing;

  get diagnostics written = row_count;
  return written = 1;
end;
$$;

comment on function notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text) is
  'Queues a message inside the worker''s own Organization context. The same cause queued twice is one message (RANZ-112, ADR 0069).';

revoke execute on function notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text) from public;
revoke execute on function notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text) from ranza_app;
revoke execute on function notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text) from ranza_auth;
grant execute on function notifications.enqueue_for_worker(uuid, text, text, text, text, text, text, text, text) to ranza_worker;

-- ---------------------------------------------------------------------------
-- What is due to a guardian
-- ---------------------------------------------------------------------------

-- One definition of "a guardian is to be told", for the three kinds, and
-- executable by nobody: the two functions the worker calls ask it.
--
-- A guardian is told when all of these hold, and each is a clause:
--
--   a Resident   a Stay of a Resident, current, with a booking (a walk-in has
--                no guest to hold particulars of)
--   reachable    the guardian has an email or a phone, and alerts are on
--   a gate       the Property keeps what the alert is about: billing for an
--                instalment, attendance for leave and for the roll call. The
--                gate also asks whether the Organization is operating, so a
--                suspended Organization writes to nobody and this function does
--                not ask a second time
--   not yet      no message for this cause has been queued, on any channel. The
--                queue's own key makes a second one impossible; asking here
--                keeps the worker from re-deciding the same cause every pass
--   recent       a decision in the last three days, a night in the last three:
--                an alert is news, and a guardian is not written to about a
--                night a month ago because a deploy found it
--
-- The three kinds:
--
--   instalment_overdue  an instalment of the booking's plan that
--                       app.payment_plan_standing() says is overdue, the one
--                       definition of overdue (ADR 0059)
--   leave_decided       a leave request approved or declined (ADR 0064 and
--                       RANZ-97): the answer, not the reason, which is the
--                       Resident's and the desk's (KVKK)
--   absence             a night on which the latest mark is absent and no leave
--                       covers it: the same word the roll call itself uses
create function app.guardian_alert_candidates(target_organization uuid default null)
returns table (
  kind text,
  subject_id text,
  organization_id uuid,
  property_id uuid,
  stay_id uuid,
  organization_name text,
  locale text,
  resident_name text,
  guardian_name text,
  guardian_phone text,
  guardian_email text,
  amount_minor bigint,
  currency text,
  due_on date,
  leave_status text,
  from_night date,
  to_night date,
  night date
)
language sql
stable
security definer
set search_path = ''
as $$
  with guardian as (
    select stay.id as stay_id, stay.organization_id, stay.property_id,
           stay.reservation_id, stay.status as stay_status,
           organization.name as organization_name,
           organization.default_locale as locale,
           guest.full_name as resident_name,
           particulars.guardian_name, particulars.guardian_phone,
           particulars.guardian_email
      from public.stays as stay
      join public.organizations as organization
        on organization.id = stay.organization_id
      join public.reservations as reservation
        on reservation.id = stay.reservation_id
      join public.guests as guest
        on guest.id = reservation.guest_id
       and guest.organization_id = stay.organization_id
      join public.guest_particulars as particulars
        on particulars.guest_id = guest.id
       and particulars.organization_id = stay.organization_id
     where stay.stay_type = 'resident'
       and stay.status in ('reserved', 'in_house')
       and particulars.guardian_alerts
       and (particulars.guardian_email is not null
            or particulars.guardian_phone is not null)
       and (target_organization is null
            or stay.organization_id = target_organization)
  )
  select 'instalment_overdue', standing.instalment_id::text,
         guardian.organization_id, guardian.property_id, guardian.stay_id,
         guardian.organization_name, guardian.locale, guardian.resident_name,
         guardian.guardian_name, guardian.guardian_phone, guardian.guardian_email,
         standing.outstanding_minor, standing.currency, standing.due_on,
         null::text, null::date, null::date, null::date
    from guardian
   cross join lateral app.payment_plan_standing(
          guardian.property_id, guardian.reservation_id) as standing
   where standing.reservation_id = guardian.reservation_id
     and standing.state = 'overdue'
     and app.capability_is_available(
           guardian.property_id, 'billing_folios', 'finance')
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = guardian.organization_id
          and message.idempotency_key like
              'guardian\_overdue\_v1:' || standing.instalment_id::text || ':%')

  union all

  select 'leave_decided', request.id::text,
         guardian.organization_id, guardian.property_id, guardian.stay_id,
         guardian.organization_name, guardian.locale, guardian.resident_name,
         guardian.guardian_name, guardian.guardian_phone, guardian.guardian_email,
         null::bigint, null::text, null::date,
         request.status, request.from_night, request.to_night, null::date
    from guardian
    join public.attendance_leave_requests as request
      on request.stay_id = guardian.stay_id
     and request.status in ('approved', 'declined')
     and request.decided_at > now() - interval '3 days'
   where app.capability_is_available(
           guardian.property_id, 'front_office', 'attendance')
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = guardian.organization_id
          and message.idempotency_key like
              'guardian\_leave\_v1:' || request.id::text || ':%')

  union all

  select 'absence', guardian.stay_id::text || ':' || latest.night::text,
         guardian.organization_id, guardian.property_id, guardian.stay_id,
         guardian.organization_name, guardian.locale, guardian.resident_name,
         guardian.guardian_name, guardian.guardian_phone, guardian.guardian_email,
         null::bigint, null::text, null::date,
         null::text, null::date, null::date, latest.night
    from guardian
    cross join lateral (
      select distinct on (mark.night) mark.night, mark.status
        from public.attendance_marks as mark
       where mark.stay_id = guardian.stay_id
         and mark.night >= app.property_today(guardian.property_id) - 3
       order by mark.night, mark.id desc
    ) as latest
   where guardian.stay_status = 'in_house'
     and latest.status = 'absent'
     and app.capability_is_available(
           guardian.property_id, 'front_office', 'attendance')
     and not exists (
       select 1 from public.attendance_leaves as leave
        where leave.stay_id = guardian.stay_id
          and leave.status <> 'cancelled'
          and latest.night between leave.from_night and leave.to_night)
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = guardian.organization_id
          and message.idempotency_key like
              'guardian\_absent\_v1:' || guardian.stay_id::text || ':'
              || latest.night::text || ':%')
$$;

comment on function app.guardian_alert_candidates(uuid) is
  'The one definition of which guardian is to be told what: an overdue instalment, a decided leave, an unexcused absence, each once. Granted to nobody; asked by the two worker functions (RANZ-112, ADR 0073).';

revoke execute on function app.guardian_alert_candidates(uuid) from public;
revoke execute on function app.guardian_alert_candidates(uuid) from ranza_app;
revoke execute on function app.guardian_alert_candidates(uuid) from ranza_auth;
revoke execute on function app.guardian_alert_candidates(uuid) from ranza_worker;

-- Which Organizations have somebody to write to: ids and nothing else, the
-- worker's alone, for the reason app.properties_with_instalments_due() is
-- (ADR 0018): the worker cannot scope itself to an Organization before it knows
-- which one has work.
create function app.organizations_with_guardian_alerts_due()
returns table (organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct due.organization_id from app.guardian_alert_candidates() as due
$$;

comment on function app.organizations_with_guardian_alerts_due() is
  'The Organizations with a guardian to be told something: ids only, and executable by ranza_worker alone (RANZ-112).';

revoke execute on function app.organizations_with_guardian_alerts_due() from public;
revoke execute on function app.organizations_with_guardian_alerts_due() from ranza_app;
revoke execute on function app.organizations_with_guardian_alerts_due() from ranza_auth;
grant execute on function app.organizations_with_guardian_alerts_due() to ranza_worker;

-- What the worker is to write, for the one Organization its transaction is
-- scoped to. The guardian's phone and email are in the row because the message
-- is addressed to them, and nowhere else: no request role can call this, and
-- no log line made from it names an address.
create function app.guardian_alerts_pending()
returns table (
  kind text,
  subject_id text,
  organization_id uuid,
  property_id uuid,
  stay_id uuid,
  organization_name text,
  locale text,
  resident_name text,
  guardian_name text,
  guardian_phone text,
  guardian_email text,
  amount_minor bigint,
  currency text,
  due_on date,
  leave_status text,
  from_night date,
  to_night date,
  night date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading what a guardian is to be told requires a worker context'
      using errcode = '42501';
  end if;

  return query
  select due.*
    from app.guardian_alert_candidates(acting_organization) as due
   order by due.kind, due.subject_id
   limit 200;
end;
$$;

comment on function app.guardian_alerts_pending() is
  'What the guardians of one Organization are to be told, with the contact to tell them at. Inside the worker''s Organization context; executable by ranza_worker alone (RANZ-112, ADR 0073).';

revoke execute on function app.guardian_alerts_pending() from public;
revoke execute on function app.guardian_alerts_pending() from ranza_app;
revoke execute on function app.guardian_alerts_pending() from ranza_auth;
grant execute on function app.guardian_alerts_pending() to ranza_worker;

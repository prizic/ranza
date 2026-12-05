-- What stops a notification reaching somebody it should not, and what lets an
-- operator put right one that did not arrive (NT-DEF-06, NT-DEF-07, NT-DEF-08,
-- NT-DEF-13, ADR 0087).
--
-- Owned by packages/platform/notifications, so it knows nothing of what a
-- message is about, exactly as 20260916016000 does not. No Prisma-generated
-- section: that migration's rule stands, and prisma/schema.prisma models nothing
-- in this schema.
--
--   1. A recipient who hard-bounced, complained, or unsubscribed is never sent
--      to again, and a message to one says so rather than failing quietly.
--   2. An Organization has a ceiling on how much it can send in an hour and a
--      day, so one that loops cannot spend the shared provider quota of every
--      other.
--   3. A message that gave up is put back by a person who may, with the reason
--      recorded, never by changing its history.
--   4. A body that carried a link that works as a credential does not outlive
--      the link.

-- ---------------------------------------------------------------------------
-- The messages table learns two things
-- ---------------------------------------------------------------------------

-- suppressed  not sent, and never will be: the address is one the provider (or
--             the person) told us not to write to. Final, and distinct from
--             dead_letter because nothing was attempted and nothing failed: it
--             must not be retried and must not read as an outage.
alter table notifications.messages
  drop constraint messages_status_check,
  add constraint messages_status_check
    check (status in ('queued', 'sending', 'sent', 'failed', 'dead_letter', 'suppressed')),
  add column body_redacted_at timestamptz;

comment on column notifications.messages.body_redacted_at is
  'When the body, which carried a link that works as a credential, was blanked because the link had lapsed. A redacted message is never sent and never retried.';

-- The provider's own id is how an event that names no Organization is traced
-- back to the message it is about.
create index messages_provider_message_idx
  on notifications.messages (provider_message_id)
  where provider_message_id is not null;

-- What the rate ceiling counts, without reading the whole queue.
create index messages_sent_recently_idx
  on notifications.messages (sent_at)
  where status = 'sent';

-- What the redaction sweep finds, and nothing else.
create index messages_credential_redaction_idx
  on notifications.messages (created_at)
  where body_redacted_at is null
    and template_key in
      ('portal_invitation', 'staff_invitation', 'owner_invitation', 'password_reset');

grant select (body_redacted_at) on notifications.messages to ranza_app;

-- ---------------------------------------------------------------------------
-- Suppressions
-- ---------------------------------------------------------------------------

-- One spelling of an address, so a bounce for `A@x.com` suppresses `a@x.com`.
-- An email is case-insensitive in practice; a number is its digits and a plus.
create function notifications.normalize_recipient(wanted_channel text, wanted_recipient text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case wanted_channel
    when 'sms' then pg_catalog.regexp_replace(pg_catalog.btrim(wanted_recipient), '[^0-9+]', '', 'g')
    else pg_catalog.lower(pg_catalog.btrim(wanted_recipient))
  end
$$;

create table notifications.suppressions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  channel text not null check (channel in ('email', 'sms')),
  recipient_normalized text not null
    check (btrim(recipient_normalized) <> '' and length(recipient_normalized) <= 320),
  -- hard_bounce      the mailbox does not exist or the address is refused for good
  -- spam_complaint   the person marked it as spam
  -- unsubscribed     the person asked not to be written to
  reason text not null
    check (reason in ('hard_bounce', 'spam_complaint', 'unsubscribed')),
  -- The provider's event, so a delivery the provider sends twice is one row.
  provider_event_id text
    check (provider_event_id is null or length(provider_event_id) <= 200),
  created_at timestamptz not null default now(),

  constraint suppressions_one_per_recipient
    unique (organization_id, channel, recipient_normalized)
);

create unique index suppressions_provider_event_key
  on notifications.suppressions (provider_event_id)
  where provider_event_id is not null;

comment on table notifications.suppressions is
  'Addresses an Organization must not write to again, and why. Append-only: lifting one is a decision a person makes and a later change gives them a way to (ADR 0087).';

create trigger suppressions_append_only
  before update or delete or truncate on notifications.suppressions
  for each statement
  execute function notifications.forbid_rewrite();

alter table notifications.suppressions enable row level security;
alter table notifications.suppressions force row level security;

-- Read by whoever reads delivery (the Integrations screen), and written by the
-- worker through record_suppression() alone.
create policy suppressions_read_with_integrations
  on notifications.suppressions for select
  to ranza_app
  using (
    app.has_organization_permission(organization_id, 'integrations.view')
    or app.has_organization_permission(organization_id, 'integrations.manage')
  );

revoke all on notifications.suppressions from public, ranza_app, ranza_auth, ranza_worker;
grant select on notifications.suppressions to ranza_app;

-- Records a provider's report that an address is not to be written to again.
--
-- The provider's event names the message it is about and no Organization, and
-- the worker has no Organization context here because nobody opened one: the
-- webhook is a provider's call. So the Organization, the channel and the address
-- are read from the message the provider's id names, never from what the event
-- claims. An event naming a message that is not ours suppresses nothing, which
-- is also what keeps a leaked signing secret from being a way to silence an
-- address we never wrote to.
--
-- Returns whether a suppression was newly recorded. The same event twice, or a
-- second reason for an address already suppressed, records nothing and is not
-- an error: the first reason stands.
create function notifications.record_suppression(
  target_provider_message_id text,
  suppression_reason text,
  target_provider_event_id text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  sent record;
  written integer;
begin
  if suppression_reason not in ('hard_bounce', 'spam_complaint', 'unsubscribed') then
    raise exception 'a suppression is a hard bounce, a complaint or an unsubscribe, not %', suppression_reason
      using errcode = '22023';
  end if;
  if target_provider_message_id is null
     or pg_catalog.btrim(target_provider_message_id) = ''
     or pg_catalog.length(target_provider_message_id) > 200 then
    raise exception 'a suppression names the provider''s message'
      using errcode = '22023';
  end if;

  select message.organization_id, message.channel, message.recipient
    into sent
    from notifications.messages as message
   where message.provider_message_id = target_provider_message_id
     and message.channel in ('email', 'sms')
   order by message.created_at
   limit 1;

  if not found then
    return false;
  end if;

  insert into notifications.suppressions
    (organization_id, channel, recipient_normalized, reason, provider_event_id)
  values
    (sent.organization_id, sent.channel,
     notifications.normalize_recipient(sent.channel, sent.recipient),
     suppression_reason,
     nullif(pg_catalog.left(target_provider_event_id, 200), ''))
  on conflict do nothing;

  get diagnostics written = row_count;
  return written = 1;
end;
$$;

comment on function notifications.record_suppression(text, text, text) is
  'Suppresses the address a provider''s message went to, read from our own record of it. Idempotent on the event and on the address. Executable by ranza_worker alone (NT-DEF-08, ADR 0087).';

revoke execute on function notifications.record_suppression(text, text, text) from public;
revoke execute on function notifications.record_suppression(text, text, text) from ranza_app, ranza_auth;
grant execute on function notifications.record_suppression(text, text, text) to ranza_worker;

revoke execute on function notifications.normalize_recipient(text, text) from public;

-- ---------------------------------------------------------------------------
-- A ceiling on what one Organization may send
-- ---------------------------------------------------------------------------

-- A row overrides the defaults below for one Organization; no row means the
-- defaults. Nothing here is writable by a request role: a ceiling a tenant could
-- raise is not a ceiling, so it is set by whoever operates the platform, and a
-- screen for that is a later change (deferred).
create table notifications.org_rate_limits (
  organization_id uuid primary key,
  hourly_cap integer not null check (hourly_cap between 1 and 100000),
  daily_cap integer not null check (daily_cap between 1 and 1000000),
  updated_at timestamptz not null default now(),
  constraint org_rate_limits_day_covers_hour check (daily_cap >= hourly_cap)
);

comment on table notifications.org_rate_limits is
  'Overrides of the default sending ceiling, per Organization: 1,000 messages in an hour and 5,000 in a day when there is no row (NT-DEF-07, ADR 0087).';

alter table notifications.org_rate_limits enable row level security;
alter table notifications.org_rate_limits force row level security;
revoke all on notifications.org_rate_limits from public, ranza_app, ranza_auth, ranza_worker;

-- The Organizations at or over their ceiling right now. Counted from what was
-- actually sent, so a message that failed does not spend the allowance and one
-- that was sent does, however it was queued. Asked by due_messages() alone.
create function notifications.capped_organizations()
returns table (organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select message.organization_id,
           pg_catalog.count(*) filter (
             where message.sent_at > pg_catalog.now() - interval '1 hour') as last_hour,
           pg_catalog.count(*) as last_day
      from notifications.messages as message
     where message.status = 'sent'
       and message.sent_at > pg_catalog.now() - interval '1 day'
     group by message.organization_id
  )
  select recent.organization_id
    from recent
    left join notifications.org_rate_limits as limits
      on limits.organization_id = recent.organization_id
   where recent.last_hour >= coalesce(limits.hourly_cap, 1000)
      or recent.last_day >= coalesce(limits.daily_cap, 5000)
$$;

revoke execute on function notifications.capped_organizations() from public;
revoke execute on function notifications.capped_organizations() from ranza_app, ranza_auth, ranza_worker;

-- What is due, leaving out an Organization at its ceiling. Left out here and not
-- deferred at the claim: an Organization with a hundred thousand messages
-- queued and no allowance would otherwise fill every batch of fifty with rows
-- that cannot be sent, and starve everybody behind them. Its messages stay
-- queued, spend no attempt, and are due again as soon as the hour or the day
-- moves on.
create or replace function notifications.due_messages(
  batch_size integer,
  wanted_channels text[]
)
returns table (message_id uuid, organization_id uuid, channel text)
language sql
stable
security definer
set search_path = ''
as $$
  select message.id, message.organization_id, message.channel
    from notifications.messages as message
   where message.status in ('queued', 'failed', 'sending')
     and message.channel = any (wanted_channels)
     and message.next_attempt_at <= now()
     and (message.claimed_until is null or message.claimed_until < now())
     and message.organization_id not in (
           select capped.organization_id
             from notifications.capped_organizations() as capped)
   order by message.next_attempt_at, message.created_at
   limit least(greatest(batch_size, 1), 50)
$$;

-- ---------------------------------------------------------------------------
-- A claim refuses an address that is suppressed, and spends no attempt
-- ---------------------------------------------------------------------------

-- The same function as 20260916016000 with one clause added, after the lease
-- of a dead worker has been accounted for and before an attempt is spent: a
-- message to a suppressed recipient becomes `suppressed`, says why, and is never
-- offered to the provider.
create or replace function notifications.claim_message(target_message_id uuid)
returns table (
  channel text,
  recipient text,
  locale text,
  template_key text,
  subject text,
  body_text text,
  body_html text,
  idempotency_key text,
  attempt integer,
  max_attempts integer,
  lease_id uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  due record;
  held_reason text;
begin
  if acting_organization is null then
    raise exception 'claiming a message requires a worker context'
      using errcode = '42501';
  end if;

  select message.id, message.status, message.attempts, message.max_attempts,
         message.channel as message_channel,
         message.recipient as message_recipient
    into due
    from notifications.messages as message
   where message.id = target_message_id
     and message.organization_id = acting_organization
     and message.status in ('queued', 'failed', 'sending')
     and message.next_attempt_at <= now()
     and (message.claimed_until is null or message.claimed_until < now())
     for update skip locked;

  if not found then
    return;
  end if;

  if due.status = 'sending' then
    insert into notifications.delivery_attempts
      (message_id, organization_id, attempt_number, outcome,
       provider_status, error_summary)
    values
      (due.id, acting_organization, due.attempts,
       case when due.attempts >= due.max_attempts then 'permanent' else 'retryable' end,
       'lease_expired', 'the worker did not report an outcome before its lease ended')
    on conflict (message_id, attempt_number) do nothing;
  end if;

  select suppression.reason
    into held_reason
    from notifications.suppressions as suppression
   where suppression.organization_id = acting_organization
     and suppression.channel = due.message_channel
     and suppression.recipient_normalized =
         notifications.normalize_recipient(due.message_channel, due.message_recipient);

  if found then
    update notifications.messages
       set status = 'suppressed',
           claimed_until = null,
           lease_id = null,
           last_error = 'not sent: the recipient is suppressed (' || held_reason || ')',
           updated_at = now()
     where id = due.id;
    return;
  end if;

  if due.attempts >= due.max_attempts then
    update notifications.messages
       set status = 'dead_letter',
           claimed_until = null,
           lease_id = null,
           last_error = 'the last attempt ended without an outcome',
           updated_at = now()
     where id = due.id;
    return;
  end if;

  return query
  update notifications.messages as leased
     set status = 'sending',
         attempts = leased.attempts + 1,
         claimed_until = now() + interval '5 minutes',
         lease_id = gen_random_uuid(),
         updated_at = now()
   where leased.id = due.id
  returning leased.channel, leased.recipient, leased.locale,
            leased.template_key, leased.subject, leased.body_text,
            leased.body_html, leased.idempotency_key, leased.attempts,
            leased.max_attempts, leased.lease_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Putting a dead letter back
-- ---------------------------------------------------------------------------

-- A message that gave up is put back in the queue by somebody who manages the
-- Organization's integrations, and the act is recorded. Its history is not
-- touched: delivery_attempts is append-only and keyed on the attempt number, so
-- the attempts are not reset (a reset would make the next outcome unrecordable
-- and the message would be sent again until it dead-lettered); three more are
-- granted instead, up to the ceiling of twenty the table allows.
--
-- The answer is a word and never a body: whether it worked, or why it did not.
--   requeued          back in the queue, due now
--   not_found         no such message in that Organization
--   not_dead_letter   it has not given up; there is nothing to put back
--   suppressed        the recipient is one we must not write to
--   redacted          its body carried a link that has since lapsed and was
--                     blanked; there is nothing to send
--   exhausted         it has spent every attempt the table allows
create function notifications.retry_dead_letter(
  target_organization_id uuid,
  target_message_id uuid
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor uuid := app.current_user_id();
  held record;
begin
  if actor is null
     or target_organization_id is null
     or target_organization_id not in (select app.accessible_organization_ids())
     or not app.has_organization_permission(target_organization_id, 'integrations.manage') then
    raise exception 'putting a message back requires managing this Organization''s integrations'
      using errcode = '42501';
  end if;

  select message.id, message.status, message.attempts, message.template_key,
         message.channel, message.body_redacted_at
    into held
    from notifications.messages as message
   where message.id = target_message_id
     and message.organization_id = target_organization_id
     for update;

  if not found then
    return 'not_found';
  end if;
  if held.status = 'suppressed' then
    return 'suppressed';
  end if;
  if held.status <> 'dead_letter' then
    return 'not_dead_letter';
  end if;
  if held.body_redacted_at is not null then
    return 'redacted';
  end if;
  if held.attempts >= 20 then
    return 'exhausted';
  end if;

  update notifications.messages
     set status = 'queued',
         max_attempts = least(20, held.attempts + 3),
         next_attempt_at = now(),
         claimed_until = null,
         lease_id = null,
         updated_at = now()
   where id = held.id;

  -- Who, what and when; never the recipient or the body.
  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values
    (target_organization_id, actor, 'notification.retried',
     'notification_message', held.id, 'put back in the queue from the delivery list',
     pg_catalog.jsonb_build_object(
       'templateKey', held.template_key, 'channel', held.channel,
       'attempts', held.attempts));

  return 'requeued';
end;
$$;

comment on function notifications.retry_dead_letter(uuid, uuid) is
  'Puts a dead-lettered message back in the queue, due now, with three more attempts. Needs integrations.manage in the Organization and records who did it. Answers with a word, never a body (NT-DEF-06, ADR 0087).';

revoke execute on function notifications.retry_dead_letter(uuid, uuid) from public;
revoke execute on function notifications.retry_dead_letter(uuid, uuid) from ranza_auth, ranza_worker;
grant execute on function notifications.retry_dead_letter(uuid, uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- A credential does not outlive its link
-- ---------------------------------------------------------------------------

-- An invitation's or a reset's body carries a link that works as a credential
-- until it lapses (an invitation lives at most fourteen days), and a delivered
-- message is kept for ever as evidence. Thirty days after one was queued the link
-- is dead, so the body is blanked and the row, the recipient and the history
-- stay. A message that never left in that time is given up on first, so it is
-- not left holding a link in the queue, and a redacted body is never sent: only
-- messages that are finished are redacted, and a retry refuses one.
--
-- Cross-Organization and parameterless, like due_messages(): it is a sweep, not
-- a read of anybody's mail. Returns how many bodies it blanked.
create function notifications.redact_expired_credentials()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  blanked integer;
begin
  update notifications.messages
     set status = 'dead_letter',
         claimed_until = null,
         lease_id = null,
         last_error = 'expired before it could be delivered',
         updated_at = now()
   where status in ('queued', 'failed')
     and body_redacted_at is null
     and template_key in
           ('portal_invitation', 'staff_invitation', 'owner_invitation', 'password_reset')
     and created_at < now() - interval '30 days';

  update notifications.messages
     set body_text = '[redacted]',
         body_html = null,
         body_redacted_at = now(),
         updated_at = now()
   where status in ('sent', 'dead_letter', 'suppressed')
     and body_redacted_at is null
     and template_key in
           ('portal_invitation', 'staff_invitation', 'owner_invitation', 'password_reset')
     and created_at < now() - interval '30 days';

  get diagnostics blanked = row_count;
  return blanked;
end;
$$;

comment on function notifications.redact_expired_credentials() is
  'Blanks the body of finished invitation and reset messages thirty days after they were queued, once their link has lapsed. Executable by ranza_worker alone (NT-DEF-13, ADR 0087).';

revoke execute on function notifications.redact_expired_credentials() from public;
revoke execute on function notifications.redact_expired_credentials() from ranza_app, ranza_auth;
grant execute on function notifications.redact_expired_credentials() to ranza_worker;

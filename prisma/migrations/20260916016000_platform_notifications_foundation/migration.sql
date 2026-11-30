-- platform/notifications — a message that is owed to somebody, and the record of
-- trying to deliver it (ADR 0069).
--
-- ON THE NUMBER. 016000 to 016400 belong to the notifications lane.
--
-- Owned by packages/platform/notifications (ADR 0008), and reusable, so it knows
-- nothing about what it carries: a template key is a lower-case token the
-- sender chooses, a body is already-rendered text, a recipient is an address or
-- a number, and organization_id is an opaque scope this module never learns the
-- meaning of. Exactly like audit.records and outbox.events, and for the same
-- reason — blueprint 9.8 forbids a platform module from naming what a host is
-- made of.
--
-- Why a table and not a call out of the request: there is no arrangement of
-- two systems that makes "the invitation was made" and "the email was sent"
-- atomic. A request that sends mail inline either holds a transaction open
-- across a provider's slowest answer or commits and then loses the message in a
-- crash with nothing saying it was owed. A row written by the transaction that
-- made the invitation is the one arrangement where the two cannot disagree
-- (ADR 0017); the worker sends it afterwards, at least once.
--
-- What does NOT come through here: a password reset. Better Auth issues it
-- before any Organization is known (ADR 0005), so it has no organization_id to
-- scope a row by and no Staff Member to enqueue it. That email is sent by the
-- auth module through an injected transport and never touches this schema.
--
-- The shape of the access is ADR 0027's, and it is the strict one: the worker
-- holds NO grant on either table. It finds what is due, claims one message,
-- and records the outcome, each through a SECURITY DEFINER function that names
-- app.worker_organization_id() first — so the worker can send mail and cannot
-- read, edit, or even enumerate anything beyond the one message it holds the
-- lease on. A request reaches its own Organization's messages through two
-- column-limited grants and two policies.
--
-- No Prisma-generated section. A module that owns a schema reaches it with raw
-- SQL through its injected client, so prisma/schema.prisma models none of this.

create schema notifications;

comment on schema notifications is
  'Owned by packages/platform/notifications. Messages written inside a business transaction, delivered afterwards at least once.';

-- ---------------------------------------------------------------------------
-- The queue
-- ---------------------------------------------------------------------------

create table notifications.messages (
  id uuid primary key default gen_random_uuid(),

  -- Opaque tenancy scope, with no foreign key, exactly as outbox.events has
  -- none. A reusable module cannot reference a host's table without learning
  -- what that table means.
  organization_id uuid not null,

  channel text not null
    check (channel in ('email', 'sms', 'in_app')),

  -- An address, a telephone number, or for an in-app message the id of whoever
  -- will see it. Not validated beyond shape here: whether it is deliverable is
  -- the provider's answer, and a regular expression for an email address is a
  -- thing that has never once been right.
  recipient text not null
    check (btrim(recipient) <> '' and length(recipient) <= 320),

  locale text not null
    check (locale in ('tr', 'en', 'ar')),

  -- Which template produced the body, kept so a failure can be grouped by what
  -- it was trying to say. The module never reads it for meaning.
  template_key text not null
    check (template_key ~ '^[a-z][a-z0-9_]*$' and length(template_key) <= 80),

  -- Empty for a channel with no subject (sms).
  subject text not null default ''
    check (length(subject) <= 998),

  -- Rendered by the sender, in full, before it is queued. The worker sends what
  -- is here and renders nothing: a template that changed between queueing and
  -- sending would send words nobody approved.
  body_text text not null
    check (btrim(body_text) <> '' and length(body_text) <= 100000),
  body_html text
    check (body_html is null or length(body_html) <= 200000),

  -- The sender's name for this message, so that asking twice enqueues once. It
  -- is a name and never a secret: a request can read it back.
  idempotency_key text not null
    check (btrim(idempotency_key) <> '' and length(idempotency_key) <= 200),

  -- queued       waiting for its first attempt
  -- sending      leased by a worker; the lease expiring is how a crash is found
  -- sent         the provider accepted it. Final
  -- failed       an attempt failed and another is scheduled
  -- dead_letter  gave up. Final, and never deleted: it is the only evidence
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'dead_letter')),

  -- Counted when the attempt STARTS, at the claim, so a worker that dies
  -- mid-send still spends one. A message that crashes the process cannot then
  -- be retried for ever.
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 6
    check (max_attempts between 1 and 20),

  -- When a worker may next try. Moves forward on failure; that is the backoff.
  next_attempt_at timestamptz not null default now(),

  -- A lease, not a lock: holding a row lock across a provider's slowest answer
  -- would pin a connection while appearing idle.
  claimed_until timestamptz,
  lease_id uuid,

  provider_message_id text,
  -- A summary the worker wrote: a code and a status, never a provider's body.
  last_error text check (last_error is null or length(last_error) <= 500),

  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Zero duplicate sends. The sender names the message; naming it twice is one
  -- row.
  constraint messages_one_per_key unique (organization_id, idempotency_key),

  -- The target of the attempts' composite key, so an attempt cannot name a
  -- message of another Organization.
  constraint messages_id_organization_key unique (id, organization_id),

  constraint messages_sent_has_a_time
    check ((status = 'sent') = (sent_at is not null)),
  constraint messages_lease_is_sending
    check ((status = 'sending') = (lease_id is not null)),
  constraint messages_within_max_attempts
    check (attempts <= max_attempts)
);

-- Partial on exactly the predicate the worker finds work with, so a queue with a
-- million delivered rows costs the same to poll as an empty one.
create index messages_due_idx
  on notifications.messages (next_attempt_at, created_at)
  where status in ('queued', 'failed', 'sending');

create index messages_scope_idx
  on notifications.messages (organization_id, created_at desc);

comment on table notifications.messages is
  'Written by the transaction that made the thing worth telling somebody about. Sent afterwards by the worker, at least once (ADR 0069).';
comment on column notifications.messages.body_text is
  'May carry a link that works as a credential. No request role holds a column grant on it, and the worker reads it only for the one message it has leased.';
comment on column notifications.messages.idempotency_key is
  'Names the message so asking twice enqueues once. Readable by a request, so never a secret.';

-- Every attempt, in order, and none of them ever changed. messages holds the
-- latest state; this is the history of how it got there, which is what a
-- support question ("did it go out, and when did we give up?") is answered from.
create table notifications.delivery_attempts (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  organization_id uuid not null,
  attempt_number integer not null check (attempt_number >= 1),

  -- sent       the provider accepted it
  -- retryable  it did not arrive and trying again may help
  -- permanent  it did not arrive and trying again cannot help
  outcome text not null check (outcome in ('sent', 'retryable', 'permanent')),

  -- The provider's own status as text ("202", "timeout"), never its body.
  provider_status text check (provider_status is null or length(provider_status) <= 80),
  error_summary text check (error_summary is null or length(error_summary) <= 500),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  attempted_at timestamptz not null default now(),

  constraint delivery_attempts_one_per_number unique (message_id, attempt_number),
  constraint delivery_attempts_message_fkey
    foreign key (message_id, organization_id)
    references notifications.messages (id, organization_id) on delete restrict,
  constraint delivery_attempts_failure_is_named
    check (outcome = 'sent' or error_summary is not null)
);

comment on table notifications.delivery_attempts is
  'Append-only. One row per attempt, so a message that was retried five times shows five rows rather than the last of them.';

-- ---------------------------------------------------------------------------
-- History is not rewritten
-- ---------------------------------------------------------------------------

-- A trigger, not only a missing grant: the grant stops a role, the trigger stops
-- everybody, including the owner that a migration runs as. Statement-level so a
-- TRUNCATE is stopped by the same function. The same arrangement as
-- audit.records (20260916000700).
create function notifications.forbid_rewrite()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger delivery_attempts_append_only
  before update or delete or truncate on notifications.delivery_attempts
  for each statement
  execute function notifications.forbid_rewrite();

-- A message is updated as it moves through its states and is never removed: a
-- dead letter is the only evidence of what went wrong.
create function notifications.forbid_removal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception 'notifications.messages are never removed'
    using errcode = '42501';
end;
$$;

create trigger messages_never_removed
  before delete or truncate on notifications.messages
  for each statement
  execute function notifications.forbid_removal();

-- ---------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------

alter table notifications.messages enable row level security;
alter table notifications.messages force row level security;
alter table notifications.delivery_attempts enable row level security;
alter table notifications.delivery_attempts force row level security;

-- A request enqueues into an Organization it belongs to. As with the outbox,
-- any member may: the Staff Member who makes an invitation is not the one who
-- holds a mail permission, and the sender's own command already asked whether
-- they may invite. What this policy refuses is another Organization's scope.
create policy messages_enqueue_own_organization
  on notifications.messages for insert
  to ranza_app
  with check (organization_id in (select app.accessible_organization_ids()));

-- Reading the state of delivery is what the Integrations screen is for, so it
-- is asked the question that screen is asked (ADR 0045): integrations.view or
-- integrations.manage, in that Organization. No new permission, because a key
-- that no role holds yet is a screen nobody can open.
create policy messages_read_with_integrations
  on notifications.messages for select
  to ranza_app
  using (
    app.has_organization_permission(organization_id, 'integrations.view')
    or app.has_organization_permission(organization_id, 'integrations.manage')
  );

create policy delivery_attempts_read_with_integrations
  on notifications.delivery_attempts for select
  to ranza_app
  using (
    app.has_organization_permission(organization_id, 'integrations.view')
    or app.has_organization_permission(organization_id, 'integrations.manage')
  );

-- There is deliberately no UPDATE or DELETE policy for any role, and no policy
-- at all for ranza_worker: it reaches these tables only through the functions
-- below.

grant usage on schema notifications to ranza_app;
revoke all on notifications.messages from public, ranza_app;
revoke all on notifications.delivery_attempts from public, ranza_app;

-- A policy bounds rows; a grant bounds columns (ADR 0012, amended). A request
-- may name the message and nothing about its state: status, attempts and the
-- lease take their defaults, so a request cannot enqueue a message that is
-- already "sent", and cannot give itself more attempts.
grant insert (
  organization_id, channel, recipient, locale, template_key,
  subject, body_text, body_html, idempotency_key
) on notifications.messages to ranza_app;

-- The bodies are not here. An invitation's body carries a link that works as a
-- credential, and a Staff Member who can see which messages failed has no need
-- of it. provider_message_id and the lease are the worker's.
-- idempotency_key is: `on conflict` has to be able to read the key it is
-- conflicting on.
grant select (
  id, organization_id, channel, recipient, locale, template_key,
  idempotency_key, status, attempts, max_attempts, next_attempt_at,
  last_error, sent_at, created_at, updated_at
) on notifications.messages to ranza_app;
grant select on notifications.delivery_attempts to ranza_app;

-- Stated rather than assumed: the credential role and the worker hold nothing
-- on these tables.
revoke all on schema notifications from ranza_auth;
revoke all on notifications.messages from ranza_worker, ranza_auth;
revoke all on notifications.delivery_attempts from ranza_worker, ranza_auth;
grant usage on schema notifications to ranza_worker;

-- ---------------------------------------------------------------------------
-- What the worker may do
-- ---------------------------------------------------------------------------

-- Which messages are due, across every Organization, as ids and nothing else.
-- The one cross-Organization read, and the same chicken-and-egg ADR 0018
-- documents: a worker has to find out which Organization has work before it can
-- scope itself to one. Narrowed to what that needs — two uuids and a channel, a
-- bounded batch, and only the channels the caller has a way to send, so a channel whose
-- provider is down is not claimed and spent against.
create function notifications.due_messages(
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
   order by message.next_attempt_at, message.created_at
   limit least(greatest(batch_size, 1), 50)
$$;

comment on function notifications.due_messages(integer, text[]) is
  'Ids of the messages a worker may try now, across every Organization. Ids only: reading a message needs a worker context and a lease.';

-- Takes one message, under the worker's Organization context, and returns what
-- is needed to send it.
--
-- A message found in `sending` with its lease expired is one whose worker died.
-- That attempt is recorded here, as the retryable failure it was, so the history
-- has no gap; and a message that has spent its last attempt that way is
-- dead-lettered rather than claimed again.
create function notifications.claim_message(target_message_id uuid)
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
begin
  if acting_organization is null then
    raise exception 'claiming a message requires a worker context'
      using errcode = '42501';
  end if;

  select message.id, message.status, message.attempts, message.max_attempts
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

-- Records what happened to the attempt a lease was given for, and decides what
-- the message becomes. It can only be called with the lease that claim_message
-- handed out, so a worker whose lease ended while its request was in flight
-- cannot overwrite what the next worker did.
--
-- The backoff is computed by the caller and bounded here: the database does not
-- know what a provider's rate limit looks like, and does not need to — it needs
-- to refuse a delay of a century.
create function notifications.record_attempt(
  target_message_id uuid,
  target_lease_id uuid,
  attempt_outcome text,
  provider_status text,
  provider_message text,
  failure_summary text,
  duration_milliseconds integer,
  retry_after_seconds integer
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
  current_message record;
  next_status text;
begin
  if acting_organization is null then
    raise exception 'recording an attempt requires a worker context'
      using errcode = '42501';
  end if;

  if attempt_outcome not in ('sent', 'retryable', 'permanent') then
    raise exception 'an attempt is sent, retryable or permanent, not %', attempt_outcome
      using errcode = '22023';
  end if;

  if attempt_outcome <> 'sent' and failure_summary is null then
    raise exception 'an attempt that did not arrive names why'
      using errcode = '22023';
  end if;

  if retry_after_seconds is not null
     and (retry_after_seconds < 0 or retry_after_seconds > 86400) then
    raise exception 'a retry is between now and a day away, not % seconds', retry_after_seconds
      using errcode = '22023';
  end if;

  select message.id, message.attempts, message.max_attempts
    into current_message
    from notifications.messages as message
   where message.id = target_message_id
     and message.organization_id = acting_organization
     and message.status = 'sending'
     and message.lease_id = target_lease_id
     for update;

  if not found then
    return null;
  end if;

  next_status := case
    when attempt_outcome = 'sent' then 'sent'
    when attempt_outcome = 'retryable'
         and current_message.attempts < current_message.max_attempts then 'failed'
    else 'dead_letter'
  end;

  insert into notifications.delivery_attempts
    (message_id, organization_id, attempt_number, outcome,
     provider_status, error_summary, duration_ms)
  values
    (current_message.id, acting_organization, current_message.attempts,
     attempt_outcome, left(provider_status, 80), left(failure_summary, 500),
     duration_milliseconds);

  update notifications.messages
     set status = next_status,
         claimed_until = null,
         lease_id = null,
         next_attempt_at = case
           when next_status = 'failed'
           then now() + make_interval(secs => coalesce(retry_after_seconds, 60))
           else next_attempt_at end,
         provider_message_id = case
           when next_status = 'sent' then left(provider_message, 200)
           else provider_message_id end,
         last_error = case
           when next_status = 'sent' then null
           else left(failure_summary, 500) end,
         sent_at = case when next_status = 'sent' then now() end,
         updated_at = now()
   where id = current_message.id;

  return next_status;
end;
$$;

-- EXECUTE is granted to PUBLIC by default, so without these revokes the whole
-- arrangement would be decorative: a request could ask what is due, or lease a
-- message and read its body.
revoke execute on function notifications.due_messages(integer, text[]) from public;
revoke execute on function notifications.claim_message(uuid) from public;
revoke execute on function notifications.record_attempt(
  uuid, uuid, text, text, text, text, integer, integer) from public;
revoke execute on function notifications.due_messages(integer, text[]) from ranza_app, ranza_auth;
revoke execute on function notifications.claim_message(uuid) from ranza_app, ranza_auth;
revoke execute on function notifications.record_attempt(
  uuid, uuid, text, text, text, text, integer, integer) from ranza_app, ranza_auth;

grant execute on function notifications.due_messages(integer, text[]) to ranza_worker;
grant execute on function notifications.claim_message(uuid) to ranza_worker;
grant execute on function notifications.record_attempt(
  uuid, uuid, text, text, text, text, integer, integer) to ranza_worker;

-- The trigger functions are invoked by the table, not called.
revoke execute on function notifications.forbid_rewrite() from public;
revoke execute on function notifications.forbid_removal() from public;

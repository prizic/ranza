-- The audited support actions (ADR 0070): finding a person, resetting their
-- second factor, and putting a dead-lettered event back in the queue.
--
-- THE GAP THIS CLOSES. ADR 0010 says losing both the authenticator and the
-- backup codes "therefore needs an operator-assisted reset, and there is no
-- such path yet", and that until there is one a locked-out account is recovered
-- by a database operation. reset_user_mfa is that path: it asks who is acting,
-- insists on a reason, removes the second factor, ends every session, and
-- writes an immutable record, in one transaction.
--
-- What it does NOT do, on purpose: it never returns, and the role that calls it
-- never holds a grant to read, a secret, a backup code, a password hash or a
-- session token. It deletes them; it does not look at them.
--
-- Who may reset whose:
--   * platform_admin and support_agent may reset a person's second factor;
--   * a person who is themselves an operator may be reset by a platform_admin
--     only — otherwise a support agent could strip the second factor from the
--     account that outranks them and then ask for the password;
--   * nobody may reset their own: the second factor exists to prove the person
--     is who the password says, and a session that can remove it has no use
--     for it.
--
-- Error codes are those of 20260916017000.

-- ---------------------------------------------------------------------------
-- Finding the person
-- ---------------------------------------------------------------------------

-- By exact address and not by search: a support screen that lists accounts
-- starting with "a" is an account directory. What it returns is what a support
-- agent needs to decide whether a reset is the right act — whether there is a
-- login, whether a second factor is on, whether the person is an operator — and
-- nothing that authenticates anybody.
create function control_plane.lookup_user_for_support(
  p_operator_user_id uuid,
  p_email text
)
returns table (
  user_id uuid,
  email text,
  status text,
  has_login boolean,
  two_factor_enabled boolean,
  is_operator boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  address text := lower(btrim(coalesce(p_email, '')));
begin
  perform control_plane.require_operator(
    p_operator_user_id, array['platform_admin', 'support_agent']);

  if position('@' in address) <= 1 then
    raise exception 'that is not an email address' using errcode = 'CP005';
  end if;

  return query
  select person.id,
         person.email,
         person.status,
         exists (
           select 1
             from public.auth_identities as identity
             join public.auth_user as account on account.id = identity.subject
            where identity.user_id = person.id),
         exists (
           select 1
             from public.auth_identities as identity
             join public.auth_user as account on account.id = identity.subject
            where identity.user_id = person.id
              and account."twoFactorEnabled"),
         exists (
           select 1 from control_plane.operators as operator
            where operator.user_id = person.id)
    from public.users as person
   where lower(person.email) = address;
end;
$$;

-- ---------------------------------------------------------------------------
-- Resetting a second factor
-- ---------------------------------------------------------------------------

create function control_plane.reset_user_mfa(
  p_operator_user_id uuid,
  p_target_user_id uuid,
  p_reason text,
  p_request_id text default null
)
returns table (user_id uuid, factors_removed integer, sessions_revoked integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  acting_role text;
  reason text;
  accounts text[];
  was_enabled boolean;
  factor_count integer;
  session_count integer;
begin
  acting_operator := control_plane.require_operator(
    p_operator_user_id, array['platform_admin', 'support_agent']);
  reason := control_plane.require_reason(p_reason);

  if p_target_user_id = p_operator_user_id then
    raise exception 'nobody resets their own second factor'
      using errcode = 'CP006';
  end if;

  select operator.role into acting_role
    from control_plane.operators as operator
   where operator.id = acting_operator;

  if exists (select 1 from control_plane.operators as operator
              where operator.user_id = p_target_user_id)
     and acting_role <> 'platform_admin' then
    raise exception 'only a platform_admin resets an operator''s second factor'
      using errcode = 'CP002';
  end if;

  if not exists (select 1 from public.users as person
                  where person.id = p_target_user_id) then
    raise exception 'no such person' using errcode = 'CP004';
  end if;

  select array_agg(account.id), coalesce(bool_or(account."twoFactorEnabled"), false)
    into accounts, was_enabled
    from public.auth_identities as identity
    join public.auth_user as account on account.id = identity.subject
   where identity.user_id = p_target_user_id;

  if accounts is null then
    raise exception 'that person has no login' using errcode = 'CP006';
  end if;

  select count(*) into factor_count
    from public.auth_two_factor as factor
   where factor."userId" = any (accounts);

  -- A half-finished enrolment leaves a secret with verified = false and
  -- twoFactorEnabled still false; resetting that is allowed, because it is what
  -- somebody who scanned the wrong code and closed the page needs. What is
  -- refused is a reset that would change nothing.
  if not was_enabled and factor_count = 0 then
    raise exception 'that person has no second factor to reset'
      using errcode = 'CP006';
  end if;

  delete from public.auth_two_factor as factor
   where factor."userId" = any (accounts);

  update public.auth_user as account
     set "twoFactorEnabled" = false,
         "updatedAt" = now()
   where account.id = any (accounts);

  with ended as (
    delete from public.auth_session as session
     where session."userId" = any (accounts)
    returning 1
  )
  select count(*)::integer into session_count from ended;

  perform control_plane.record_action(
    acting_operator, p_operator_user_id,
    'user.mfa_reset', 'user', p_target_user_id, null, reason,
    jsonb_build_object(
      'two_factor_enabled', was_enabled,
      'factors', factor_count,
      'sessions', session_count),
    jsonb_build_object(
      'two_factor_enabled', false,
      'factors', 0,
      'sessions', 0),
    p_request_id);

  return query select p_target_user_id, factor_count, session_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- The outbox's dead letters
-- ---------------------------------------------------------------------------

-- Owned by the outbox, called by the Control Plane. The statement is the one
-- packages/platform/outbox already runs for replayDeadLetter, and it lives here
-- beside the table it changes because blueprint 14 forbids one module updating
-- another's tables: control_plane asks, and the outbox's own function answers.
-- It returns what the event looked like BEFORE, because a replay overwrites
-- attempts, and the audit record is the only place that count then survives.
--
-- Not granted to anybody: it is called from replay_dead_letter below, which
-- runs as the owner.
create function outbox.replay_dead_letter(p_event_id uuid)
returns table (
  organization_id uuid,
  event_type text,
  attempts integer,
  last_error text,
  dead_at timestamptz
)
language sql
volatile
set search_path = ''
as $$
  with dead as (
    select event.id, event.organization_id, event.event_type, event.attempts,
           event.last_error, event.dead_at
      from outbox.events as event
     where event.id = p_event_id
       and event.dead_at is not null
       and event.published_at is null
       for update
  ), replayed as (
    update outbox.events as event
       set dead_at = null,
           attempts = 0,
           available_at = now(),
           claimed_until = null
      from dead
     where event.id = dead.id
    returning event.id
  )
  select dead.organization_id, dead.event_type, dead.attempts,
         left(dead.last_error, 500), dead.dead_at
    from dead
    join replayed on replayed.id = dead.id;
$$;

revoke execute on function outbox.replay_dead_letter(uuid) from public;

-- What the queue gave up on, with enough to decide: which Organization, what
-- kind of event, how often it was tried, what the last failure said (cut short,
-- because an error string is free text), and the shape of the payload — its
-- keys and size and not its values. The outbox says a payload carries ids and
-- facts and never personal data; a screen that printed it would depend on every
-- publisher having kept that promise.
create function control_plane.list_dead_letters(
  p_operator_user_id uuid,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  event_id uuid,
  organization_id uuid,
  organization_name text,
  event_type text,
  attempts integer,
  last_error text,
  occurred_at timestamptz,
  dead_at timestamptz,
  payload_keys text[],
  payload_bytes integer,
  total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform control_plane.require_operator(
    p_operator_user_id,
    array['platform_admin', 'support_agent', 'billing_admin', 'ops_readonly']);

  return query
  select event.id,
         event.organization_id,
         organization.name,
         event.event_type,
         event.attempts,
         left(event.last_error, 500),
         event.occurred_at,
         event.dead_at,
         case when jsonb_typeof(event.payload) = 'object'
              then array(select jsonb_object_keys(event.payload) order by 1)
              else '{}'::text[] end,
         octet_length(event.payload::text),
         count(*) over ()
    from outbox.events as event
    left join public.organizations as organization
      on organization.id = event.organization_id
   where event.dead_at is not null
     and event.published_at is null
   order by event.dead_at, event.id
   limit least(greatest(coalesce(p_limit, 25), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create function control_plane.replay_dead_letter(
  p_operator_user_id uuid,
  p_event_id uuid,
  p_reason text,
  p_request_id text default null
)
returns table (event_id uuid, organization_id uuid, event_type text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  reason text;
  before_replay record;
begin
  acting_operator := control_plane.require_operator(
    p_operator_user_id, array['platform_admin', 'support_agent']);
  reason := control_plane.require_reason(p_reason);

  select * into before_replay from outbox.replay_dead_letter(p_event_id);
  if not found then
    -- Not dead, already delivered, or not there: a replay of a delivered event
    -- would run its consumers a second time, and a live one is already scheduled.
    raise exception 'no such dead letter' using errcode = 'CP004';
  end if;

  perform control_plane.record_action(
    acting_operator, p_operator_user_id,
    'outbox.dead_letter_replayed', 'outbox_event', p_event_id,
    before_replay.organization_id, reason,
    jsonb_build_object(
      'event_type', before_replay.event_type,
      'attempts', before_replay.attempts,
      'last_error', before_replay.last_error,
      'dead_at', before_replay.dead_at),
    jsonb_build_object('attempts', 0, 'dead_at', null),
    p_request_id);

  return query
  select p_event_id, before_replay.organization_id, before_replay.event_type;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function control_plane.lookup_user_for_support(uuid, text) from public;
revoke execute on function control_plane.reset_user_mfa(uuid, uuid, text, text) from public;
revoke execute on function control_plane.list_dead_letters(uuid, integer, integer) from public;
revoke execute on function control_plane.replay_dead_letter(uuid, uuid, text, text) from public;

grant execute on function control_plane.lookup_user_for_support(uuid, text)
  to ranza_control_plane;
grant execute on function control_plane.reset_user_mfa(uuid, uuid, text, text)
  to ranza_control_plane;
grant execute on function control_plane.list_dead_letters(uuid, integer, integer)
  to ranza_control_plane;
grant execute on function control_plane.replay_dead_letter(uuid, uuid, text, text)
  to ranza_control_plane;

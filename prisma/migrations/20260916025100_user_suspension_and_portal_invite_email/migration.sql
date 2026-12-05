-- Two things a person can be refused, and what they are told (ADR 0088).
--
-- 1. A Portal link makes an account only for the Guest's own address
--    (OA-S2-17, the Portal half of OA-S2-03).
--
--    The invitation sign-up checked that a link was pending, not that the
--    address being registered was the Guest's, so whoever held a link could
--    register any address — and the page behind the link printed the Guest's
--    recorded address to anybody who opened it, which made binding the two
--    worthless. So the state function stops returning the address and says
--    only whether there is one, and a second function answers whether a given
--    address is the one on file. Neither ever returns the address itself.
--
-- 2. A platform administrator suspends or reactivates a person (OA-S1-24).
--
--    users.status already made a suspended person nobody to every policy
--    (OA-S1-15), but nothing could set it but a database operation, and the
--    person's sessions survived it. set_user_status is that operation, asked
--    for by name, audited, and ending the sessions in the same transaction.
--
-- Error codes are those of 20260916017000:
--   CP001 not an active operator, CP002 role may not, CP003 no reason,
--   CP004 no such person, CP005 not a status, CP006 not in a state for this.

-- ---------------------------------------------------------------------------
-- 1. The Portal link
-- ---------------------------------------------------------------------------

-- The return type changes, which create or replace cannot do. Nothing in the
-- database depends on it: the application and the pgTAP suites call it.
drop function app.portal_invitation_state(text);

-- What the page behind a link may say, as before, except the Guest's address:
-- whether one is on file is enough for the page to say "use the address you
-- gave the desk", and the address itself is the very thing a stranger holding
-- the link would need to register as the Guest.
create function app.portal_invitation_state(candidate_token_hash text)
returns table (
  state text,
  organization_name text,
  guest_name text,
  guest_email_on_file boolean,
  accepted_by uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when invitation.status = 'pending' and invitation.expires_at <= now()
             then 'expired'
           else invitation.status
         end,
         organization.name,
         guest.full_name,
         nullif(btrim(coalesce(guest.email, '')), '') is not null,
         invitation.accepted_by
    from public.guest_portal_invitations as invitation
    join public.guests as guest
      on guest.id = invitation.guest_id
     and guest.organization_id = invitation.organization_id
    join public.organizations as organization
      on organization.id = invitation.organization_id
   where invitation.token_hash = candidate_token_hash;
$$;

revoke execute on function app.portal_invitation_state(text) from public;
grant execute on function app.portal_invitation_state(text) to ranza_app;

-- Whether an address may be registered through this link: true when the link
-- is live and the Guest has no address on file, or the address is theirs,
-- compared trimmed and without regard to case. False for anything else,
-- including a link that is spent, withdrawn, expired or unknown, so the answer
-- says nothing about a link that cannot be used anyway.
--
-- Read without a session for the reason portal_invitation_state is: the
-- argument is the digest of a 256-bit token, and nobody can name a row they do
-- not hold. What it does let a holder learn is one yes or no per guess at the
-- Guest's address, and the sign-up route answers that before Better Auth, so
-- Better Auth's rate limit does not count those guesses. The exposure is
-- bounded by who holds the link, and is recorded in OA-S2-17.
create function app.portal_invitation_matches_email(
  candidate_token_hash text,
  candidate_email text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
             when nullif(btrim(coalesce(guest.email, '')), '') is null then true
             else lower(btrim(guest.email))
                  = lower(btrim(coalesce(candidate_email, '')))
           end
      from public.guest_portal_invitations as invitation
      join public.guests as guest
        on guest.id = invitation.guest_id
       and guest.organization_id = invitation.organization_id
     where invitation.token_hash = candidate_token_hash
       and invitation.status = 'pending'
       and invitation.expires_at > now()
  ), false);
$$;

revoke execute on function app.portal_invitation_matches_email(text, text) from public;
grant execute on function app.portal_invitation_matches_email(text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- 2. Suspending a person
-- ---------------------------------------------------------------------------

-- Who may: a platform_admin only. Suspension takes a person out of every
-- Organization at once, which is wider than anything an Organization's own
-- staff permissions reach, and is the Control Plane's because it is Prizic's.
--
-- What it refuses:
--   * one's own account (CP006): an administrator who suspends themselves has
--     locked the door they are standing in;
--   * an archived person (CP006): archiving is final and is not undone here;
--   * a change to the status the person already has (CP006), so the audit
--     trail never records an act that did nothing;
--   * leaving no active platform_admin (CP006). Serialised by an advisory lock
--     taken before anything is read, so two administrators suspending each
--     other at once cannot both succeed. Given the refusal of one's own
--     account and the caller being an active platform_admin when the lock is
--     held, this cannot fire today: it is kept because a later change to
--     either rule would otherwise widen this silently.
--
-- Suspending ends every session the person holds; reactivating ends none,
-- because they have none. Nothing else is touched: memberships, Stays and
-- operator rows stay as they were, so reactivating restores everything.
create function control_plane.set_user_status(
  p_operator_user_id uuid,
  p_target_user_id uuid,
  p_status text,
  p_reason text,
  p_request_id text default null
)
returns table (target_user_id uuid, new_status text, sessions_revoked integer)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  reason text;
  previous text;
  remaining_admins integer;
  session_count integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('control_plane.set_user_status'));

  acting_operator := control_plane.require_operator(
    p_operator_user_id, array['platform_admin']);
  reason := control_plane.require_reason(p_reason);

  if p_status is null or p_status not in ('active', 'suspended') then
    raise exception 'a status is active or suspended' using errcode = 'CP005';
  end if;

  if p_target_user_id = p_operator_user_id then
    raise exception 'nobody changes their own status' using errcode = 'CP006';
  end if;

  select person.status into previous
    from public.users as person
   where person.id = p_target_user_id
     for update;

  if previous is null then
    raise exception 'no such person' using errcode = 'CP004';
  end if;
  if previous = 'archived' then
    raise exception 'an archived person is not suspended or reactivated'
      using errcode = 'CP006';
  end if;
  if previous = p_status then
    raise exception 'that person is already %', p_status using errcode = 'CP006';
  end if;

  if p_status = 'suspended' then
    select count(*)::integer into remaining_admins
      from control_plane.operators as operator
      join public.users as person on person.id = operator.user_id
     where operator.role = 'platform_admin'
       and operator.status = 'active'
       and person.status = 'active'
       and operator.user_id <> p_target_user_id;
    if remaining_admins = 0 then
      raise exception 'that would leave no active platform administrator'
        using errcode = 'CP006';
    end if;
  end if;

  update public.users as person
     set status = p_status,
         updated_at = now()
   where person.id = p_target_user_id;

  if p_status = 'suspended' then
    -- auth_session."userId" is the provider's subject; auth_identities is the
    -- mapping, as in app.end_sessions_for and reset_user_mfa.
    with ended as (
      delete from public.auth_session as session
       using public.auth_identities as identity
       where identity.user_id = p_target_user_id
         and session."userId" = identity.subject
      returning 1
    )
    select count(*)::integer into session_count from ended;
  end if;

  perform control_plane.record_action(
    acting_operator, p_operator_user_id,
    case when p_status = 'suspended' then 'user.suspended' else 'user.reactivated' end,
    'user', p_target_user_id, null, reason,
    jsonb_build_object('status', previous),
    jsonb_build_object('status', p_status, 'sessions_revoked', session_count),
    p_request_id);

  return query select p_target_user_id, p_status, session_count;
end;
$$;

revoke execute on function control_plane.set_user_status(uuid, uuid, text, text, text) from public;
grant execute on function control_plane.set_user_status(uuid, uuid, text, text, text)
  to ranza_control_plane;

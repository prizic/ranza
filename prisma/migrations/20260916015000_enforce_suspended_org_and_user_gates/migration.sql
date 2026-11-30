-- A suspended person and a suspended Organization stop reaching tenant rows
-- (OA-S1-15, ADR 0067).
--
-- organizations.status and users.status have existed since the foundation and
-- nothing read either: marking a person or an Organization suspended changed
-- no answer anywhere. This gives each column a meaning, in the two places that
-- every tenant query already passes through, rather than in forty policies.
--
-- A person. app.set_request_context() is the only thing that publishes who is
-- asking, once per transaction, and every policy and every security-definer
-- write function reads that answer back through app.current_user_id(). Making
-- the setter publish nobody for a user who is not active denies all of them at
-- once. It is not done in current_user_id() itself: that function is called
-- per row from inside policies, is inlinable today, and would have to become a
-- security-definer read of public.users, whose own policy is written in terms
-- of current_user_id() — a recursion, and a per-row index probe in every scan.
--
-- An Organization. It is treated as a lapsed Subscription is (OA-S1-08): the
-- commercial gates deny, so every capability-gated read comes back empty and
-- every capability-gated write is refused, and Property reach stops, so the
-- policies that ask about a Property and nothing else deny too. What stays
-- readable is the Organization row, its memberships and its audit trail
-- (blueprint 3.5): suspension must not make history disappear, and the people
-- who run it still need to be told why they are locked out.
--
-- 'pending' operates, and that is a decision this migration makes for the
-- owner to confirm (a proposed row, OA-S1-22). Nothing in this repository
-- depends on it: every fixture and both seeds insert 'active'. What it guards
-- is the column's default. 'pending' is what an Organization is when nobody
-- named a status, and denying it would lock out any Organization created that
-- way — by hand, or by an onboarding path that does not exist yet — the moment
-- this lands. The clause is an allowlist all the same, so a status added later
-- denies until somebody decides it should not.
--
-- An applied migration is never edited, so this is a new one and every function
-- below is replaced with its body unchanged except for the clause named.

-- ---------------------------------------------------------------------------
-- The question every Organization gate asks
-- ---------------------------------------------------------------------------

create function app.organization_is_operating(target_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organizations as organization
    where organization.id = target_organization_id
      and organization.status in ('pending', 'active')
  );
$$;

comment on function app.organization_is_operating(uuid) is
  'True for an Organization that is pending or active. Anything else — suspended, archived, or a status added later — denies until it is decided otherwise.';

revoke execute on function app.organization_is_operating(uuid) from public;
grant execute on function app.organization_is_operating(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- A person: published as nobody unless active
-- ---------------------------------------------------------------------------

-- security definer, because the answer lives in public.users and the caller has
-- no context yet — users_read_self_and_colleagues would show them nothing.
-- Passing null still publishes nobody, as before.
create or replace function app.set_request_context(user_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select set_config(
    'app.user_id',
    coalesce(
      (select person.id::text
         from public.users as person
        where person.id = user_id
          and person.status = 'active'),
      ''),
    true);
$$;

comment on function app.set_request_context(uuid) is
  'Publishes the acting user for this transaction — or nobody, when that user is suspended or archived, which denies every policy and every function that reads app.current_user_id().';

-- ---------------------------------------------------------------------------
-- An Organization: Property reach and the commercial gates
-- ---------------------------------------------------------------------------

create or replace function app.accessible_property_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select property.id
  from public.properties as property
  join public.organization_memberships as membership
    on membership.organization_id = property.organization_id
  where membership.user_id = app.current_user_id()
    and membership.status = 'active'
    and property.status = 'active'
    and app.organization_is_operating(property.organization_id)
    and (
      membership.access_scope = 'organization_wide'
      or exists (
        select 1
        from public.property_assignments as assignment
        where assignment.property_id = property.id
          and assignment.user_id = membership.user_id
          and assignment.status = 'active'
      )
    );
$$;

-- Gates 1-3, shared by Staff and by the Resident path, so a suspended
-- Organization is suspended for the Portal too.
create or replace function app.capability_is_available(
  target_property_id uuid,
  target_module_key text,
  target_capability_key text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    -- gate 1: the Organization is operating and holds an active Subscription,
    -- or one in its grace period
    exists (
      select 1
      from public.properties as property
      join public.subscriptions as subscription
        on subscription.organization_id = property.organization_id
      where property.id = target_property_id
        and subscription.status in ('trialing', 'active', 'past_due')
        and app.organization_is_operating(property.organization_id)
    )
    -- gate 2: the Subscription includes the Entitlement
    and exists (
      select 1
      from public.properties as property
      join public.entitlements as entitlement
        on entitlement.organization_id = property.organization_id
      where property.id = target_property_id
        and entitlement.module_key = target_module_key
        and entitlement.status = 'active'
    )
    -- gate 3: the capability is enabled for this Property
    and exists (
      select 1
      from public.property_capabilities as capability
      where capability.property_id = target_property_id
        and capability.capability_key = target_capability_key
        and capability.enabled
    );
$$;

-- ---------------------------------------------------------------------------
-- An Organization: what a role may do inside it
-- ---------------------------------------------------------------------------

-- The permission questions that gate Organization-level reads and writes (the
-- roster, roles, invitations, brand, exports). A suspended Organization grants
-- none of them to anybody, its Owner included.
create or replace function app.has_organization_permission(
  target_organization_id uuid,
  target_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.organization_is_operating(target_organization_id)
    and exists (
      select 1
      from public.organization_memberships as membership
      join public.staff_roles as role
        on role.scope_id = membership.role_scope_id
       and role.key = membership.role
      where membership.organization_id = target_organization_id
        and membership.user_id = app.current_user_id()
        and membership.status = 'active'
        and role.status = 'active'
        and target_permission = any (role.permissions)
    );
$$;

create or replace function app.organization_permissions(
  target_organization_id uuid
)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select role.permissions
       from public.organization_memberships as membership
       join public.staff_roles as role
         on role.scope_id = membership.role_scope_id
        and role.key = membership.role
      where app.organization_is_operating(target_organization_id)
        and membership.organization_id = target_organization_id
        and membership.user_id = app.current_user_id()
        and membership.status = 'active'
        and role.status = 'active'),
    '{}'::text[]);
$$;

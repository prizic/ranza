-- What the Control Plane may do to an Organization (ADR 0070).
--
-- Four things, each a SECURITY DEFINER function that asks require_operator()
-- before it touches anything, insists on a reason, and writes its audit record
-- in the same transaction as the change — so there is no state of the database
-- in which the change happened and the record did not, or the reverse.
--
-- These functions write tables that other modules own (organizations,
-- properties, subscriptions, entitlements, property_capabilities, memberships,
-- staff_invitations). Blueprint 14 forbids one module updating another's
-- tables; this is the one named exception, recorded in ADR 0070, and its
-- justification is that every other path to these rows is a tenant request
-- bounded by the Organization's own policies — which cannot create the
-- Organization, grant it a module, or lift its own suspension. Provisioning is
-- exactly the act that has no Organization to be bounded by yet.
--
-- Role matrix:
--   create_organization_and_property             platform_admin
--   set_organization_status                      platform_admin, billing_admin
--   update_subscription_and_entitlements         platform_admin, billing_admin
-- ops_readonly appears in none of them.
--
-- ON THE OWNER'S INVITATION. The token is minted by the Control Plane
-- application and arrives here as a SHA-256 digest, the same way the
-- Workspace's own invitations are stored (ADR 0005): the database never holds
-- the secret that opens the link, and the audit record holds neither the digest
-- nor the address.

-- ---------------------------------------------------------------------------
-- Snapshots, so before and after are asked the same way
-- ---------------------------------------------------------------------------

create function control_plane.entitlement_snapshot(
  p_organization_id uuid,
  p_keys text[]
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(wanted.key, entitlement.status),
    '{}'::jsonb)
    from unnest(p_keys) as wanted (key)
    left join public.entitlements as entitlement
      on entitlement.organization_id = p_organization_id
     and entitlement.module_key = wanted.key;
$$;

-- A capability that does not exist yet reads as null, not as disabled: the
-- difference between "was never configured" and "was turned off" is what a
-- reviewer of the record needs.
create function control_plane.capability_snapshot(
  p_organization_id uuid,
  p_changes jsonb
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'property_id', wanted.property_id,
        'capability_key', wanted.capability_key,
        'enabled', capability.enabled)
      order by wanted.property_id, wanted.capability_key),
    '[]'::jsonb)
    from (
      select distinct
             (change ->> 'property_id')::uuid as property_id,
             change ->> 'capability_key' as capability_key
        from jsonb_array_elements(p_changes) as change
    ) as wanted
    left join public.property_capabilities as capability
      on capability.organization_id = p_organization_id
     and capability.property_id = wanted.property_id
     and capability.capability_key = wanted.capability_key;
$$;

revoke execute on function control_plane.entitlement_snapshot(uuid, text[]) from public;
revoke execute on function control_plane.capability_snapshot(uuid, jsonb) from public;

-- ---------------------------------------------------------------------------
-- Creating an Organization with its first Property
-- ---------------------------------------------------------------------------

create function control_plane.create_organization_and_property(
  p_operator_user_id uuid,
  p_organization_name text,
  p_default_locale text,
  p_property_name text,
  p_timezone text,
  p_currency text,
  p_operating_model text,
  p_subscription_status text,
  p_entitlement_keys text[],
  p_capability_keys text[],
  p_owner_email text,
  p_owner_token_hash text,
  p_owner_invitation_expires_at timestamptz,
  p_reason text,
  p_request_id text default null
)
returns table (
  organization_id uuid,
  property_id uuid,
  owner_user_id uuid,
  invitation_id uuid
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  reason text;
  new_organization uuid;
  new_property uuid;
  owner_user uuid;
  owner_status text;
  new_invitation uuid;
  owner_address text := lower(btrim(coalesce(p_owner_email, '')));
  shipped_scope constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  acting_operator := control_plane.require_operator(
    p_operator_user_id, array['platform_admin']);
  reason := control_plane.require_reason(p_reason);

  if p_default_locale is null or p_default_locale not in ('tr', 'en', 'ar') then
    raise exception 'the default language must be tr, en or ar'
      using errcode = 'CP005';
  end if;
  if p_operating_model is null or p_operating_model not in ('hotel', 'dormitory') then
    raise exception 'the operating model must be hotel or dormitory'
      using errcode = 'CP005';
  end if;
  -- A new Organization starts on trial or paid. suspended and cancelled are
  -- states it can reach, not ones it is born in.
  if p_subscription_status is null or p_subscription_status not in ('trialing', 'active') then
    raise exception 'a new subscription starts trialing or active'
      using errcode = 'CP005';
  end if;
  if p_organization_name is null or char_length(btrim(p_organization_name)) not between 2 and 120
     or p_property_name is null or char_length(btrim(p_property_name)) not between 2 and 120 then
    raise exception 'names are 2 to 120 characters'
      using errcode = 'CP005';
  end if;
  if p_timezone is null or not app.is_valid_timezone(p_timezone) then
    raise exception 'unknown time zone' using errcode = 'CP005';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'a currency is three capital letters' using errcode = 'CP005';
  end if;

  if owner_address <> '' then
    if position('@' in owner_address) <= 1 or char_length(owner_address) > 320 then
      raise exception 'that is not an email address' using errcode = 'CP005';
    end if;
    if p_owner_token_hash is null or p_owner_token_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'an invitation needs the digest of its token'
        using errcode = 'CP005';
    end if;
    if p_owner_invitation_expires_at is null
       or p_owner_invitation_expires_at <= now() then
      raise exception 'an invitation must expire in the future'
        using errcode = 'CP005';
    end if;
  end if;

  insert into public.organizations (name, status, default_locale)
  values (btrim(p_organization_name), 'active', p_default_locale)
  returning id into new_organization;

  insert into public.properties
    (organization_id, name, timezone, currency, operating_model)
  values
    (new_organization, btrim(p_property_name), p_timezone, p_currency,
     p_operating_model)
  returning id into new_property;

  insert into public.subscriptions (organization_id, status)
  values (new_organization, p_subscription_status);

  insert into public.entitlements (organization_id, module_key, status)
  select new_organization, module_key, 'active'
    from (select distinct unnest(coalesce(p_entitlement_keys, '{}'::text[]))
            as module_key) as keys;

  insert into public.property_capabilities
    (property_id, organization_id, capability_key, enabled)
  select new_property, new_organization, capability_key, true
    from (select distinct unnest(coalesce(p_capability_keys, '{}'::text[]))
            as capability_key) as keys;

  -- The shipped roles are global rows (organization_id null, scope zero), so
  -- there is nothing to copy per Organization: an Owner is granted the shipped
  -- `owner` role by naming it. Whoever holds that role is the first person who
  -- can sign in to this Organization and run it.
  if owner_address <> '' then
    select person.id, person.status
      into owner_user, owner_status
      from public.users as person
     where lower(person.email) = owner_address;

    if owner_user is not null and owner_status <> 'active' then
      raise exception 'that person is suspended or archived'
        using errcode = 'CP006';
    end if;

    if owner_user is null then
      insert into public.users (email) values (owner_address)
      returning id into owner_user;
    end if;

    insert into public.organization_memberships
      (organization_id, user_id, role, role_scope_id, access_scope, status)
    values
      (new_organization, owner_user, 'owner', shipped_scope,
       'organization_wide', 'active');

    insert into public.staff_invitations
      (organization_id, user_id, token_hash, status, expires_at, invited_by)
    values
      (new_organization, owner_user, p_owner_token_hash, 'pending',
       p_owner_invitation_expires_at, p_operator_user_id)
    returning id into new_invitation;
  end if;

  perform control_plane.record_action(
    acting_operator, p_operator_user_id,
    'organization.created', 'organization', new_organization, new_organization,
    reason, null,
    jsonb_build_object(
      'name', btrim(p_organization_name),
      'status', 'active',
      'default_locale', p_default_locale,
      'property_id', new_property,
      'operating_model', p_operating_model,
      'subscription_status', p_subscription_status,
      'entitlements', coalesce(to_jsonb(p_entitlement_keys), '[]'::jsonb),
      'capabilities', coalesce(to_jsonb(p_capability_keys), '[]'::jsonb),
      'owner_user_id', owner_user,
      'invitation_id', new_invitation),
    p_request_id);

  return query select new_organization, new_property, owner_user, new_invitation;
end;
$$;

-- ---------------------------------------------------------------------------
-- Suspending and reactivating
-- ---------------------------------------------------------------------------

-- The 015000 gate is what makes this mean something: a suspended Organization
-- stops reaching Property rows and every capability gate, and nothing here
-- deletes a thing, so reversing it restores access exactly.
create function control_plane.set_organization_status(
  p_operator_user_id uuid,
  p_org_id uuid,
  p_status text,
  p_reason text,
  p_request_id text default null
)
returns table (organization_id uuid, previous_status text, status text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  reason text;
  current_status text;
begin
  acting_operator := control_plane.require_operator(
    p_operator_user_id, array['platform_admin', 'billing_admin']);
  reason := control_plane.require_reason(p_reason);

  if p_status is null or p_status not in ('active', 'suspended') then
    raise exception 'an Organization is set to active or suspended'
      using errcode = 'CP005';
  end if;

  select organization.status
    into current_status
    from public.organizations as organization
   where organization.id = p_org_id
     for update;

  if current_status is null then
    raise exception 'no such Organization' using errcode = 'CP004';
  end if;
  if current_status = 'archived' then
    raise exception 'an archived Organization is not reactivated here'
      using errcode = 'CP006';
  end if;
  if current_status = p_status then
    raise exception 'the Organization is already %', p_status
      using errcode = 'CP006';
  end if;

  update public.organizations as organization
     set status = p_status
   where organization.id = p_org_id;

  perform control_plane.record_action(
    acting_operator, p_operator_user_id,
    case p_status when 'suspended' then 'organization.suspended'
                  else 'organization.reactivated' end,
    'organization', p_org_id, p_org_id, reason,
    jsonb_build_object('status', current_status),
    jsonb_build_object('status', p_status),
    p_request_id);

  return query select p_org_id, current_status, p_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Subscription, entitlements, capabilities
-- ---------------------------------------------------------------------------

-- Three independent things in one audited act, because a plan change is one
-- decision: moving an Organization to a bigger plan turns a module on and may
-- end a trial. Any of the three may be null (leave it alone); all three null
-- is refused, and so is a call that asks for what is already true.
--
--   p_entitlements   {"module_key": "active" | "revoked", ...}
--   p_capabilities   [{"property_id": uuid, "capability_key": text, "enabled": bool}, ...]
--
-- subscriptions has no plan or limits column in this schema: blueprint 3.2
-- describes plans, but no approved specification yet says what a row of one is,
-- and a column invented here would be a model nobody approved (CP-NB-01).
create function control_plane.update_subscription_and_entitlements(
  p_operator_user_id uuid,
  p_org_id uuid,
  p_subscription_status text,
  p_entitlements jsonb,
  p_capabilities jsonb,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  acting_operator uuid;
  reason text;
  before_subscription text;
  entitlement_keys text[];
  before_state jsonb;
  after_state jsonb;
  item jsonb;
  stranger uuid;
begin
  acting_operator := control_plane.require_operator(
    p_operator_user_id, array['platform_admin', 'billing_admin']);
  reason := control_plane.require_reason(p_reason);

  if p_subscription_status is null and p_entitlements is null
     and p_capabilities is null then
    raise exception 'nothing was asked to change' using errcode = 'CP005';
  end if;
  if p_subscription_status is not null
     and p_subscription_status not in
         ('trialing', 'active', 'past_due', 'suspended', 'cancelled') then
    raise exception 'unknown subscription status' using errcode = 'CP005';
  end if;
  if p_entitlements is not null and jsonb_typeof(p_entitlements) <> 'object' then
    raise exception 'entitlements are an object of module key to status'
      using errcode = 'CP005';
  end if;
  if p_capabilities is not null and jsonb_typeof(p_capabilities) <> 'array' then
    raise exception 'capabilities are an array' using errcode = 'CP005';
  end if;

  perform 1
     from public.organizations as organization
    where organization.id = p_org_id
      for update;
  if not found then
    raise exception 'no such Organization' using errcode = 'CP004';
  end if;

  if p_entitlements is not null then
    if exists (
      select 1 from jsonb_each(p_entitlements) as entry
       where entry.value not in ('"active"'::jsonb, '"revoked"'::jsonb)
          or entry.key !~ '^[a-z][a-z0-9_.]{1,63}$'
    ) then
      raise exception 'an entitlement is active or revoked, under a module key'
        using errcode = 'CP005';
    end if;
    entitlement_keys := array(select jsonb_object_keys(p_entitlements));
  else
    entitlement_keys := '{}'::text[];
  end if;

  if p_capabilities is not null then
    for item in select * from jsonb_array_elements(p_capabilities) loop
      if jsonb_typeof(item) <> 'object'
         or item ->> 'property_id' is null
         or item ->> 'capability_key' is null
         or jsonb_typeof(item -> 'enabled') <> 'boolean'
         or (item ->> 'capability_key') !~ '^[a-z][a-z0-9_.]{1,63}$'
         or (item ->> 'property_id') !~* '^[0-9a-f-]{36}$' then
        raise exception 'a capability names a Property, a key and true or false'
          using errcode = 'CP005';
      end if;
    end loop;

    -- A Property of another Organization is the mistake this guards: the
    -- composite foreign key would refuse the insert, but with a message about a
    -- constraint rather than about what was asked.
    select (change ->> 'property_id')::uuid
      into stranger
      from jsonb_array_elements(p_capabilities) as change
     where not exists (
       select 1 from public.properties as property
        where property.id = (change ->> 'property_id')::uuid
          and property.organization_id = p_org_id)
     limit 1;
    if stranger is not null then
      raise exception 'that Property does not belong to this Organization'
        using errcode = 'CP004';
    end if;
  end if;

  before_subscription := (
    select subscription.status from public.subscriptions as subscription
     where subscription.organization_id = p_org_id);

  before_state := jsonb_strip_nulls(jsonb_build_object(
    'subscription_status', before_subscription,
    'entitlements', case when p_entitlements is null then null
      else control_plane.entitlement_snapshot(p_org_id, entitlement_keys) end,
    'capabilities', case when p_capabilities is null then null
      else control_plane.capability_snapshot(p_org_id, p_capabilities) end));

  if p_subscription_status is not null then
    insert into public.subscriptions (organization_id, status)
    values (p_org_id, p_subscription_status)
    on conflict (organization_id) do update
      set status = excluded.status, updated_at = now()
      where public.subscriptions.status is distinct from excluded.status;
  end if;

  if p_entitlements is not null then
    insert into public.entitlements (organization_id, module_key, status)
    select p_org_id, entry.key, entry.value #>> '{}'
      from jsonb_each(p_entitlements) as entry
    on conflict (organization_id, module_key) do update
      set status = excluded.status
      where public.entitlements.status is distinct from excluded.status;
  end if;

  if p_capabilities is not null then
    insert into public.property_capabilities
      (property_id, organization_id, capability_key, enabled)
    select (change ->> 'property_id')::uuid, p_org_id,
           change ->> 'capability_key', (change ->> 'enabled')::boolean
      from jsonb_array_elements(p_capabilities) as change
    on conflict (property_id, capability_key) do update
      set enabled = excluded.enabled
      where public.property_capabilities.enabled is distinct from excluded.enabled;
  end if;

  after_state := jsonb_strip_nulls(jsonb_build_object(
    'subscription_status', (
      select subscription.status from public.subscriptions as subscription
       where subscription.organization_id = p_org_id),
    'entitlements', case when p_entitlements is null then null
      else control_plane.entitlement_snapshot(p_org_id, entitlement_keys) end,
    'capabilities', case when p_capabilities is null then null
      else control_plane.capability_snapshot(p_org_id, p_capabilities) end));

  -- Asking for what is already true is refused rather than recorded: an audit
  -- trail that fills with changes that changed nothing hides the ones that did.
  if before_state = after_state then
    raise exception 'that is already how it is' using errcode = 'CP006';
  end if;

  perform control_plane.record_action(
    acting_operator, p_operator_user_id,
    'subscription.updated', 'organization', p_org_id, p_org_id, reason,
    before_state, after_state, p_request_id);

  return after_state;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function control_plane.create_organization_and_property(
  uuid, text, text, text, text, text, text, text, text[], text[], text, text,
  timestamptz, text, text) from public;
revoke execute on function control_plane.set_organization_status(
  uuid, uuid, text, text, text) from public;
revoke execute on function control_plane.update_subscription_and_entitlements(
  uuid, uuid, text, jsonb, jsonb, text, text) from public;

grant execute on function control_plane.create_organization_and_property(
  uuid, text, text, text, text, text, text, text, text[], text[], text, text,
  timestamptz, text, text) to ranza_control_plane;
grant execute on function control_plane.set_organization_status(
  uuid, uuid, text, text, text) to ranza_control_plane;
grant execute on function control_plane.update_subscription_and_entitlements(
  uuid, uuid, text, jsonb, jsonb, text, text) to ranza_control_plane;

-- Feature configuration: scopes, a default language and self-service Property
-- capabilities (CF-DEF-*, blueprint 2 and 5.1, ADR 0081).
--
-- Hand-written. Continues the lane range opened by 20260916022500.
--
-- Three things an Owner or a Manager could not do from the Workspace, each one
-- a command rather than a grant because each has a rule a policy cannot hold:
--
--   1. Change an Organization's default language. The column has existed since
--      20260916000100 and was read by nothing; 20260916006000 declined to offer
--      it (CF-DEF-01). Now the Portal reads it before anybody has chosen one.
--   2. Switch a capability on or off at a Property. The rule: only inside a
--      module the Organization already holds an Entitlement for. Blueprint 3.5's
--      gate 2 is the Subscription's, and an Organization must never be able to
--      grant itself a module by flipping a switch. `property_capabilities`
--      records a capability key and no module, and one key (`staff_administration`)
--      sits under two modules, so a command that trusted the module a caller
--      names could be handed an entitled module beside another module's
--      capability. A catalogue says which module each capability belongs to, in
--      the database, and the command refuses a pair it does not hold.
--   3. Hold a value at the scope it applies to: the Organization, a Property, a
--      department or an outlet, resolved most specific first. A value is only
--      ever one of a registered set of keys, each with a type and a range, so
--      this is not a free-form store.

-- ---------------------------------------------------------------------------
-- Which module a capability belongs to
-- ---------------------------------------------------------------------------

create table public.capability_catalogue (
  module_key text not null check (module_key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  capability_key text not null check (capability_key ~ '^[a-z][a-z0-9_.]{1,63}$'),
  -- A capability whose absence would lock an Organization out of the screen
  -- that switches capabilities back on, or out of its first destination, cannot
  -- be switched off from the Workspace. Control Plane support can.
  can_be_switched_off boolean not null default true,
  primary key (module_key, capability_key)
);

comment on table public.capability_catalogue is
  'Every (module, capability) pair the product gates on. A Property capability may only be switched from the Workspace for a pair listed here whose module the Organization holds (WL-S2-03).';

insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values
  ('platform_core', 'today', false),
  ('platform_core', 'configuration', false),
  ('platform_core', 'integrations', true),
  ('platform_core', 'staff_administration', true),
  ('front_office', 'front_desk', true),
  ('front_office', 'attendance', true),
  ('front_office', 'portal_stay_overview', true),
  ('billing_folios', 'finance', true),
  ('guest_services', 'guest_experience', true),
  ('housekeeping', 'housekeeping', true),
  ('maintenance', 'maintenance', true),
  ('human_resources', 'staff_administration', true),
  ('analytics', 'analytics', true),
  ('food_and_beverage', 'food_and_beverage', true),
  ('inventory', 'inventory', true);

alter table public.capability_catalogue enable row level security;
alter table public.capability_catalogue force row level security;

create policy capability_catalogue_read
  on public.capability_catalogue for select
  to ranza_app
  using (true);

grant select on public.capability_catalogue to ranza_app;

-- ---------------------------------------------------------------------------
-- The permission to switch a capability: the one for the screen that does it
-- ---------------------------------------------------------------------------

-- A change to a Property's capabilities is configuration, and the shipped Owner
-- and Manager roles already hold configuration.manage (20260916006000); no new
-- permission is added, so no role gains anything it did not have.

-- ---------------------------------------------------------------------------
-- An Organization's default language
-- ---------------------------------------------------------------------------

create function app.set_organization_default_locale(
  p_organization_id uuid,
  p_locale text,
  p_reason text
)
returns table (default_locale text, changed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  previous text;
begin
  -- Membership, reach to every Property (the language governs all of them),
  -- the permission and the Configuration capability: the five gates, asked here
  -- because a definer bypasses the policy that would ask them (ADR 0012).
  if p_organization_id not in (select app.accessible_organization_ids())
     or not app.has_organization_wide_reach(p_organization_id)
     or not app.has_organization_permission(p_organization_id, 'configuration.manage')
     or not app.can_use_capability_in_organization(
              p_organization_id, 'platform_core', 'configuration') then
    raise exception 'that Organization is not yours to configure'
      using errcode = '42501';
  end if;

  if p_locale is null or p_locale not in ('tr', 'en', 'ar') then
    raise exception 'a default language is Turkish, English or Arabic'
      using errcode = '22023';
  end if;

  select organization.default_locale into previous
    from public.organizations as organization
   where organization.id = p_organization_id
     for update;

  if previous is distinct from p_locale then
    update public.organizations as organization
       set default_locale = p_locale
     where organization.id = p_organization_id;

    insert into audit.records
      (organization_id, actor_id, action, subject_type, subject_id, reason, context)
    values (
      p_organization_id, app.current_user_id(),
      'configuration.default_locale_changed', 'organization',
      p_organization_id, p_reason,
      pg_catalog.jsonb_build_object('from', previous, 'to', p_locale));
  end if;

  default_locale := p_locale;
  changed := previous is distinct from p_locale;
  return next;
end;
$$;

comment on function app.set_organization_default_locale(uuid, text, text) is
  'Sets the language the Portal opens in before a visitor has chosen one, and records who and why. Asks the five gates itself (WL-S2-01).';

revoke execute on function app.set_organization_default_locale(uuid, text, text) from public;
grant execute on function app.set_organization_default_locale(uuid, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Switching a capability at a Property
-- ---------------------------------------------------------------------------

create function app.set_property_capability_enabled(
  p_property_id uuid,
  p_module_key text,
  p_capability_key text,
  p_enabled boolean,
  p_reason text
)
returns table (enabled boolean, changed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.properties%rowtype;
  pinned public.capability_catalogue%rowtype;
  previous boolean;
begin
  select * into target
    from public.properties as property
   where property.id = p_property_id;

  -- Reach to the Property, the permission, and the Configuration capability
  -- there (which carries the Subscription and the Entitlement for it). One
  -- answer for "not yours", "no such Property" and "lapsed".
  if not found
     or target.id not in (select app.accessible_property_ids())
     or not app.has_organization_permission(target.organization_id, 'configuration.manage')
     or not app.can_use_capability(target.id, 'platform_core', 'configuration') then
    raise exception 'that Property is not yours to configure'
      using errcode = '42501';
  end if;

  if p_enabled is null then
    raise exception 'a capability is switched on or off'
      using errcode = '22023';
  end if;

  select * into pinned
    from public.capability_catalogue as catalogue
   where catalogue.module_key = p_module_key
     and catalogue.capability_key = p_capability_key;

  if not found then
    raise exception 'that capability is not one of that module''s'
      using errcode = 'RZW02';
  end if;

  -- Gate 2, asked of the MODULE the catalogue pairs with the capability, never
  -- of one the caller chose to name: the Organization must hold an active
  -- Entitlement for it. This is what stops an Organization granting itself a
  -- module it has not bought.
  if not exists (
       select 1
         from public.entitlements as entitlement
        where entitlement.organization_id = target.organization_id
          and entitlement.module_key = pinned.module_key
          and entitlement.status = 'active') then
    raise exception 'that module is not part of this Organization''s Subscription'
      using errcode = 'RZW03';
  end if;

  if not p_enabled and not pinned.can_be_switched_off then
    raise exception 'that capability cannot be switched off from the Workspace'
      using errcode = 'RZW04';
  end if;

  select capability.enabled into previous
    from public.property_capabilities as capability
   where capability.property_id = target.id
     and capability.capability_key = pinned.capability_key
     for update;

  if previous is distinct from p_enabled then
    insert into public.property_capabilities
      (property_id, organization_id, capability_key, enabled)
    values (target.id, target.organization_id, pinned.capability_key, p_enabled)
    on conflict (property_id, capability_key)
      do update set enabled = excluded.enabled;

    insert into audit.records
      (organization_id, actor_id, action, subject_type, subject_id, reason, context)
    values (
      target.organization_id, app.current_user_id(),
      'configuration.capability_changed', 'property', target.id, p_reason,
      pg_catalog.jsonb_build_object(
        'moduleKey', pinned.module_key,
        'capabilityKey', pinned.capability_key,
        'from', coalesce(previous, false),
        'to', p_enabled));
  end if;

  enabled := p_enabled;
  changed := previous is distinct from p_enabled;
  return next;
end;
$$;

comment on function app.set_property_capability_enabled(uuid, text, text, boolean, text) is
  'Switches a capability at a Property, only for a (module, capability) pair the catalogue holds and a module the Organization is entitled to; records it. Asks reach, configuration.manage and the Configuration capability itself (WL-S2-03).';

revoke execute on function app.set_property_capability_enabled(uuid, text, text, boolean, text) from public;
grant execute on function app.set_property_capability_enabled(uuid, text, text, boolean, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- Values held at a scope
-- ---------------------------------------------------------------------------

-- What may be configured, and the shape of each value. A key outside this
-- table cannot be stored. `default_json` is the last link of the chain: the
-- system's own default, which an Organization that set nothing gets.
create table public.feature_configuration_keys (
  config_key text primary key check (config_key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  value_type text not null check (value_type in ('boolean', 'integer', 'time', 'text')),
  min_value integer,
  max_value integer,
  max_length integer,
  allowed_scopes text[] not null,
  default_json jsonb not null,
  constraint feature_configuration_keys_scopes_known
    check (allowed_scopes <@ array['organization', 'property', 'department', 'outlet']::text[]
           and cardinality(allowed_scopes) > 0),
  constraint feature_configuration_keys_integer_has_range
    check (value_type <> 'integer' or (min_value is not null and max_value is not null)),
  constraint feature_configuration_keys_text_has_length
    check (value_type <> 'text' or max_length is not null)
);

comment on table public.feature_configuration_keys is
  'The registry of what can be configured at a scope: its type, range and the scopes that may hold it, and the system default the chain ends in (WL-S2-05).';

insert into public.feature_configuration_keys
  (config_key, value_type, min_value, max_value, max_length, allowed_scopes, default_json)
values
  ('reservations.hold_hours', 'integer', 1, 168, null,
   array['organization', 'property'], '24'::jsonb),
  ('front_desk.default_arrival_time', 'time', null, null, null,
   array['organization', 'property'], '"14:00"'::jsonb),
  ('housekeeping.turnaround_minutes', 'integer', 10, 240, null,
   array['organization', 'property', 'department'], '45'::jsonb),
  ('portal.show_balance', 'boolean', null, null, null,
   array['organization', 'property'], 'true'::jsonb),
  ('receipts.footer_note', 'text', null, null, 200,
   array['organization', 'property', 'outlet'], '""'::jsonb);

alter table public.feature_configuration_keys enable row level security;
alter table public.feature_configuration_keys force row level security;

create policy feature_configuration_keys_read
  on public.feature_configuration_keys for select
  to ranza_app
  using (true);

grant select on public.feature_configuration_keys to ranza_app;

create table public.feature_configurations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict on update no action,
  property_id uuid,
  scope_type text not null,
  scope_key text,
  config_key text not null
    references public.feature_configuration_keys (config_key)
    on delete restrict on update no action,
  -- Null is "inherit": the row is kept, because nothing here is deleted, and
  -- the resolver passes over it.
  value_json jsonb,
  updated_by uuid not null
    references public.users (id) on delete restrict on update no action,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feature_configurations_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint feature_configurations_scope_known
    check (scope_type in ('organization', 'property', 'department', 'outlet')),
  -- The scope says which of the two optional columns it needs.
  constraint feature_configurations_scope_shape
    check (
      (scope_type = 'organization' and property_id is null and scope_key is null)
      or (scope_type = 'property' and property_id is not null and scope_key is null)
      or (scope_type in ('department', 'outlet')
          and property_id is not null
          and scope_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
    )
);

-- One value per key per scope. Three partial indexes rather than one over
-- coalesce(...): they say the same thing and a schema file can describe them.
create unique index feature_configurations_organization_key
  on public.feature_configurations (organization_id, config_key)
  where scope_type = 'organization';
create unique index feature_configurations_property_key
  on public.feature_configurations (property_id, config_key)
  where scope_type = 'property';
create unique index feature_configurations_sub_scope_key
  on public.feature_configurations (property_id, scope_type, scope_key, config_key)
  where scope_type in ('department', 'outlet');

comment on table public.feature_configurations is
  'A value of a registered key at one scope. Written only by app.set_feature_configuration, which validates the value against the registry. Never deleted: an inherited value is a row holding null.';

alter table public.feature_configurations enable row level security;
alter table public.feature_configurations force row level security;

-- Anyone who reaches the scope reads it: the screens that obey a setting must
-- be able to ask for it, and a setting is not a secret. Writing is the
-- command's.
create policy feature_configurations_read_organization
  on public.feature_configurations for select
  to ranza_app
  using (
    scope_type = 'organization'
    and organization_id in (select app.accessible_organization_ids())
  );

create policy feature_configurations_read_property
  on public.feature_configurations for select
  to ranza_app
  using (
    scope_type <> 'organization'
    and property_id in (select app.accessible_property_ids())
  );

grant select (id, organization_id, property_id, scope_type, scope_key,
              config_key, value_json, updated_at)
  on public.feature_configurations to ranza_app;

create function app.set_feature_configuration(
  p_scope_type text,
  p_organization_id uuid,
  p_property_id uuid,
  p_scope_key text,
  p_config_key text,
  p_value jsonb,
  p_reason text
)
returns table (id uuid, changed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  registered public.feature_configuration_keys%rowtype;
  scope_organization uuid;
  existing public.feature_configurations%rowtype;
  stored jsonb := case when p_value = 'null'::jsonb then null else p_value end;
  row_id uuid;
begin
  if p_scope_type is null
     or p_scope_type not in ('organization', 'property', 'department', 'outlet') then
    raise exception 'a scope is the Organization, a Property, a department or an outlet'
      using errcode = '22023';
  end if;

  -- The Organization is the scope's own, never the caller's say-so about a
  -- Property: for anything below the Organization it is read from the Property.
  if p_scope_type = 'organization' then
    if p_property_id is not null or p_scope_key is not null then
      raise exception 'an Organization-wide value names no Property and no key'
        using errcode = '22023';
    end if;
    scope_organization := p_organization_id;
    if scope_organization is null
       or scope_organization not in (select app.accessible_organization_ids())
       or not app.has_organization_wide_reach(scope_organization)
       or not app.has_organization_permission(scope_organization, 'configuration.manage')
       or not app.can_use_capability_in_organization(
                scope_organization, 'platform_core', 'configuration') then
      raise exception 'that scope is not yours to configure'
        using errcode = '42501';
    end if;
  else
    select property.organization_id into scope_organization
      from public.properties as property
     where property.id = p_property_id;
    if not found
       or p_property_id not in (select app.accessible_property_ids())
       or not app.has_organization_permission(scope_organization, 'configuration.manage')
       or not app.can_use_capability(p_property_id, 'platform_core', 'configuration') then
      raise exception 'that scope is not yours to configure'
        using errcode = '42501';
    end if;
    if p_scope_type = 'property' and p_scope_key is not null then
      raise exception 'a Property-wide value names no key'
        using errcode = '22023';
    end if;
    if p_scope_type in ('department', 'outlet')
       and (p_scope_key is null or p_scope_key !~ '^[a-z0-9][a-z0-9_-]{0,63}$') then
      raise exception 'a department or an outlet is named by a short lower-case key'
        using errcode = '22023';
    end if;
  end if;

  select * into registered
    from public.feature_configuration_keys as registry
   where registry.config_key = p_config_key;

  if not found then
    raise exception 'that setting does not exist'
      using errcode = 'RZW02';
  end if;

  if p_scope_type <> all (registered.allowed_scopes) then
    raise exception 'that setting cannot be held at that scope'
      using errcode = 'RZW05';
  end if;

  if stored is not null and not (
       case registered.value_type
         when 'boolean' then pg_catalog.jsonb_typeof(stored) = 'boolean'
         when 'integer' then pg_catalog.jsonb_typeof(stored) = 'number'
           and (stored #>> '{}') ~ '^-?[0-9]{1,9}$'
           and (stored #>> '{}')::integer between registered.min_value and registered.max_value
         when 'time' then pg_catalog.jsonb_typeof(stored) = 'string'
           and (stored #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         when 'text' then pg_catalog.jsonb_typeof(stored) = 'string'
           and pg_catalog.char_length(pg_catalog.btrim(stored #>> '{}'))
                 between 1 and registered.max_length
           and (stored #>> '{}') !~ '[[:cntrl:]<>]'
         else false
       end) then
    raise exception 'that value is not valid for that setting'
      using errcode = 'RZW06';
  end if;

  select * into existing
    from public.feature_configurations as configuration
   where configuration.config_key = p_config_key
     and configuration.scope_type = p_scope_type
     and configuration.organization_id = scope_organization
     and configuration.property_id is not distinct from p_property_id
     and configuration.scope_key is not distinct from p_scope_key
     for update;

  if found then
    if existing.value_json is distinct from stored then
      update public.feature_configurations as configuration
         set value_json = stored,
             updated_by = app.current_user_id(),
             updated_at = pg_catalog.now()
       where configuration.id = existing.id;
    end if;
    row_id := existing.id;
  else
    if stored is null then
      id := null;
      changed := false;
      return next;
      return;
    end if;
    insert into public.feature_configurations
      (organization_id, property_id, scope_type, scope_key, config_key,
       value_json, updated_by)
    values (scope_organization, p_property_id, p_scope_type, p_scope_key,
            p_config_key, stored, app.current_user_id())
    returning public.feature_configurations.id into row_id;
  end if;

  if existing.id is null or existing.value_json is distinct from stored then
    insert into audit.records
      (organization_id, actor_id, action, subject_type, subject_id, reason, context)
    values (
      scope_organization, app.current_user_id(),
      'configuration.setting_changed', 'feature_configuration', row_id,
      p_reason,
      pg_catalog.jsonb_build_object(
        'configKey', p_config_key,
        'scopeType', p_scope_type,
        'propertyId', p_property_id,
        'scopeKey', p_scope_key,
        'from', existing.value_json,
        'to', stored));
  end if;

  id := row_id;
  changed := existing.id is null or existing.value_json is distinct from stored;
  return next;
end;
$$;

comment on function app.set_feature_configuration(text, uuid, uuid, text, text, jsonb, text) is
  'Sets a registered setting at a scope after validating its type and range, and records it. Asks the gates of the scope itself (WL-S2-05).';

revoke execute on function app.set_feature_configuration(text, uuid, uuid, text, text, jsonb, text) from public;
grant execute on function app.set_feature_configuration(text, uuid, uuid, text, text, jsonb, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- The resolver: outlet, department, Property, Organization, system default
-- ---------------------------------------------------------------------------

-- An invoker, so it can only see what the caller's own policies show. A scope
-- the caller does not reach contributes nothing, and the chain falls through to
-- the next, ending in the system default: the answer is therefore always
-- something, and never a refusal for a screen that only wants to know.
create function app.resolve_feature_configuration(
  p_property_id uuid,
  p_config_key text,
  p_department_key text default null,
  p_outlet_key text default null
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select configuration.value_json
       from public.feature_configurations as configuration
      where configuration.config_key = p_config_key
        and configuration.property_id = p_property_id
        and configuration.scope_type = 'outlet'
        and configuration.scope_key = p_outlet_key
        and configuration.value_json is not null),
    (select configuration.value_json
       from public.feature_configurations as configuration
      where configuration.config_key = p_config_key
        and configuration.property_id = p_property_id
        and configuration.scope_type = 'department'
        and configuration.scope_key = p_department_key
        and configuration.value_json is not null),
    (select configuration.value_json
       from public.feature_configurations as configuration
      where configuration.config_key = p_config_key
        and configuration.property_id = p_property_id
        and configuration.scope_type = 'property'
        and configuration.value_json is not null),
    (select configuration.value_json
       from public.feature_configurations as configuration
       join public.properties as property
         on property.organization_id = configuration.organization_id
      where configuration.config_key = p_config_key
        and property.id = p_property_id
        and configuration.scope_type = 'organization'
        and configuration.value_json is not null),
    (select registry.default_json
       from public.feature_configuration_keys as registry
      where registry.config_key = p_config_key))
$$;

comment on function app.resolve_feature_configuration(uuid, text, text, text) is
  'The value in force: outlet, then department, then Property, then Organization, then the system default. A security invoker, so a scope the caller cannot read falls through (WL-S2-06).';

revoke execute on function app.resolve_feature_configuration(uuid, text, text, text) from public;
grant execute on function app.resolve_feature_configuration(uuid, text, text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- A hostname also names the language its Portal opens in
-- ---------------------------------------------------------------------------

-- Replaced rather than amended (20260916022500 is not edited): the return type
-- grows, which `create or replace` cannot do.
drop function app.resolve_brand_by_host(text);

create function app.resolve_brand_by_host(p_hostname text)
returns table (
  brand_name text,
  primary_color text,
  typography_preset text,
  terminology_json jsonb,
  logo_hash text,
  logo_content_type text,
  default_locale text
)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(override.brand_name, brand.brand_name),
         coalesce(override.accent_color, brand.primary_color),
         coalesce(override.typography_preset,
                  brand.typography_preset, 'geist'),
         coalesce(brand.terminology_json, '{}'::jsonb),
         logo.content_hash,
         logo.content_type,
         organization.default_locale
    from public.brand_custom_domains as domain
    join public.organizations as organization
      on organization.id = domain.organization_id
    left join public.organization_brands as brand
      on brand.organization_id = domain.organization_id
    left join public.organization_brand_logos as logo
      on logo.organization_id = domain.organization_id
    left join public.property_brand_overrides as override
      on override.property_id = domain.property_id
   where domain.hostname = pg_catalog.lower(pg_catalog.btrim(p_hostname))
     and domain.status = 'verified'
$$;

comment on function app.resolve_brand_by_host(text) is
  'The presentation and default language of a verified hostname, for the Portal before sign-in. Verified only; no identifiers (WL-S1-10).';

revoke execute on function app.resolve_brand_by_host(text) from public;
grant execute on function app.resolve_brand_by_host(text) to ranza_app;

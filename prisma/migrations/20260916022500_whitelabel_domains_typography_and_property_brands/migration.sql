-- White-label completeness (WL-S1-*, blueprint 8, BR-DEF-01..07, ADR 0081).
--
-- Hand-written. 20260916022500 to 20260916022900 belong to the white-label,
-- feature-configuration and command-palette lane.
--
-- 20260916011100 gave an Organization one colour and one logo. Blueprint 8 names
-- the rest of what white-labelling is: a brand name, typography, custom domains,
-- the identity email is sent from, terminology mappings and per-Property
-- overrides, and it lists what none of it may do: change security rules, bypass
-- Entitlements, introduce code branches, allow arbitrary executable code. So
-- every field below is a closed set or a validated string, never markup, never
-- a stylesheet and never a script:
--
--   typography    one of four presets, each a font bundled with the product. A
--                 preset is a NAME the application maps to a font it ships; no
--                 font URL or CSS is ever stored.
--   terminology   an allowlist of four labels in three languages, each a short
--                 plain string. Domain rules are not words: a Guest is still a
--                 Guest to every policy, whatever the Portal calls them.
--   brand name    plain text, 2 to 80 characters, no control characters.
--   email sender  a plain display name and one lower-case address. An address
--                 is only ever used as `From` when it sits on a domain this
--                 Organization has PROVED it controls (below); otherwise the
--                 platform's own sender is used.
--   domains       a hostname the Organization proved it controls by publishing a
--                 token in DNS. Nothing renders a Portal under a hostname that
--                 has not been proved.
--
-- Nothing is ever deleted. A domain is disabled, an override is emptied, and
-- ranza_app is granted no DELETE (tests/database/insert_grants.test.sql).

-- ---------------------------------------------------------------------------
-- A terminology map is only ever what the allowlist says
-- ---------------------------------------------------------------------------

-- An invoker and immutable, so it can sit in a check constraint. {"guest_label":
-- {"en": "Resident", "tr": "Öğrenci"}}: four label keys, three languages, each
-- value a trimmed string of 1 to 40 characters with no control character and
-- no angle bracket, so a label can never carry markup (blueprint 8, "no
-- arbitrary executable code").
create function app.terminology_overrides_are_valid(overrides jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_typeof(overrides) = 'object'
     and not exists (
       select 1
         from pg_catalog.jsonb_each(overrides) as term (label_key, translations)
        where term.label_key not in
                ('guest_label', 'unit_label', 'property_label', 'folio_label')
           or pg_catalog.jsonb_typeof(term.translations) <> 'object'
           or exists (
                select 1
                  from pg_catalog.jsonb_each(term.translations)
                         as translation (locale_key, label)
                 where translation.locale_key not in ('tr', 'en', 'ar')
                    or pg_catalog.jsonb_typeof(translation.label) <> 'string'
                    or pg_catalog.char_length(translation.label #>> '{}') not between 1 and 40
                    or (translation.label #>> '{}')
                         <> pg_catalog.btrim(translation.label #>> '{}')
                    or (translation.label #>> '{}') ~ '[[:cntrl:]<>]'))
$$;

comment on function app.terminology_overrides_are_valid(jsonb) is
  'Whether a terminology map holds only the four allowlisted labels, in tr, en and ar, as short plain strings (WL-S1-05). White-label never bypasses domain rules (blueprint 8).';

-- ---------------------------------------------------------------------------
-- The brand grows: name, typography, email identity, terminology
-- ---------------------------------------------------------------------------

alter table public.organization_brands
  add column brand_name text,
  add column typography_preset text not null default 'geist',
  add column email_sender_name text,
  add column email_sender_address text,
  add column terminology_json jsonb not null default '{}'::jsonb;

alter table public.organization_brands
  add constraint organization_brands_brand_name_format
    check (brand_name is null
           or (brand_name = btrim(brand_name)
               and char_length(brand_name) between 2 and 80
               and brand_name !~ '[[:cntrl:]<>]')),
  add constraint organization_brands_typography_preset_known
    check (typography_preset in ('geist', 'inter', 'ibm_plex', 'editorial_serif')),
  -- No CR or LF or any other control character: a display name that reached a
  -- mail header unescaped could add headers of its own.
  add constraint organization_brands_email_sender_name_format
    check (email_sender_name is null
           or (email_sender_name = btrim(email_sender_name)
               and char_length(email_sender_name) between 1 and 80
               and email_sender_name !~ '[[:cntrl:]<>"]')),
  -- One lower-case address: a local part of the characters RFC 5322 lets an
  -- unquoted one hold without punctuation that means something to a parser,
  -- and a dotted domain with an alphabetic end.
  add constraint organization_brands_email_sender_address_format
    check (email_sender_address is null
           or (char_length(email_sender_address) <= 254
               and email_sender_address
                     ~ '^[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,63}$')),
  add constraint organization_brands_terminology_allowlisted
    check (app.terminology_overrides_are_valid(terminology_json));

comment on column public.organization_brands.brand_name is
  'The name shown in the Workspace header, the Portal, receipts and mail. Plain text; null is the product name.';
comment on column public.organization_brands.typography_preset is
  'A preset NAME the application maps to a bundled font. Never a font URL or CSS.';
comment on column public.organization_brands.email_sender_address is
  'The address mail is sent from, used only while it sits on a verified domain of this Organization (app.verified_email_sender).';
comment on column public.organization_brands.terminology_json is
  'Allowlisted label overrides per language (app.terminology_overrides_are_valid). A label, never a rule.';

-- A write names its columns (IG-01), and so does a read: a Resident shares the
-- runtime role with Staff, so whatever the role may select a Resident's policy
-- may show them (BR-S1-39). The Portal draws the name, the typography and the
-- terminology and nothing else, so those are the columns granted. The sender
-- identity is written here and read back only by the two definers further down,
-- which ask who is asking.
grant select (brand_name, typography_preset, terminology_json)
  on public.organization_brands to ranza_app;
grant insert (brand_name, typography_preset, email_sender_name,
              email_sender_address, terminology_json)
  on public.organization_brands to ranza_app;
grant update (brand_name, typography_preset, email_sender_name,
              email_sender_address, terminology_json)
  on public.organization_brands to ranza_app;

-- ---------------------------------------------------------------------------
-- A custom domain: proved, never claimed
-- ---------------------------------------------------------------------------

create table public.brand_custom_domains (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict on update no action,
  -- Null is an Organization-wide Portal address; a Property is a Portal under
  -- that Property's own brand.
  property_id uuid,
  hostname text not null,
  -- Minted by the database, so a client can neither choose nor predict it.
  -- 128 bits from the server's CSPRNG as hex.
  verification_token text not null
    default replace(gen_random_uuid()::text, '-', ''),
  status text not null default 'pending_dns',
  verified_at timestamptz,
  created_by uuid not null
    references public.users (id) on delete restrict on update no action,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint brand_custom_domains_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  -- Lower-case, dotted, letters digits and hyphens, an alphabetic end: no IP
  -- literal, no bare label, no port, no path, no uppercase twin of another row.
  constraint brand_custom_domains_hostname_is_dns
    check (char_length(hostname) between 4 and 253
           and hostname ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'),
  constraint brand_custom_domains_token_format
    check (verification_token ~ '^[0-9a-f]{32}$'),
  constraint brand_custom_domains_status_known
    check (status in ('pending_dns', 'verified', 'disabled')),
  -- A pending claim has proved nothing; a verified one says when.
  constraint brand_custom_domains_verified_says_when
    check ((status = 'verified') = (verified_at is not null)
           or status = 'disabled')
);

-- The same Organization claims a name once, whatever became of the claim.
create unique index brand_custom_domains_org_hostname_key
  on public.brand_custom_domains (organization_id, hostname);

-- A hostname serves exactly one Organization, and only once that Organization
-- has proved it. The index is partial on purpose: a unique over every row would
-- let one Organization park on a name it does not own, which blocks the real
-- owner and reveals that the name is somebody's. Two Organizations may each
-- hold a pending claim; the one whose token appears in DNS is the only one the
-- database lets become verified.
create unique index brand_custom_domains_verified_hostname_key
  on public.brand_custom_domains (hostname)
  where status = 'verified';

create index brand_custom_domains_property_idx
  on public.brand_custom_domains (property_id)
  where property_id is not null;

comment on table public.brand_custom_domains is
  'A hostname an Organization serves its Portal at, proved by a token in DNS. Only status verified resolves (app.resolve_brand_by_host). Never deleted: a domain is disabled.';
comment on column public.brand_custom_domains.verification_token is
  'Published by the Organization as the TXT value ranza-verify=<token> at _ranza.<hostname>. Minted by the database.';

alter table public.brand_custom_domains enable row level security;
alter table public.brand_custom_domains force row level security;

-- Membership, whole-Organization reach, branding.manage and the Configuration
-- capability, as the brand itself (ADR 0046).
create policy brand_custom_domains_read_staff
  on public.brand_custom_domains for select
  to ranza_app
  using (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'branding.manage')
    and app.can_use_capability_in_organization(
          organization_id, 'platform_core', 'configuration')
  );

create policy brand_custom_domains_insert
  on public.brand_custom_domains for insert
  to ranza_app
  with check (
    organization_id in (select app.accessible_organization_ids())
    and app.has_organization_wide_reach(organization_id)
    and app.has_organization_permission(organization_id, 'branding.manage')
    and app.can_use_capability_in_organization(
          organization_id, 'platform_core', 'configuration')
    and created_by = app.current_user_id()
  );

-- No update policy and no update grant. Status, verified_at and the token move
-- only through the two commands below, which is what stops a client writing
-- "verified" over a claim it has not proved.
grant select (id, organization_id, property_id, hostname, verification_token,
              status, verified_at, created_at)
  on public.brand_custom_domains to ranza_app;
grant insert (organization_id, property_id, hostname, created_by)
  on public.brand_custom_domains to ranza_app;

-- ---------------------------------------------------------------------------
-- Verifying and disabling a domain
-- ---------------------------------------------------------------------------

-- DNS cannot be read from SQL. The host looks the record up and passes what it
-- saw, and this compares it with the token the database minted: so a bug in the
-- host cannot mark a domain verified without the token, only fail to find it.
-- Asks the gates a write to the table would (membership, whole-Organization
-- reach, branding.manage, the Configuration capability) before it reads
-- anything, because a definer bypasses the policies, and answers "not yours" and
-- "no such domain" alike.
create function app.verify_brand_domain(
  p_domain_id uuid,
  p_observed_txt text[]
)
returns table (hostname text, verified_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  claim public.brand_custom_domains%rowtype;
begin
  select * into claim
    from public.brand_custom_domains as domain
   where domain.id = p_domain_id
     for update;

  if not found
     or claim.organization_id not in (select app.accessible_organization_ids())
     or not app.has_organization_wide_reach(claim.organization_id)
     or not app.has_organization_permission(claim.organization_id, 'branding.manage')
     or not app.can_use_capability_in_organization(
              claim.organization_id, 'platform_core', 'configuration') then
    raise exception 'that domain is not yours to verify'
      using errcode = '42501';
  end if;

  if not exists (
       select 1
         from pg_catalog.unnest(coalesce(p_observed_txt, array[]::text[])) as record (value)
        where record.value = 'ranza-verify=' || claim.verification_token) then
    raise exception 'the DNS record does not carry the verification token'
      using errcode = 'RZW01';
  end if;

  -- The partial unique index refuses a hostname another Organization has
  -- already proved (23505); the caller says so.
  update public.brand_custom_domains as domain
     set status = 'verified',
         verified_at = pg_catalog.now(),
         updated_at = pg_catalog.now()
   where domain.id = claim.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    claim.organization_id, app.current_user_id(), 'branding.domain_verified',
    'brand_custom_domain', claim.id,
    pg_catalog.jsonb_build_object(
      'hostname', claim.hostname,
      'propertyId', claim.property_id,
      'from', claim.status));

  hostname := claim.hostname;
  verified_at := pg_catalog.now();
  return next;
end;
$$;

comment on function app.verify_brand_domain(uuid, text[]) is
  'Marks a domain verified when the TXT values the host observed carry its token, and records it. Asks reach, branding.manage and the Configuration capability itself (WL-S1-08).';

revoke execute on function app.verify_brand_domain(uuid, text[]) from public;
grant execute on function app.verify_brand_domain(uuid, text[]) to ranza_app;

-- A verified or pending domain stops resolving. To serve it again it is proved
-- again, so a lapsed DNS record cannot be switched back on by a click.
create function app.disable_brand_domain(p_domain_id uuid)
returns table (hostname text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  claim public.brand_custom_domains%rowtype;
begin
  select * into claim
    from public.brand_custom_domains as domain
   where domain.id = p_domain_id
     for update;

  if not found
     or claim.organization_id not in (select app.accessible_organization_ids())
     or not app.has_organization_wide_reach(claim.organization_id)
     or not app.has_organization_permission(claim.organization_id, 'branding.manage')
     or not app.can_use_capability_in_organization(
              claim.organization_id, 'platform_core', 'configuration') then
    raise exception 'that domain is not yours to disable'
      using errcode = '42501';
  end if;

  if claim.status = 'disabled' then
    hostname := claim.hostname;
    return next;
    return;
  end if;

  update public.brand_custom_domains as domain
     set status = 'disabled',
         updated_at = pg_catalog.now()
   where domain.id = claim.id;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, context)
  values (
    claim.organization_id, app.current_user_id(), 'branding.domain_disabled',
    'brand_custom_domain', claim.id,
    pg_catalog.jsonb_build_object(
      'hostname', claim.hostname,
      'propertyId', claim.property_id,
      'from', claim.status));

  hostname := claim.hostname;
  return next;
end;
$$;

comment on function app.disable_brand_domain(uuid) is
  'Stops a domain resolving and records it. Asks the same gates as verifying (WL-S1-09).';

revoke execute on function app.disable_brand_domain(uuid) from public;
grant execute on function app.disable_brand_domain(uuid) to ranza_app;

-- ---------------------------------------------------------------------------
-- Per-Property brand overrides
-- ---------------------------------------------------------------------------

-- A Property of a multi-Property Organization may present itself under its own
-- name, accent colour and typography. Every field is nullable and null means
-- "inherit the Organization's", so an override that sets one thing changes one
-- thing.
create table public.property_brand_overrides (
  property_id uuid primary key,
  organization_id uuid not null,
  brand_name text,
  accent_color text,
  typography_preset text,
  updated_by uuid not null
    references public.users (id) on delete restrict on update no action,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint property_brand_overrides_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint property_brand_overrides_brand_name_format
    check (brand_name is null
           or (brand_name = btrim(brand_name)
               and char_length(brand_name) between 2 and 80
               and brand_name !~ '[[:cntrl:]<>]')),
  constraint property_brand_overrides_accent_color_format
    check (accent_color ~ '^#[0-9a-f]{6}$'),
  constraint property_brand_overrides_typography_preset_known
    check (typography_preset in ('geist', 'inter', 'ibm_plex', 'editorial_serif'))
);

comment on table public.property_brand_overrides is
  'A Property''s own brand name, accent and typography over its Organization''s. Null inherits. Emptied, never deleted.';

alter table public.property_brand_overrides enable row level security;
alter table public.property_brand_overrides force row level security;

-- Reach to that Property, the permission and the Configuration capability there.
create policy property_brand_overrides_read_staff
  on public.property_brand_overrides for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'branding.manage')
    and app.can_use_capability(property_id, 'platform_core', 'configuration')
  );

-- A Resident reads the override of a Property they have a current Stay at, and
-- only in an Organization whose Portal is available to them (ADR 0009): a
-- policy of its own, never a widening of the Staff one.
create policy property_brand_overrides_read_resident
  on public.property_brand_overrides for select
  to ranza_app
  using (
    organization_id in (select app.resident_organization_ids())
    and property_id in (select app.resident_stay_property_ids())
  );

create policy property_brand_overrides_insert
  on public.property_brand_overrides for insert
  to ranza_app
  with check (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'branding.manage')
    and app.can_use_capability(property_id, 'platform_core', 'configuration')
    and updated_by = app.current_user_id()
  );

create policy property_brand_overrides_update
  on public.property_brand_overrides for update
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'branding.manage')
    and app.can_use_capability(property_id, 'platform_core', 'configuration')
  )
  with check (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'branding.manage')
    and app.can_use_capability(property_id, 'platform_core', 'configuration')
    and updated_by = app.current_user_id()
  );

grant select (property_id, organization_id, brand_name, accent_color,
              typography_preset)
  on public.property_brand_overrides to ranza_app;
grant insert (property_id, organization_id, brand_name, accent_color,
              typography_preset, updated_by)
  on public.property_brand_overrides to ranza_app;
grant update (brand_name, accent_color, typography_preset, updated_by, updated_at)
  on public.property_brand_overrides to ranza_app;

-- ---------------------------------------------------------------------------
-- A hostname names a brand, before anybody has signed in
-- ---------------------------------------------------------------------------

-- A Guest opening the Portal at its own hostname has no identity yet, so every
-- policy denies and the lookup is a definer. It answers for a VERIFIED hostname
-- and for nothing else, and returns only what the page draws: no Organization
-- id, no Property id, no token. A hostname that is pending, disabled or
-- unknown is the same empty answer.
create function app.resolve_brand_by_host(p_hostname text)
returns table (
  brand_name text,
  primary_color text,
  typography_preset text,
  terminology_json jsonb,
  logo_hash text,
  logo_content_type text
)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(override.brand_name, brand.brand_name),
         coalesce(override.accent_color, brand.primary_color),
         coalesce(override.typography_preset, brand.typography_preset),
         brand.terminology_json,
         logo.content_hash,
         logo.content_type
    from public.brand_custom_domains as domain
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
  'The presentation of a verified hostname, for the Portal before sign-in. Verified only; no identifiers (WL-S1-10).';

revoke execute on function app.resolve_brand_by_host(text) from public;
grant execute on function app.resolve_brand_by_host(text) to ranza_app;

-- The bytes of that hostname's logo, for the same page.
create function app.brand_logo_by_host(p_hostname text)
returns table (content bytea, content_type text, content_hash text)
language sql
stable
security definer
set search_path = ''
as $$
  select logo.content, logo.content_type, logo.content_hash
    from public.brand_custom_domains as domain
    join public.organization_brand_logos as logo
      on logo.organization_id = domain.organization_id
   where domain.hostname = pg_catalog.lower(pg_catalog.btrim(p_hostname))
     and domain.status = 'verified'
     and logo.content is not null
$$;

comment on function app.brand_logo_by_host(text) is
  'The logo bytes of a verified hostname, for the Portal before sign-in (WL-S1-10).';

revoke execute on function app.brand_logo_by_host(text) from public;
grant execute on function app.brand_logo_by_host(text) to ranza_app;

-- ---------------------------------------------------------------------------
-- The identity mail is sent from, only while it is proved
-- ---------------------------------------------------------------------------

-- An Organization types any address it likes. Using it as From is only honest
-- when the Organization controls that domain, and a verified custom domain is
-- the proof it has given. So this answers nothing for an address whose domain
-- is neither a verified hostname of the Organization nor a subdomain of one, and
-- the caller then sends from the platform's own sender. Asked by Staff of the
-- Organization and by the worker acting for it.
create function app.verified_email_sender(p_organization_id uuid)
returns table (sender_name text, sender_address text)
language sql
stable
security definer
set search_path = ''
as $$
  select brand.email_sender_name, brand.email_sender_address
    from public.organization_brands as brand
   where brand.organization_id = p_organization_id
     and brand.email_sender_address is not null
     and (p_organization_id in (select app.accessible_organization_ids())
          or p_organization_id = app.worker_organization_id())
     and exists (
       select 1
         from public.brand_custom_domains as domain
        where domain.organization_id = brand.organization_id
          and domain.status = 'verified'
          and (pg_catalog.split_part(brand.email_sender_address, '@', 2) = domain.hostname
               or pg_catalog.split_part(brand.email_sender_address, '@', 2)
                    like '%.' || domain.hostname))
$$;

comment on function app.verified_email_sender(uuid) is
  'The Organization''s mail identity, but only when its address is on a domain the Organization has verified; nothing otherwise (WL-S1-07).';

revoke execute on function app.verified_email_sender(uuid) from public;
grant execute on function app.verified_email_sender(uuid) to ranza_app, ranza_worker;

-- The Branding screen's own read of the sender identity: whoever may manage the
-- brand, and nobody else. The columns have no SELECT grant (above), so this is
-- the only way the identity leaves the table for a request.
create function app.brand_email_sender_settings(p_organization_id uuid)
returns table (sender_name text, sender_address text)
language sql
stable
security definer
set search_path = ''
as $$
  select brand.email_sender_name, brand.email_sender_address
    from public.organization_brands as brand
   where brand.organization_id = p_organization_id
     and p_organization_id in (select app.accessible_organization_ids())
     and app.has_organization_wide_reach(p_organization_id)
     and app.has_organization_permission(p_organization_id, 'branding.manage')
     and app.can_use_capability_in_organization(
           p_organization_id, 'platform_core', 'configuration')
$$;

comment on function app.brand_email_sender_settings(uuid) is
  'The configured sender identity, for whoever manages the brand. A Resident, who shares the role, can never select the columns (WL-S1-06).';

revoke execute on function app.brand_email_sender_settings(uuid) from public;
grant execute on function app.brand_email_sender_settings(uuid) to ranza_app;

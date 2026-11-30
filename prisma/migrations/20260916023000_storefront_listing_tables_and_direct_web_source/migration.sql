-- The public storefront and direct booking engine, part 1 (SF-*, blueprint 4.1, ADR 0082).
--
-- Hand-written. 20260916023000 to 20260916023400 belong to the storefront lane.
--
-- A storefront is the one surface a person with no account reaches, so nothing
-- here widens a policy for it. Every public read and write goes through a
-- definer in the next two migrations that names its gates first and returns
-- only what the page draws; the tables below have no grant a public request
-- could use, because the public request runs as ranza_app like every other and
-- ranza_app is granted only what Staff need.
--
-- This part holds what those definers stand on:
--
--   direct_booking   a capability in the catalogue, so a Property turns it on
--                    from Configuration like any other and the Entitlement
--                    gate (blueprint 3.5) is asked of the module it belongs to.
--   direct_web       a booking source of its own, so the desk sees where a
--                    booking came from and a report can split it.
--   the listing      what a Property says about itself on the public page,
--                    written only by app.storefront_save_property_listing().
--   the buckets      a sliding-window counter per caller and per Property.
--   the key          one row per idempotency key, so a double click is one
--                    booking.
--
-- Nothing is deleted. A listing is unpublished; a booking is cancelled by the
-- desk, as any other.

-- ---------------------------------------------------------------------------
-- The capability, and the source
-- ---------------------------------------------------------------------------

-- front_office is the module a booking belongs to, so an Organization that holds
-- it holds this capability's Entitlement; Configuration's own capability switch
-- (app.set_property_capability_enabled) refuses a pair this table does not list.
insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('front_office', 'direct_booking', true);

alter table public.reservations
  drop constraint reservations_booking_source_check,
  add constraint reservations_booking_source_check
    check (booking_source in
           ('direct', 'walk_in', 'phone', 'ota', 'corporate', 'agency', 'direct_web'));

comment on column public.reservations.booking_source is
  'How the booking reached the desk: direct, walk_in, phone, ota, corporate, agency, or direct_web (the public storefront, ADR 0082).';

-- ---------------------------------------------------------------------------
-- A booking taken with nobody signed in is still priced
-- ---------------------------------------------------------------------------

-- 20260916008100 stamps the price from the price list, and asks first whether
-- the caller reaches the Property, so that a caller with no reach says nothing
-- about it. A storefront booking has no caller to reach anything: the definer
-- that takes it (app.storefront_create_direct_booking) has already resolved the
-- Property through the published-listing gates and names it for this one
-- transaction. Without that the booking would be stamped unpriced, and a stamp
-- is never changed after (reservations_keep_their_price).
--
-- The name is a transaction-local setting, set and cleared by that one function.
-- A caller that set it for itself would gain nothing: it only lets the stamp be
-- READ for a Property, and the same caller cannot insert the row unless its own
-- policy already admits it, which carries the reach the stamp would have asked.
--
-- Same body as before otherwise, and the same absence of a statement verb:
-- insert_grants' writer sweep reads the body for one.
create or replace function app.reservation_is_priced_when_taken()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.nightly_rate_minor := null;
  new.rate_currency := null;

  if new.stay_type is distinct from 'guest' then
    return new;
  end if;

  perform 1
     from public.properties as property
    where property.id = new.property_id
      and (property.id in (select app.accessible_property_ids())
           or pg_catalog.current_setting(
                'app.storefront_booking_property', true) = property.id::text)
      for share;
  if not found then
    return new;
  end if;

  select rate.amount_minor, rate.currency
    into new.nightly_rate_minor, new.rate_currency
    from app.rate_for_unit(new.accommodation_unit_id, new.property_id) as rate;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- What a Property says about itself, publicly
-- ---------------------------------------------------------------------------

create table public.storefront_properties (
  property_id uuid primary key,
  organization_id uuid not null,
  -- The address segment: /p/<slug>. Unique across the product, lower case, and
  -- never a name that could be another route.
  slug text not null,
  is_published boolean not null default false,
  headline_tr text,
  headline_en text,
  headline_ar text,
  description_tr text,
  description_en text,
  description_ar text,
  city text,
  country_code text not null default 'TR',
  check_in_time text not null default '14:00',
  check_out_time text not null default '12:00',
  cancellation_policy_tr text,
  cancellation_policy_en text,
  cancellation_policy_ar text,
  -- instant_confirmed takes the room; request_only asks the desk, which confirms
  -- it through the quote it already has (app.confirm_tentative_reservation).
  booking_mode text not null default 'instant_confirmed',
  updated_by uuid not null
    references public.users (id) on delete restrict on update no action,
  updated_at timestamptz not null default now(),
  constraint storefront_properties_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  constraint storefront_properties_slug_unique unique (slug),
  constraint storefront_properties_slug_format
    check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$'),
  -- A page says something before it is public, and says it in some language.
  constraint storefront_properties_published_has_a_headline
    check (not is_published
           or coalesce(headline_tr, headline_en, headline_ar) is not null),
  constraint storefront_properties_booking_mode_known
    check (booking_mode in ('instant_confirmed', 'request_only')),
  constraint storefront_properties_country_code_format
    check (country_code ~ '^[A-Z]{2}$'),
  constraint storefront_properties_times_are_clock_times
    check (check_in_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           and check_out_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- Plain text, trimmed, bounded, with no control character and no angle
  -- bracket, so a listing can never carry markup into a page.
  constraint storefront_properties_text_is_plain
    check (
      (headline_tr is null or (headline_tr = btrim(headline_tr)
         and char_length(headline_tr) between 2 and 120 and headline_tr !~ '[[:cntrl:]<>]'))
      and (headline_en is null or (headline_en = btrim(headline_en)
         and char_length(headline_en) between 2 and 120 and headline_en !~ '[[:cntrl:]<>]'))
      and (headline_ar is null or (headline_ar = btrim(headline_ar)
         and char_length(headline_ar) between 2 and 120 and headline_ar !~ '[[:cntrl:]<>]'))
      and (description_tr is null or (description_tr = btrim(description_tr)
         and char_length(description_tr) between 2 and 2000 and description_tr !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]'))
      and (description_en is null or (description_en = btrim(description_en)
         and char_length(description_en) between 2 and 2000 and description_en !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]'))
      and (description_ar is null or (description_ar = btrim(description_ar)
         and char_length(description_ar) between 2 and 2000 and description_ar !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]'))
      and (cancellation_policy_tr is null or (cancellation_policy_tr = btrim(cancellation_policy_tr)
         and char_length(cancellation_policy_tr) between 2 and 1000 and cancellation_policy_tr !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]'))
      and (cancellation_policy_en is null or (cancellation_policy_en = btrim(cancellation_policy_en)
         and char_length(cancellation_policy_en) between 2 and 1000 and cancellation_policy_en !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]'))
      and (cancellation_policy_ar is null or (cancellation_policy_ar = btrim(cancellation_policy_ar)
         and char_length(cancellation_policy_ar) between 2 and 1000 and cancellation_policy_ar !~ '[\x01-\x08\x0b\x0c\x0e-\x1f<>]'))
      and (city is null or (city = btrim(city)
         and char_length(city) between 2 and 80 and city !~ '[[:cntrl:]<>]'))
    )
);

comment on table public.storefront_properties is
  'What a Property says about itself on its public page, and whether it is public. Written only by app.storefront_save_property_listing(); read publicly only through app.storefront_resolve_property() (ADR 0082).';
comment on column public.storefront_properties.slug is
  'The address segment of the Property''s public page. Unique across the product.';
comment on column public.storefront_properties.booking_mode is
  'instant_confirmed takes the room at once; request_only records a quote the desk confirms.';

alter table public.storefront_properties enable row level security;
alter table public.storefront_properties force row level security;

-- Staff read their own Property's listing: reach, the permission and the
-- Configuration capability there. The public reads nothing from this table.
create policy storefront_properties_read_staff
  on public.storefront_properties for select
  to ranza_app
  using (
    property_id in (select app.accessible_property_ids())
    and app.has_organization_permission(organization_id, 'configuration.manage')
    and app.can_use_capability(property_id, 'platform_core', 'configuration')
  );

-- Select only. A listing is written by the command, which asks the same gates
-- and records it; no table grant lets a client set is_published on its own.
grant select (property_id, organization_id, slug, is_published,
              headline_tr, headline_en, headline_ar,
              description_tr, description_en, description_ar,
              city, country_code, check_in_time, check_out_time,
              cancellation_policy_tr, cancellation_policy_en, cancellation_policy_ar,
              booking_mode, updated_at)
  on public.storefront_properties to ranza_app;

-- ---------------------------------------------------------------------------
-- Sliding-window buckets, for the callers nobody has authenticated
-- ---------------------------------------------------------------------------

create table public.storefront_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0,
  constraint storefront_rate_limits_key_format
    check (bucket_key ~ '^[a-z0-9:_.-]{1,160}$'),
  constraint storefront_rate_limits_count_is_positive
    check (request_count >= 0)
);

comment on table public.storefront_rate_limits is
  'A counter per bucket and window for the public storefront''s writes. No role is granted anything: only app.storefront_consume_rate_limit() reads or writes it.';

alter table public.storefront_rate_limits enable row level security;
alter table public.storefront_rate_limits force row level security;

-- ---------------------------------------------------------------------------
-- One booking per idempotency key
-- ---------------------------------------------------------------------------

-- A form pressed twice, or a request the browser retried after a dropped
-- response, is the same booking and not a second one. The key is scoped to the
-- Organization so one Organization's key never answers for another's, and the
-- digest of what was asked refuses a key reused for a different booking.
create table public.storefront_bookings (
  organization_id uuid not null,
  idempotency_key text not null,
  property_id uuid not null,
  reservation_id uuid not null,
  request_digest text not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, idempotency_key),
  constraint storefront_bookings_reservation_fkey
    foreign key (reservation_id, property_id, organization_id)
    references public.reservations (id, property_id, organization_id)
    on delete restrict on update no action,
  constraint storefront_bookings_key_format
    check (idempotency_key ~ '^[A-Za-z0-9_-]{16,64}$')
);

create unique index storefront_bookings_reservation_key
  on public.storefront_bookings (reservation_id);

comment on table public.storefront_bookings is
  'The reservation a public booking key produced, so a repeat of the request is answered with it and creates nothing. No role is granted anything (ADR 0082).';

alter table public.storefront_bookings enable row level security;
alter table public.storefront_bookings force row level security;

-- ---------------------------------------------------------------------------
-- Helpers the public definers share. Nobody is granted them.
-- ---------------------------------------------------------------------------

-- Counts one request in a bucket and says whether it is within the limit.
--
-- An invoker, called only by the definers below, which run as the owner: the
-- table has no policy and no grant, so ranza_app cannot reach it even by
-- calling this (execute is revoked). It answers false rather than raising, so
-- the caller can return a refusal and COMMIT the count: a raise would roll the
-- increment back and a flood would never accumulate.
create function app.storefront_consume_rate_limit(
  p_bucket_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
volatile
set search_path = ''
as $$
declare
  seen integer;
begin
  insert into public.storefront_rate_limits as bucket
    (bucket_key, window_started_at, request_count)
  values (p_bucket_key, pg_catalog.clock_timestamp(), 1)
  on conflict (bucket_key) do update
    set window_started_at =
          case when bucket.window_started_at
                      <= pg_catalog.clock_timestamp()
                         - pg_catalog.make_interval(secs => p_window_seconds)
               then pg_catalog.clock_timestamp()
               else bucket.window_started_at end,
        request_count =
          case when bucket.window_started_at
                      <= pg_catalog.clock_timestamp()
                         - pg_catalog.make_interval(secs => p_window_seconds)
               then 1
               else bucket.request_count + 1 end
  returning bucket.request_count into seen;

  -- Keeps the table to what is live. One call in a hundred sweeps buckets whose
  -- window ended a day ago, so no job has to exist for this to stay small.
  if pg_catalog.random() < 0.01 then
    delete from public.storefront_rate_limits as old
     where old.window_started_at < pg_catalog.now() - interval '1 day';
  end if;

  return seen <= p_limit;
end;
$$;

revoke execute on function app.storefront_consume_rate_limit(text, integer, integer) from public;

-- The Property a slug names, only while it is published and sellable: the
-- Organization is operating with a Subscription in good standing, holds the
-- Entitlement, and the Property has direct booking switched on
-- (app.capability_is_available, which is blueprint 3.5's gates 1 to 3 and
-- therefore the same answer the Portal and the desk get).
--
-- One answer for "no such slug", "not published", "suspended" and "switched
-- off": the page that asks must not learn which.
create function app.storefront_property_by_slug(p_slug text)
returns table (
  property_id uuid,
  organization_id uuid,
  property_name text,
  currency text,
  booking_mode text
)
language sql
stable
set search_path = ''
as $$
  select listing.property_id, listing.organization_id, property.name,
         property.currency::text, listing.booking_mode
    from public.storefront_properties as listing
    join public.properties as property
      on property.id = listing.property_id
     and property.organization_id = listing.organization_id
   where listing.slug = pg_catalog.lower(pg_catalog.btrim(p_slug))
     and listing.is_published
     and property.status = 'active'
     and app.capability_is_available(
           listing.property_id, 'front_office', 'direct_booking')
$$;

revoke execute on function app.storefront_property_by_slug(text) from public;

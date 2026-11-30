-- The public storefront and direct booking engine, part 2 (SF-*, ADR 0082).
--
-- Hand-written. Three public reads and one Staff command.
--
-- The reads are definers because the person asking has no identity, so every
-- policy denies, and widening a policy for "nobody" would widen it for
-- everybody. Each one names its gates in its own first statement, answers with
-- the same empty result for every reason a page may not be shown, and returns
-- only what the page draws:
--
--   no Organization id, no Property id, no Guest, no Reservation, no note,
--   no unit that is not offered, no price that is not integer minor units.
--
-- Whether a Property may be sold at all is app.storefront_property_by_slug()
-- (20260916023000): published, an operating Organization in good standing, the
-- Entitlement, and the direct_booking capability switched on there.

-- ---------------------------------------------------------------------------
-- A page: the host and slug name a Property
-- ---------------------------------------------------------------------------

-- A verified custom domain scopes what it may serve. A domain held by an
-- Organization serves only that Organization's published Properties, and a
-- domain held for one Property serves only that one: so a slug belonging to
-- another Organization, asked at this Organization's hostname, is the same
-- empty answer as a slug that does not exist. A hostname that is not a
-- verified custom domain is the product's own, where any published slug is
-- served.
--
-- With no slug, only a custom domain can answer, and only when it names exactly
-- one published Property: the visitor has typed a company's name and is shown
-- that company's house. More than one is a choice, which
-- app.storefront_list_properties() offers.
create function app.storefront_resolve_property(p_host text, p_slug text)
returns table (
  slug text,
  property_name text,
  brand_name text,
  accent_color text,
  typography_preset text,
  default_locale text,
  headline_tr text,
  headline_en text,
  headline_ar text,
  description_tr text,
  description_en text,
  description_ar text,
  city text,
  country_code text,
  check_in_time text,
  check_out_time text,
  cancellation_policy_tr text,
  cancellation_policy_en text,
  cancellation_policy_ar text,
  booking_mode text,
  currency text,
  on_custom_domain boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with host as (
    select domain.organization_id, domain.property_id
      from public.brand_custom_domains as domain
     where domain.hostname = pg_catalog.lower(pg_catalog.btrim(p_host))
       and domain.status = 'verified'
  ),
  eligible as (
    select listing.*, property.name as property_name,
           property.currency::text as currency
      from public.storefront_properties as listing
      join public.properties as property
        on property.id = listing.property_id
       and property.organization_id = listing.organization_id
     where listing.is_published
       and property.status = 'active'
       and app.capability_is_available(
             listing.property_id, 'front_office', 'direct_booking')
       and (not exists (select 1 from host)
            or exists (select 1
                         from host
                        where host.organization_id = listing.organization_id
                          and (host.property_id is null
                               or host.property_id = listing.property_id)))
  ),
  chosen as (
    select eligible.*, pg_catalog.count(*) over () as candidates
      from eligible
     where (p_slug is not null
            and eligible.slug = pg_catalog.lower(pg_catalog.btrim(p_slug)))
        or (p_slug is null and exists (select 1 from host))
  )
  select chosen.slug,
         chosen.property_name,
         coalesce(override.brand_name, brand.brand_name),
         coalesce(override.accent_color, brand.primary_color),
         coalesce(override.typography_preset, brand.typography_preset, 'geist'),
         organization.default_locale,
         chosen.headline_tr, chosen.headline_en, chosen.headline_ar,
         chosen.description_tr, chosen.description_en, chosen.description_ar,
         chosen.city, chosen.country_code,
         chosen.check_in_time, chosen.check_out_time,
         chosen.cancellation_policy_tr, chosen.cancellation_policy_en,
         chosen.cancellation_policy_ar,
         chosen.booking_mode, chosen.currency,
         exists (select 1 from host)
    from chosen
    join public.organizations as organization
      on organization.id = chosen.organization_id
    left join public.organization_brands as brand
      on brand.organization_id = chosen.organization_id
    left join public.property_brand_overrides as override
      on override.property_id = chosen.property_id
   where p_slug is not null or chosen.candidates = 1
$$;

comment on function app.storefront_resolve_property(text, text) is
  'The public page of a published Property for a hostname and slug: listing, brand and nothing else. A custom domain serves only its own Organization''s Properties. Empty for every reason a page may not be shown (ADR 0082, SF-S1-*).';

revoke execute on function app.storefront_resolve_property(text, text) from public;
grant execute on function app.storefront_resolve_property(text, text) to ranza_app;

-- ---------------------------------------------------------------------------
-- A company's published Properties, at the company's own address
-- ---------------------------------------------------------------------------

create function app.storefront_list_properties(p_host text)
returns table (
  slug text,
  property_name text,
  city text,
  headline_tr text,
  headline_en text,
  headline_ar text,
  accent_color text
)
language sql
stable
security definer
set search_path = ''
as $$
  select listing.slug, property.name, listing.city,
         listing.headline_tr, listing.headline_en, listing.headline_ar,
         coalesce(override.accent_color, brand.primary_color)
    from public.brand_custom_domains as domain
    join public.storefront_properties as listing
      on listing.organization_id = domain.organization_id
     and (domain.property_id is null or domain.property_id = listing.property_id)
    join public.properties as property
      on property.id = listing.property_id
     and property.organization_id = listing.organization_id
    left join public.organization_brands as brand
      on brand.organization_id = listing.organization_id
    left join public.property_brand_overrides as override
      on override.property_id = listing.property_id
   where domain.hostname = pg_catalog.lower(pg_catalog.btrim(p_host))
     and domain.status = 'verified'
     and listing.is_published
     and property.status = 'active'
     and app.capability_is_available(
           listing.property_id, 'front_office', 'direct_booking')
   order by property.name
   limit 50
$$;

comment on function app.storefront_list_properties(text) is
  'The published Properties of the Organization that holds a verified custom domain, for the page that lets a visitor pick one. Empty for any other hostname (ADR 0082).';

revoke execute on function app.storefront_list_properties(text) from public;
grant execute on function app.storefront_list_properties(text) to ranza_app;

-- ---------------------------------------------------------------------------
-- What can be booked on these nights, and for how much
-- ---------------------------------------------------------------------------

-- A Unit is offered when a front desk could sell it as a whole room tonight,
-- which is the desk's own predicate (listBookableUnits) with the nights added:
--
--   * a room, not a bed, and not a room let by the bed (ADR 0025);
--   * in service: not out of service, not blocked (a request holds a room out
--     of order by setting its status, ADR 0032);
--   * not a room that admits one gender, because nobody here has said which
--     they are (RB-S5-04), and a refusal at the booking is a worse answer than
--     not being offered it;
--   * priced, because a night with no price cannot be quoted, and a stamp is
--     never changed after;
--   * with no confirmed booking over any of the nights, and no Stay holding
--     any of them. A requested booking (a quote) holds nothing, as at the desk.
--
-- Prices are integer minor units of the Property's own currency, as stamped:
-- the nightly price is the one a booking taken now would be stamped with, so the
-- total shown is the total charged.
create function app.storefront_search_availability(
  p_slug text,
  p_starts_on date,
  p_ends_on date,
  p_guests integer
)
returns table (
  unit_id uuid,
  unit_name text,
  unit_type text,
  capacity integer,
  nights integer,
  nightly_minor bigint,
  total_minor bigint,
  currency text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  listing record;
  today date;
  night_count integer;
  wanted daterange;
begin
  if p_starts_on is null or p_ends_on is null
     or p_guests is null or p_guests not between 1 and 100 then
    raise exception 'dates and the number of guests are needed'
      using errcode = '22023';
  end if;

  night_count := p_ends_on - p_starts_on;
  if night_count not between 1 and 30 then
    raise exception 'a stay is between 1 and 30 nights'
      using errcode = '22023';
  end if;

  select found.* into listing from app.storefront_property_by_slug(p_slug) as found;
  if not found then
    return;
  end if;

  today := app.property_today(listing.property_id);
  if p_starts_on < today or p_starts_on > today + 365 then
    raise exception 'those nights are outside what can be booked'
      using errcode = '22023';
  end if;

  wanted := pg_catalog.daterange(p_starts_on, p_ends_on, '[)');

  return query
  select unit.id, unit.name, unit.unit_type, unit.capacity,
         night_count, rate.amount_minor, rate.amount_minor * night_count,
         rate.currency
    from public.accommodation_units as unit
    cross join lateral app.rate_for_unit(unit.id, unit.property_id) as rate
   where unit.property_id = listing.property_id
     and unit.parent_id is null
     and unit.unit_type <> 'bed'
     and unit.status not in ('out_of_service', 'blocked')
     and unit.admits is null
     and unit.capacity >= p_guests
     and rate.amount_minor is not null
     and not exists (
           select 1 from public.accommodation_units as child
            where child.parent_id = unit.id)
     and not exists (
           select 1 from public.reservations as booking
            where booking.accommodation_unit_id = unit.id
              and booking.status = 'confirmed'
              and pg_catalog.daterange(booking.starts_on, booking.ends_on, '[)')
                    && wanted)
     and not exists (
           select 1 from public.stays as stay
            where stay.accommodation_unit_id = unit.id
              and stay.status in ('reserved', 'in_house')
              and app.stay_holds(stay.status, stay.starts_on, stay.ends_on, today)
                    && wanted)
   order by rate.amount_minor, unit.name
   limit 100;
end;
$$;

comment on function app.storefront_search_availability(text, date, date, integer) is
  'The rooms a published Property can sell over those nights, each with its nightly and total price in integer minor units. Empty for a Property that may not be shown (ADR 0082).';

revoke execute on function app.storefront_search_availability(text, date, date, integer) from public;
grant execute on function app.storefront_search_availability(text, date, date, integer) to ranza_app;

-- ---------------------------------------------------------------------------
-- Publishing a Property's page
-- ---------------------------------------------------------------------------

-- The five gates of blueprint 3.5, asked before anything is read: the acting
-- Staff Member reaches the Property, holds configuration.manage, the
-- Configuration capability is on there (which carries the Subscription and the
-- Entitlement) and so is direct_booking. One answer for "not yours", "no such
-- Property" and "lapsed".
--
-- Unpublishing is the exception: a Property that has lost direct booking must
-- still be able to take its page down, so that gate is not asked of a save that
-- leaves the page unpublished.
create function app.storefront_save_property_listing(
  p_property_id uuid,
  p_slug text,
  p_is_published boolean,
  p_headline_tr text,
  p_headline_en text,
  p_headline_ar text,
  p_description_tr text,
  p_description_en text,
  p_description_ar text,
  p_city text,
  p_country_code text,
  p_check_in_time text,
  p_check_out_time text,
  p_cancellation_policy_tr text,
  p_cancellation_policy_en text,
  p_cancellation_policy_ar text,
  p_booking_mode text,
  p_reason text
)
returns table (slug text, is_published boolean, changed boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.properties%rowtype;
  previous public.storefront_properties%rowtype;
  after_save public.storefront_properties%rowtype;
  wanted_slug text := pg_catalog.lower(pg_catalog.btrim(p_slug));
begin
  select * into target
    from public.properties as property
   where property.id = p_property_id;

  if not found
     or target.id not in (select app.accessible_property_ids())
     or not app.has_organization_permission(target.organization_id, 'configuration.manage')
     or not app.can_use_capability(target.id, 'platform_core', 'configuration')
     or (p_is_published
         and not app.can_use_capability(target.id, 'front_office', 'direct_booking')) then
    raise exception 'that Property is not yours to publish'
      using errcode = '42501';
  end if;

  if p_is_published is null or p_booking_mode is null then
    raise exception 'a page is published or not, and takes bookings one way'
      using errcode = '22023';
  end if;

  -- Named, so the form can say which field and why; the constraints stay the
  -- boundary.
  if wanted_slug is null or wanted_slug !~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$' then
    raise exception 'that is not an address a page can have'
      using errcode = 'RZS01';
  end if;

  if p_is_published
     and coalesce(nullif(pg_catalog.btrim(p_headline_tr), ''),
                  nullif(pg_catalog.btrim(p_headline_en), ''),
                  nullif(pg_catalog.btrim(p_headline_ar), '')) is null then
    raise exception 'a published page says something about the Property'
      using errcode = 'RZS03';
  end if;

  select * into previous
    from public.storefront_properties as listing
   where listing.property_id = target.id
     for update;

  begin
    insert into public.storefront_properties as listing
      (property_id, organization_id, slug, is_published,
       headline_tr, headline_en, headline_ar,
       description_tr, description_en, description_ar,
       city, country_code, check_in_time, check_out_time,
       cancellation_policy_tr, cancellation_policy_en, cancellation_policy_ar,
       booking_mode, updated_by, updated_at)
    values (
      target.id, target.organization_id, wanted_slug, p_is_published,
      nullif(pg_catalog.btrim(p_headline_tr), ''),
      nullif(pg_catalog.btrim(p_headline_en), ''),
      nullif(pg_catalog.btrim(p_headline_ar), ''),
      nullif(pg_catalog.btrim(p_description_tr), ''),
      nullif(pg_catalog.btrim(p_description_en), ''),
      nullif(pg_catalog.btrim(p_description_ar), ''),
      nullif(pg_catalog.btrim(p_city), ''),
      coalesce(nullif(pg_catalog.btrim(p_country_code), ''), 'TR'),
      coalesce(nullif(pg_catalog.btrim(p_check_in_time), ''), '14:00'),
      coalesce(nullif(pg_catalog.btrim(p_check_out_time), ''), '12:00'),
      nullif(pg_catalog.btrim(p_cancellation_policy_tr), ''),
      nullif(pg_catalog.btrim(p_cancellation_policy_en), ''),
      nullif(pg_catalog.btrim(p_cancellation_policy_ar), ''),
      p_booking_mode, app.current_user_id(), pg_catalog.now())
    on conflict (property_id) do update
      set slug = excluded.slug,
          is_published = excluded.is_published,
          headline_tr = excluded.headline_tr,
          headline_en = excluded.headline_en,
          headline_ar = excluded.headline_ar,
          description_tr = excluded.description_tr,
          description_en = excluded.description_en,
          description_ar = excluded.description_ar,
          city = excluded.city,
          country_code = excluded.country_code,
          check_in_time = excluded.check_in_time,
          check_out_time = excluded.check_out_time,
          cancellation_policy_tr = excluded.cancellation_policy_tr,
          cancellation_policy_en = excluded.cancellation_policy_en,
          cancellation_policy_ar = excluded.cancellation_policy_ar,
          booking_mode = excluded.booking_mode,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at;
  exception
    when unique_violation then
      -- Another Property already has that address.
      raise exception 'that address is taken'
        using errcode = 'RZS02';
  end;

  insert into audit.records
    (organization_id, actor_id, action, subject_type, subject_id, reason, context)
  values (
    target.organization_id, app.current_user_id(),
    'storefront.listing_saved', 'property', target.id, p_reason,
    pg_catalog.jsonb_build_object(
      'slug', wanted_slug,
      'published', p_is_published,
      'wasPublished', coalesce(previous.is_published, false),
      'bookingMode', p_booking_mode,
      'created', previous.property_id is null));

  slug := wanted_slug;
  is_published := p_is_published;
  -- Whether anything the page says moved. Who saved it and when are the
  -- audit record's to say, so they are not what "changed" means.
  select * into after_save
    from public.storefront_properties as listing
   where listing.property_id = target.id;
  changed := previous.property_id is null
          or (pg_catalog.to_jsonb(previous) - 'updated_by' - 'updated_at')
             is distinct from
             (pg_catalog.to_jsonb(after_save) - 'updated_by' - 'updated_at');
  return next;
end;
$$;

comment on function app.storefront_save_property_listing(uuid, text, boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) is
  'Creates or changes a Property''s public page and says so in audit.records. Asks reach, configuration.manage, the Configuration capability and (to publish) direct_booking before anything is read (ADR 0082).';

revoke execute on function app.storefront_save_property_listing(uuid, text, boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function app.storefront_save_property_listing(uuid, text, boolean, text, text, text, text, text, text, text, text, text, text, text, text, text, text, text) to ranza_app;

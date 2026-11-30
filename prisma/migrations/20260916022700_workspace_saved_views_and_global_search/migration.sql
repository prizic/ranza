-- Saved views (WL-S3-*, blueprint 4.6, ADR 0081).
--
-- Hand-written. Continues the lane range opened by 20260916022500.
--
-- Blueprint 4.6 lists "global search, command palette, recent records and saved
-- views" as what the shell offers. Search and the palette read tables that
-- exist and add nothing to the database (each read goes through the policies the
-- tables already carry, and the permissions are asked beside them: see
-- apps/operator-workspace/src/server/search.ts). Recent records are kept in the
-- browser and cleared at sign-out. Saved views are the one thing that needs a
-- table: a person's named filter on a list screen, which they may share with the
-- colleagues who reach the same Property.
--
-- A view stores filters, never rows: a shared view shows a colleague the same
-- QUESTION, and the answer is whatever that colleague may read. Nothing is
-- deleted: removing a view archives it.

-- A filter set is a flat object of short scalars. Not a place to keep a query, a
-- document or markup; at most twenty keys, each a word, each value a string of at
-- most 200 characters, a number or a boolean.
create function app.saved_view_filters_are_valid(filters jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.jsonb_typeof(filters) = 'object'
     and (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(filters)) <= 20
     and not exists (
       select 1
         from pg_catalog.jsonb_each(filters) as entry (filter_key, filter_value)
        where entry.filter_key !~ '^[a-zA-Z][a-zA-Z0-9_]{0,39}$'
           or pg_catalog.jsonb_typeof(entry.filter_value) not in ('string', 'number', 'boolean')
           or (pg_catalog.jsonb_typeof(entry.filter_value) = 'string'
               and (pg_catalog.char_length(entry.filter_value #>> '{}') > 200
                    or (entry.filter_value #>> '{}') ~ '[[:cntrl:]]')))
$$;

comment on function app.saved_view_filters_are_valid(jsonb) is
  'Whether a saved view''s filters are a flat object of at most twenty short scalars (WL-S3-02).';

create table public.workspace_saved_views (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  user_id uuid not null
    references public.users (id) on delete restrict on update no action,
  screen_segment text not null,
  name text not null,
  filters_json jsonb not null default '{}'::jsonb,
  is_shared boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workspace_saved_views_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id)
    on delete restrict on update no action,
  -- The list screens that offer views. A segment outside it names no screen.
  constraint workspace_saved_views_screen_known
    check (screen_segment in ('reservations', 'guests', 'finance', 'arrivals',
                              'departures', 'maintenance', 'housekeeping', 'rooms')),
  constraint workspace_saved_views_name_format
    check (name = btrim(name)
           and char_length(name) between 1 and 60
           and name !~ '[[:cntrl:]<>]'),
  constraint workspace_saved_views_filters_valid
    check (app.saved_view_filters_are_valid(filters_json))
);

-- A person's views on one screen at one Property have names that differ, among
-- the ones still in use.
create unique index workspace_saved_views_name_key
  on public.workspace_saved_views (user_id, property_id, screen_segment, name)
  where archived_at is null;

create index workspace_saved_views_shared_idx
  on public.workspace_saved_views (property_id, screen_segment)
  where is_shared and archived_at is null;

comment on table public.workspace_saved_views is
  'A named filter on a list screen, private to its author or shared with whoever reaches the Property. Filters, never rows. Archived, never deleted.';

alter table public.workspace_saved_views enable row level security;
alter table public.workspace_saved_views force row level security;

-- Reading: your own, and a colleague's that they shared, at a Property you
-- reach. Reach is the gate for both, so a person moved off a Property stops
-- reading the views that belonged to it.
create policy workspace_saved_views_read_own
  on public.workspace_saved_views for select
  to ranza_app
  using (
    user_id = app.current_user_id()
    and property_id in (select app.accessible_property_ids())
  );

create policy workspace_saved_views_read_shared
  on public.workspace_saved_views for select
  to ranza_app
  using (
    is_shared
    and archived_at is null
    and property_id in (select app.accessible_property_ids())
  );

create policy workspace_saved_views_insert
  on public.workspace_saved_views for insert
  to ranza_app
  with check (
    user_id = app.current_user_id()
    and property_id in (select app.accessible_property_ids())
  );

-- Only the author changes a view, so a shared one cannot be edited, un-shared
-- or archived by the colleague it was shared with.
create policy workspace_saved_views_update_own
  on public.workspace_saved_views for update
  to ranza_app
  using (
    user_id = app.current_user_id()
    and property_id in (select app.accessible_property_ids())
  )
  with check (
    user_id = app.current_user_id()
    and property_id in (select app.accessible_property_ids())
  );

-- Who a view belongs to, and where, are fixed at creation: the update names
-- neither column.
grant select (id, organization_id, property_id, user_id, screen_segment, name,
              filters_json, is_shared, archived_at, created_at, updated_at)
  on public.workspace_saved_views to ranza_app;
grant insert (organization_id, property_id, user_id, screen_segment, name,
              filters_json, is_shared)
  on public.workspace_saved_views to ranza_app;
grant update (name, filters_json, is_shared, archived_at, updated_at)
  on public.workspace_saved_views to ranza_app;

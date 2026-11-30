-- platform/tasks — work one department asks of another, the conversation about
-- it, and the note one shift leaves the next (blueprint 5.17, ADR 0074).
--
-- ON THE NUMBER. 019000 to 019400 belong to the files and tasks lane.
--
-- Owned by packages/platform/tasks (ADR 0008), and reusable, so it knows
-- nothing about what a task is ABOUT: `scope_id` is an opaque place inside the
-- Organization, `source_type` and `source_id` name whatever the host attached
-- the task to, `department_key` is one of seven work areas and no more. A task
-- coordinates work; it never owns the thing the work is on (blueprint 5.17).
--
-- THE GATES. Tasks is Platform Core: no Organization buys it and no Property
-- switches it on, so gates 1 to 3 are answered by app.has_organization_permission
-- (which asks whether the Organization is operating, and holds the Staff
-- Member's active role) and gate 4 is reach. Gate 5 is the permission. Three of
-- them, each its own so an Organization composes roles as it likes:
--   tasks.view      read tasks and their comments
--   tasks.manage    raise, work, assign and comment on tasks
--   tasks.handover  write a shift handover note and acknowledge another's
--
-- WHO WROTE IT is the database's to say. Author, creator, completer and
-- acknowledger are stamped by triggers from app.current_user_id() and appear in
-- no insert or update grant, so a request cannot put a colleague's name on a
-- note, and cannot acknowledge a handover as someone else.
--
-- No Prisma-generated section. A module that owns a schema reaches it with raw
-- SQL through its injected client, so prisma/schema.prisma models none of this.

create schema tasks;

comment on schema tasks is
  'Owned by packages/platform/tasks. Cross-department tasks, an append-only comment log and shift handover notes.';

-- ---------------------------------------------------------------------------
-- The permissions
-- ---------------------------------------------------------------------------

-- First, because staff_roles_permissions_are_known refuses a key the catalogue
-- does not hold (20260916002300).
insert into public.staff_permissions (key, module_key)
values ('tasks.view', 'platform_core'),
       ('tasks.manage', 'platform_core'),
       ('tasks.handover', 'platform_core')
on conflict (key) do nothing;

-- Owner, manager and front desk hold all three: the desk is where a shift ends
-- and begins. Housekeeping works the tasks it is given and reads them, and
-- writes no handover. There is no shipped role for maintenance (the Maintenance
-- screen is worked by whoever holds maintenance.manage), so none is named; an
-- Organization composes a role for it from these keys on purpose (ADR 0026).
-- Appended rather than assigned, for the reason 20260916004200 gives.
update public.staff_roles
   set permissions = permissions
         || array(select wanted from unnest(array['tasks.view', 'tasks.manage', 'tasks.handover']) as wanted
                   where wanted <> all (permissions)),
       updated_at = now()
 where organization_id is null
   and key in ('owner', 'manager', 'front_desk');

update public.staff_roles
   set permissions = permissions
         || array(select wanted from unnest(array['tasks.view', 'tasks.manage']) as wanted
                   where wanted <> all (permissions)),
       updated_at = now()
 where organization_id is null
   and key = 'housekeeping';

-- staff_roles is FORCE row level security and this migration brings no policy
-- for the statements above, so a migrating role that stopped bypassing it would
-- match nothing and say nothing. Asserted, as 20260916011100 does.
do $$
begin
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key in ('owner', 'manager', 'front_desk')
         and permissions @> array['tasks.view', 'tasks.manage', 'tasks.handover']) <> 3 then
    raise exception 'the tasks permissions did not reach owner, manager and front_desk';
  end if;
  if (select count(*) from public.staff_roles
       where organization_id is null
         and key = 'housekeeping'
         and permissions @> array['tasks.view', 'tasks.manage']
         and not 'tasks.handover' = any (permissions)) <> 1 then
    raise exception 'the tasks permissions did not reach housekeeping, or reached it too far';
  end if;
  if exists (select 1 from public.staff_roles
              where organization_id is null
                and key = 'finance'
                and permissions && array['tasks.view', 'tasks.manage', 'tasks.handover']) then
    raise exception 'a tasks permission reached the finance role, which no decision gave it';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reach
-- ---------------------------------------------------------------------------

-- A row with a place is reached by whoever reaches the place; a row with none
-- belongs to the whole Organization and is reached by whoever reaches all of
-- it, as a ledger entry with no Property is (app.has_organization_wide_reach).
-- An invoker: app.accessible_property_ids() and app.has_organization_wide_reach()
-- are the definers, so this reads nothing the caller may not.
create function tasks.reaches(target_organization_id uuid, target_scope_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select target_organization_id in (select app.accessible_organization_ids())
     and case
           when target_scope_id is null
             then app.has_organization_wide_reach(target_organization_id)
           else target_scope_id in (select app.accessible_property_ids())
         end;
$$;

comment on function tasks.reaches(uuid, uuid) is
  'Whether the acting Staff Member reaches a place in an Organization, or the whole of it when the place is null. A bound on rows; what they may do there is the permission.';

-- ---------------------------------------------------------------------------
-- A task
-- ---------------------------------------------------------------------------

create table tasks.items (
  id uuid primary key default gen_random_uuid(),

  -- Opaque tenancy scope, with no foreign key, exactly as notifications has.
  organization_id uuid not null,
  -- A place inside the Organization, or null for the whole of it.
  scope_id uuid,

  department_key text not null
    check (department_key in ('front_office', 'housekeeping', 'maintenance',
                              'food_and_beverage', 'finance', 'management',
                              'general')),

  title text not null
    check (char_length(btrim(title)) between 3 and 200),
  description text
    check (description is null or char_length(description) <= 4000),

  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'blocked', 'done', 'cancelled')),

  -- Why a task is stuck or was dropped, and nothing else carries one. A task is
  -- never silently abandoned: the reason is what the next person reads.
  status_reason text
    check (status_reason is null or char_length(btrim(status_reason)) between 3 and 500),

  due_at timestamptz,
  assignee_user_id uuid,

  -- Stamped by the trigger below, never supplied.
  created_by uuid not null,
  completed_at timestamptz,
  completed_by uuid,

  -- What the task is about, named by the host and opaque here. Both or neither.
  source_type text
    check (source_type is null or (source_type ~ '^[a-z][a-z0-9_]*$' and length(source_type) <= 80)),
  source_id uuid,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint items_id_organization_key unique (id, organization_id),
  constraint items_source_is_whole
    check ((source_type is null) = (source_id is null)),
  constraint items_reason_pairing
    check ((status in ('blocked', 'cancelled')) = (status_reason is not null)),
  constraint items_completion_pairing
    check ((status = 'done') = (completed_at is not null and completed_by is not null)
           and (status = 'done' or (completed_at is null and completed_by is null)))
);

create index items_board_idx
  on tasks.items (organization_id, status, department_key, due_at);
create index items_assignee_idx
  on tasks.items (assignee_user_id, status)
  where assignee_user_id is not null;

comment on table tasks.items is
  'Work one department asks of another (blueprint 5.17). Never deleted: a task that is no longer wanted is cancelled with a reason.';
comment on column tasks.items.source_id is
  'Whatever the host attached the task to. Opaque here: a task coordinates work and never owns the thing the work is on.';

-- The comment log. Every word on a task is kept as written, so that what the
-- night shift said is still what the morning shift reads.
create table tasks.comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  task_id uuid not null,
  author_user_id uuid not null,
  body text not null
    check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),

  constraint comments_task_fkey
    foreign key (task_id, organization_id)
    references tasks.items (id, organization_id) on delete restrict
);

create index comments_task_idx on tasks.comments (task_id, created_at);

comment on table tasks.comments is
  'Append-only. Written by whoever works the task; the author is the database''s to say.';

-- A note one shift leaves the next. Written once; only an acknowledgement is
-- ever added to it, and only once.
create table tasks.shift_handovers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  scope_id uuid,
  department_key text not null
    check (department_key in ('front_office', 'housekeeping', 'maintenance',
                              'food_and_beverage', 'finance', 'management',
                              'general')),
  shift_label text not null
    check (shift_label in ('morning', 'afternoon', 'night', 'general')),
  shift_date date not null,
  summary text not null
    check (char_length(btrim(summary)) between 1 and 4000),
  -- The tasks still open when the note was written, as ids. A snapshot, and a
  -- task that is finished afterwards stays named: the note records what was
  -- true when it was handed over.
  open_task_ids uuid[] not null default '{}'
    check (cardinality(open_task_ids) <= 100),
  authored_by uuid not null,
  acknowledged_by uuid,
  acknowledged_at timestamptz,
  created_at timestamptz not null default now(),

  constraint shift_handovers_acknowledgement_is_whole
    check ((acknowledged_by is null) = (acknowledged_at is null)),
  constraint shift_handovers_not_your_own
    check (acknowledged_by is null or acknowledged_by <> authored_by)
);

create index shift_handovers_recent_idx
  on tasks.shift_handovers (organization_id, shift_date desc, created_at desc);

comment on table tasks.shift_handovers is
  'A note one shift leaves the next. The body is never rewritten; an acknowledgement by a different Staff Member is stamped once.';

-- ---------------------------------------------------------------------------
-- History is not rewritten
-- ---------------------------------------------------------------------------

-- A trigger, not only a missing grant: the grant stops a role, the trigger stops
-- everybody, including the owner that a migration runs as.
create function tasks.forbid_rewrite()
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

create trigger comments_append_only
  before update or delete or truncate on tasks.comments
  for each statement
  execute function tasks.forbid_rewrite();

create function tasks.forbid_removal()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  raise exception '% are never removed', tg_table_name
    using errcode = '42501';
end;
$$;

create trigger items_never_removed
  before delete or truncate on tasks.items
  for each statement
  execute function tasks.forbid_removal();

create trigger shift_handovers_never_removed
  before delete or truncate on tasks.shift_handovers
  for each statement
  execute function tasks.forbid_removal();

-- ---------------------------------------------------------------------------
-- A task is stamped, and moves only along the lines drawn
-- ---------------------------------------------------------------------------

--   open -> in_progress | blocked | done | cancelled
--   in_progress -> open | blocked | done | cancelled
--   blocked -> open | in_progress | cancelled
--   done | cancelled -> open        (reopened; nothing else leaves them)
--
-- A check constraint cannot see two states at once, which is why this is a
-- trigger. It fires for the owner as well.
create function tasks.item_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
begin
  if tg_op = 'INSERT' then
    if acting is null then
      raise exception 'raising a task requires an acting Staff Member'
        using errcode = '42501';
    end if;
    new.status := 'open';
    new.status_reason := null;
    new.created_by := acting;
    new.completed_at := null;
    new.completed_by := null;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if new.organization_id is distinct from old.organization_id
     or new.scope_id is distinct from old.scope_id
     or new.department_key is distinct from old.department_key
     or new.created_by is distinct from old.created_by
     or new.source_type is distinct from old.source_type
     or new.source_id is distinct from old.source_id
     or new.created_at is distinct from old.created_at then
    raise exception 'where a task belongs, who raised it and what it is about are never rewritten'
      using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not (
         (old.status = 'open' and new.status in ('in_progress', 'blocked', 'done', 'cancelled'))
      or (old.status = 'in_progress' and new.status in ('open', 'blocked', 'done', 'cancelled'))
      or (old.status = 'blocked' and new.status in ('open', 'in_progress', 'cancelled'))
      or (old.status in ('done', 'cancelled') and new.status = 'open')
    ) then
      raise exception 'a task cannot go from % to %', old.status, new.status
        using errcode = '55000';
    end if;

    if new.status = 'done' then
      if acting is null then
        raise exception 'completing a task requires an acting Staff Member'
          using errcode = '42501';
      end if;
      new.completed_at := now();
      new.completed_by := acting;
    else
      new.completed_at := null;
      new.completed_by := null;
    end if;

    if new.status not in ('blocked', 'cancelled') then
      new.status_reason := null;
    end if;
  else
    -- A task that stays where it is keeps its reason and its completion.
    new.completed_at := old.completed_at;
    new.completed_by := old.completed_by;
    if new.status_reason is distinct from old.status_reason then
      raise exception 'a reason is given when a task moves, not afterwards'
        using errcode = '23514';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger items_are_stamped
  before insert or update on tasks.items
  for each row execute function tasks.item_is_stamped();

-- An assignee reaches the place the task is at: an active membership in the
-- Organization that is Organization-wide, or an active assignment to the
-- place. Only when the assignee changes, so somebody whose reach is taken away
-- later stays on the tasks they had, and moving one of those is not refused for
-- it (the rule app.maintenance_assignee_reaches_the_property follows).
create function tasks.assignee_reaches_the_place()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.assignee_user_id is null then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.assignee_user_id is not distinct from old.assignee_user_id then
    return new;
  end if;

  if not exists (
    select 1
      from public.organization_memberships as membership
     where membership.user_id = new.assignee_user_id
       and membership.organization_id = new.organization_id
       and membership.status = 'active'
       and (
         membership.access_scope = 'organization_wide'
         or (
           new.scope_id is not null
           and exists (
             select 1
               from public.property_assignments as assignment
              where assignment.user_id = membership.user_id
                and assignment.organization_id = membership.organization_id
                and assignment.property_id = new.scope_id
                and assignment.status = 'active'
           )
         )
       )
  ) then
    raise exception using
      errcode = '23514',
      message = 'the assignee does not reach where this task is';
  end if;

  return new;
end;
$$;

create trigger items_assignee_reaches_the_place
  before insert or update of assignee_user_id on tasks.items
  for each row execute function tasks.assignee_reaches_the_place();

-- A comment's author is whoever is acting, and the comment is on a task the
-- commenter can see (the foreign key is checked as the table owner, so the
-- reach is asked here, as the commenter).
create function tasks.comment_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
begin
  if acting is null then
    raise exception 'commenting requires an acting Staff Member'
      using errcode = '42501';
  end if;
  new.author_user_id := acting;
  new.created_at := now();

  if not exists (
    select 1 from tasks.items as item
     where item.id = new.task_id
       and item.organization_id = new.organization_id
  ) then
    raise exception 'no such task here'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger comments_are_stamped
  before insert on tasks.comments
  for each row execute function tasks.comment_is_stamped();

-- ---------------------------------------------------------------------------
-- A handover is stamped, named for the tasks it carries, and acknowledged once
-- ---------------------------------------------------------------------------

create function tasks.handover_is_stamped()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting uuid := app.current_user_id();
  distinct_ids uuid[];
begin
  if acting is null then
    raise exception 'a handover requires an acting Staff Member'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.authored_by := acting;
    new.acknowledged_by := null;
    new.acknowledged_at := null;
    new.created_at := now();

    -- Every task named is one the author can see, in this Organization. The
    -- reach is asked as the author, so a note cannot carry a task they cannot
    -- read into a place that can.
    select coalesce(array_agg(distinct id), '{}') into distinct_ids
      from unnest(new.open_task_ids) as id;
    if cardinality(distinct_ids) <> cardinality(new.open_task_ids)
       or (select count(*) from tasks.items as item
            where item.id = any (distinct_ids)
              and item.organization_id = new.organization_id) <> cardinality(distinct_ids) then
      raise exception 'a handover names tasks that exist here, once each'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- An update is an acknowledgement and nothing else.
  if new.id is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.scope_id is distinct from old.scope_id
     or new.department_key is distinct from old.department_key
     or new.shift_label is distinct from old.shift_label
     or new.shift_date is distinct from old.shift_date
     or new.summary is distinct from old.summary
     or new.open_task_ids is distinct from old.open_task_ids
     or new.authored_by is distinct from old.authored_by
     or new.created_at is distinct from old.created_at then
    raise exception 'what a handover said is never rewritten'
      using errcode = '23514';
  end if;

  if old.acknowledged_by is not null then
    raise exception 'a handover is acknowledged once'
      using errcode = '55000';
  end if;

  if acting = old.authored_by then
    raise exception 'a handover is acknowledged by somebody other than its author'
      using errcode = '23514';
  end if;

  new.acknowledged_by := acting;
  new.acknowledged_at := now();
  return new;
end;
$$;

create trigger shift_handovers_are_stamped
  before insert or update on tasks.shift_handovers
  for each row execute function tasks.handover_is_stamped();

-- ---------------------------------------------------------------------------
-- Who may do what
-- ---------------------------------------------------------------------------

alter table tasks.items enable row level security;
alter table tasks.items force row level security;
alter table tasks.comments enable row level security;
alter table tasks.comments force row level security;
alter table tasks.shift_handovers enable row level security;
alter table tasks.shift_handovers force row level security;

create policy items_read
  on tasks.items for select
  to ranza_app
  using (
    tasks.reaches(organization_id, scope_id)
    and (
      app.has_organization_permission(organization_id, 'tasks.view')
      or app.has_organization_permission(organization_id, 'tasks.manage')
    )
  );

create policy items_insert
  on tasks.items for insert
  to ranza_app
  with check (
    tasks.reaches(organization_id, scope_id)
    and app.has_organization_permission(organization_id, 'tasks.manage')
  );

create policy items_update
  on tasks.items for update
  to ranza_app
  using (
    tasks.reaches(organization_id, scope_id)
    and app.has_organization_permission(organization_id, 'tasks.manage')
  )
  with check (
    tasks.reaches(organization_id, scope_id)
    and app.has_organization_permission(organization_id, 'tasks.manage')
  );

-- A comment is read by whoever reads its task, and written by whoever works it.
create policy comments_read
  on tasks.comments for select
  to ranza_app
  using (
    exists (
      select 1 from tasks.items as item
       where item.id = comments.task_id
         and item.organization_id = comments.organization_id)
  );

create policy comments_insert
  on tasks.comments for insert
  to ranza_app
  with check (
    app.has_organization_permission(organization_id, 'tasks.manage')
    and exists (
      select 1 from tasks.items as item
       where item.id = comments.task_id
         and item.organization_id = comments.organization_id)
  );

create policy shift_handovers_read
  on tasks.shift_handovers for select
  to ranza_app
  using (
    tasks.reaches(organization_id, scope_id)
    and (
      app.has_organization_permission(organization_id, 'tasks.view')
      or app.has_organization_permission(organization_id, 'tasks.handover')
    )
  );

create policy shift_handovers_insert
  on tasks.shift_handovers for insert
  to ranza_app
  with check (
    tasks.reaches(organization_id, scope_id)
    and app.has_organization_permission(organization_id, 'tasks.handover')
  );

create policy shift_handovers_acknowledge
  on tasks.shift_handovers for update
  to ranza_app
  using (
    tasks.reaches(organization_id, scope_id)
    and app.has_organization_permission(organization_id, 'tasks.handover')
  )
  with check (
    tasks.reaches(organization_id, scope_id)
    and app.has_organization_permission(organization_id, 'tasks.handover')
  );

grant usage on schema tasks to ranza_app;
revoke all on schema tasks from ranza_auth, ranza_worker;
revoke all on tasks.items, tasks.comments, tasks.shift_handovers
  from public, ranza_app, ranza_worker, ranza_auth;

grant execute on function tasks.reaches(uuid, uuid) to ranza_app;
revoke execute on function tasks.reaches(uuid, uuid) from public, ranza_auth, ranza_worker;

-- A policy bounds rows; a grant bounds columns (ADR 0012, amended). Where a
-- task is, what it is about and what department it is for are fixed when it is
-- raised; its creator, completion and times are the database's. A task starts
-- open, so status is in no insert grant.
grant select on tasks.items to ranza_app;
grant insert (organization_id, scope_id, department_key, title, description,
              priority, due_at, assignee_user_id, source_type, source_id)
  on tasks.items to ranza_app;
grant update (title, description, priority, status, status_reason, due_at,
              assignee_user_id)
  on tasks.items to ranza_app;

grant select on tasks.comments to ranza_app;
grant insert (organization_id, task_id, body) on tasks.comments to ranza_app;

grant select on tasks.shift_handovers to ranza_app;
grant insert (organization_id, scope_id, department_key, shift_label,
              shift_date, summary, open_task_ids)
  on tasks.shift_handovers to ranza_app;
-- The acknowledgement is stamped by the trigger from the acting user, so these
-- two columns are named in the grant only so that an UPDATE may touch them: the
-- values written are the database's.
grant update (acknowledged_by, acknowledged_at) on tasks.shift_handovers to ranza_app;

-- The trigger functions are invoked by the table, not called.
revoke execute on function tasks.forbid_rewrite() from public;
revoke execute on function tasks.forbid_removal() from public;
revoke execute on function tasks.item_is_stamped() from public;
revoke execute on function tasks.assignee_reaches_the_place() from public;
revoke execute on function tasks.comment_is_stamped() from public;
revoke execute on function tasks.handover_is_stamped() from public;

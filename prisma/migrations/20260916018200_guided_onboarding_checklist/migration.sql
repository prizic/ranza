-- The guided onboarding checklist (IMP-DEF-03, blueprint 19.2, ADR 0072).
--
-- Hand-written SQL beyond the table, which schema.prisma also models.
--
-- Two things tell somebody a Property is ready to go live: what the system can
-- see for itself (units exist, rates exist, a tax rule exists, an import
-- finished) and what only a person can attest (the day cut-off suits this
-- house, the integrations were tried). The first is computed when the page is
-- read and stored nowhere. This table holds the second: who owns a step, where
-- it stands, what blocks it, and who signed it off and when.

create table public.onboarding_checklist_items (
  id uuid not null default gen_random_uuid(),
  organization_id uuid not null,
  property_id uuid not null,
  step_key text not null,
  owner_user_id uuid,
  status text not null default 'not_started',
  blocker_note text,
  evidence_note text,
  completed_by uuid,
  completed_at timestamptz(6),
  created_at timestamptz(6) not null default current_timestamp,
  updated_at timestamptz(6) not null default current_timestamp,
  constraint onboarding_checklist_items_pkey primary key (id),
  constraint onboarding_checklist_items_step_check
    check (step_key in ('org_identity', 'units_configured', 'staff_and_roles', 'branding',
                        'rates_and_taxes', 'business_day_cutoff', 'data_imported',
                        'integrations_tested', 'go_live_approved')),
  constraint onboarding_checklist_items_status_check
    check (status in ('not_started', 'in_progress', 'blocked', 'completed')),
  constraint onboarding_checklist_items_blocker_check
    check ((status = 'blocked') = (blocker_note is not null)),
  constraint onboarding_checklist_items_notes_check
    check ((blocker_note is null or char_length(btrim(blocker_note)) between 3 and 500)
           and (evidence_note is null or char_length(btrim(evidence_note)) between 1 and 500)),
  -- A completed step says who and when; no other step does.
  constraint onboarding_checklist_items_completion_check
    check ((status = 'completed') = (completed_by is not null and completed_at is not null)),
  constraint onboarding_checklist_items_property_fkey
    foreign key (property_id, organization_id)
    references public.properties (id, organization_id) on delete restrict
);

create unique index onboarding_checklist_items_property_step_key
  on public.onboarding_checklist_items (property_id, step_key);

comment on table public.onboarding_checklist_items is
  'The person-attested half of the readiness checklist: owner, status, blocker and sign-off per step and Property. What the system can detect is computed when read, not stored.';

-- Sign-off is stamped from the request, never supplied, and the last step is
-- earned: a Property is not approved to go live while any other step is open.
create function public.onboarding_step_is_signed_off_by_its_actor()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();

  if new.status = 'completed' then
    if tg_op = 'INSERT' or old.status is distinct from 'completed' then
      new.completed_by := app.current_user_id();
      new.completed_at := now();
    else
      new.completed_by := old.completed_by;
      new.completed_at := old.completed_at;
    end if;
  else
    new.completed_by := null;
    new.completed_at := null;
  end if;

  if new.step_key = 'go_live_approved' and new.status = 'completed' and exists (
       select 1
         from unnest(array['org_identity', 'units_configured', 'staff_and_roles', 'branding',
                           'rates_and_taxes', 'business_day_cutoff', 'data_imported',
                           'integrations_tested']) as required (step_key)
        where not exists (
          select 1 from public.onboarding_checklist_items as item
           where item.property_id = new.property_id
             and item.step_key = required.step_key
             and item.status = 'completed')) then
    raise exception 'every other step must be signed off before go-live is approved'
      using errcode = 'RZT09';
  end if;

  return new;
end;
$$;

create trigger onboarding_checklist_items_signed_off
  before insert or update on public.onboarding_checklist_items
  for each row
  execute function public.onboarding_step_is_signed_off_by_its_actor();

alter table public.onboarding_checklist_items enable row level security;
alter table public.onboarding_checklist_items force row level security;

create policy onboarding_checklist_items_read_accessible_property
  on public.onboarding_checklist_items for select
  using (property_id in (select app.accessible_property_ids()));

create policy onboarding_checklist_items_insert_configuration
  on public.onboarding_checklist_items for insert
  with check (app.has_organization_permission(organization_id, 'configuration.manage')
              and property_id in (select app.accessible_property_ids()));

create policy onboarding_checklist_items_update_configuration
  on public.onboarding_checklist_items for update
  using (app.has_organization_permission(organization_id, 'configuration.manage')
         and property_id in (select app.accessible_property_ids()))
  with check (app.has_organization_permission(organization_id, 'configuration.manage')
              and property_id in (select app.accessible_property_ids()));

grant select on public.onboarding_checklist_items to ranza_app;
grant insert (organization_id, property_id, step_key, owner_user_id, status,
              blocker_note, evidence_note)
  on public.onboarding_checklist_items to ranza_app;
grant update (owner_user_id, status, blocker_note, evidence_note)
  on public.onboarding_checklist_items to ranza_app;

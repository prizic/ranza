-- The front desk closes only a settled Folio, whatever else it holds (FO-DIFF-02, ADR 0068).
--
-- Hand-written; this migration adds no table and no column.
--
-- ADR 0030: "a front-desk role may close a Folio only when its Stay has departed
-- and its balance is zero, or its Stay was withdrawn and it has no lines;
-- everything else stays finance.manage_folio's." Both halves were built, and
-- the second half undid the first. The shipped front_desk role holds
-- finance.manage_folio — it has to: that permission is also the mask that lets a
-- balance through on Departures, Today, the close of the day and analytics — and
-- app.front_desk_closes_only_a_settled_folio() returned early for any holder of
-- it. So the shipped front desk could close the Folio of a departed Guest who
-- still owed money, and could set a closed Folio back to open. The test that
-- proved the rule used a custom check-out-only role, which never held the
-- permission, so it proved the rule for a role nobody ships.
--
-- finance.manage_folio cannot be taken off front_desk without blinding four
-- screens, so it stops being the authority to override the rule. A new
-- permission is:
--
--   finance.close_folio   close a Folio whatever its balance, and open a closed
--                         one again.
--
-- Who holds it, and why that set:
--
--   - the shipped owner, manager and finance roles — the people ADR 0030 means
--     by "finance";
--   - every Organization-made role that holds finance.manage_folio and is not a
--     desk. A role is a desk when it can check somebody in or out. Those keep
--     the settled-only rule, which is what ADR 0030 says a front-desk role gets;
--     an Organization that wants one of them to override can grant the
--     permission, which is now a thing it can say.
--
-- The shipped front_desk role does not get it, and neither does any role that
-- merely closes at check-out.
--
-- Three things change, each on its own so a sabotage run can break one:
--
--   1. the catalogue and the grants above;
--   2. the trigger's exemption: finance.close_folio, not finance.manage_folio;
--   3. the policy: opening a closed Folio, and closing one at all without the
--      desk's own two commands, need finance.close_folio. A policy bounds rows,
--      so the trigger remains what reads the lines.
--
-- Nothing is rewritten: no Folio, no line, no role of an existing member
-- changes except by gaining a permission it did not have.

-- ---------------------------------------------------------------------------
-- The permission
-- ---------------------------------------------------------------------------

insert into public.staff_permissions (key, module_key) values
  ('finance.close_folio', 'billing_folios');

update public.staff_roles
   set permissions = array_append(permissions, 'finance.close_folio'),
       updated_at = now()
 where not ('finance.close_folio' = any (permissions))
   and (
     (organization_id is null and key in ('owner', 'manager', 'finance'))
     or (
       organization_id is not null
       and 'finance.manage_folio' = any (permissions)
       and not ('front_desk.check_out' = any (permissions))
       and not ('front_desk.check_in' = any (permissions))
     )
   );

-- ---------------------------------------------------------------------------
-- The trigger
-- ---------------------------------------------------------------------------

-- 20260916008300's body with one word changed: the permission that exempts a
-- closer from the settled-only rule. The advisory lock, the in-house refusal
-- and the rule itself are exactly as they were.
create or replace function app.front_desk_closes_only_a_settled_folio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stay_status text;
  lines integer;
  balance bigint;
begin
  if new.status <> 'closed' or old.status <> 'open' then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(1, pg_catalog.hashtext(new.stay_id::text));

  select stay.status into stay_status
  from public.stays as stay
  where stay.id = new.stay_id;

  if stay_status = 'in_house' then
    raise exception 'a Folio stays open while its Guest is in house'
      using errcode = '55000';
  end if;

  if app.has_organization_permission(new.organization_id, 'finance.close_folio') then
    return new;
  end if;

  select count(*), coalesce(sum(line.amount_minor), 0)
    into lines, balance
  from public.folio_lines as line
  where line.folio_id = new.id;

  if not ((stay_status = 'departed' and balance = 0)
          or (stay_status = 'cancelled' and lines = 0)) then
    raise exception 'only a settled Folio of a Stay that has ended may be closed from the front desk'
      using errcode = '55000';
  end if;

  return new;
end;
$$;

comment on function app.front_desk_closes_only_a_settled_folio() is
  'Every closure of a Folio takes its Stay''s advisory lock, so it serialises with a charge (MT-S5-10). A Folio whose Guest is in house is not closed by anybody (FO-S5-01, ADR 0038). Without finance.close_folio, a Folio may be closed only when its Stay has departed and its balance is zero, or its Stay was withdrawn and it has no lines (PRE-03, FO-DIFF-02).';

-- ---------------------------------------------------------------------------
-- The policy
-- ---------------------------------------------------------------------------

-- A holder of finance.close_folio may move a Folio either way. A desk — a role
-- that can check somebody in or out — may only close one, and the trigger above
-- says which. finance.manage_folio no longer appears: it is what a role reads
-- money with, and reading money is not writing a Folio.
drop policy folios_update_finance on public.folios;
create policy folios_update_finance
  on public.folios for update
  using (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and (app.has_organization_permission(organization_id, 'finance.close_folio')
         or app.has_organization_permission(organization_id, 'front_desk.check_out')
         or app.has_organization_permission(organization_id, 'front_desk.check_in'))
  )
  with check (
    app.can_use_capability(property_id, 'billing_folios', 'finance')
    and (app.has_organization_permission(organization_id, 'finance.close_folio')
         or (status = 'closed'
             and (app.has_organization_permission(organization_id, 'front_desk.check_out')
                  or app.has_organization_permission(organization_id, 'front_desk.check_in'))))
  );

comment on policy folios_update_finance on public.folios is
  'finance.close_folio moves a Folio either way. A desk (check-in or check-out) may only close one, and folios_front_desk_closes_only_a_settled_folio says which (ADR 0030, FO-DIFF-02).';

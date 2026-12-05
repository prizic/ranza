-- Two alerts that were owed and never sent: a Resident is told their instalment
-- is overdue (NT-DEF-02), and the people who reorder are told an item reached
-- its reorder level (INV-DEF-03, ADR 0087).
--
-- Both are the worker's. Neither asks a Staff Member anything, so neither is
-- granted to a request role: what is asked is who must be written to, and the
-- answer carries an address that exists only so the message can be addressed.

-- ---------------------------------------------------------------------------
-- A Resident, told their instalment is overdue
-- ---------------------------------------------------------------------------

-- The same definition of "overdue" as the guardian's (app.guardian_alert_candidates,
-- ADR 0059, ADR 0073) because it is the same fact: app.payment_plan_standing()
-- says so. Written to the Resident themselves, at the address the desk holds for
-- the Guest, by email and by sms where there is a number.
--
-- A Resident is told when all of these hold, and each is a clause:
--
--   a Resident   a Stay of a Resident, current, with a booking
--   reachable    the Guest has an email or a phone, and is not anonymized
--   a gate       the Property keeps billing, which also asks whether the
--                Organization is operating
--   recent       thirty days after it falls due and not after. Without a bound
--                the first pass after this ships would write to every Resident
--                once per historic overdue instalment, which is the mistake
--                20260916018900 corrected for guardians
--   not yet      no message for this instalment has been queued, on any channel.
--                The queue's own key makes a second impossible; asking here
--                keeps the worker from re-deciding the same cause every pass
--
-- Executable by nobody: the two functions the worker calls ask it.
create function app.resident_overdue_alert_candidates(target_organization uuid default null)
returns table (
  subject_id text,
  organization_id uuid,
  property_id uuid,
  stay_id uuid,
  organization_name text,
  locale text,
  resident_name text,
  resident_email text,
  resident_phone text,
  amount_minor bigint,
  currency text,
  due_on date
)
language sql
stable
security definer
set search_path = ''
as $$
  with resident as (
    select stay.id as stay_id, stay.organization_id, stay.property_id,
           stay.reservation_id,
           organization.name as organization_name,
           organization.default_locale as locale,
           guest.full_name as resident_name,
           guest.email as resident_email,
           guest.phone as resident_phone
      from public.stays as stay
      join public.organizations as organization
        on organization.id = stay.organization_id
      join public.reservations as reservation
        on reservation.id = stay.reservation_id
      join public.guests as guest
        on guest.id = reservation.guest_id
       and guest.organization_id = stay.organization_id
     where stay.stay_type = 'resident'
       and stay.status in ('reserved', 'in_house')
       and guest.anonymized_at is null
       and (guest.email is not null or guest.phone is not null)
       and (target_organization is null
            or stay.organization_id = target_organization)
  )
  select standing.instalment_id::text,
         resident.organization_id, resident.property_id, resident.stay_id,
         resident.organization_name, resident.locale, resident.resident_name,
         resident.resident_email, resident.resident_phone,
         standing.outstanding_minor, standing.currency, standing.due_on
    from resident
   cross join lateral app.payment_plan_standing(
          resident.property_id, resident.reservation_id) as standing
   where standing.reservation_id = resident.reservation_id
     and standing.state = 'overdue'
     and standing.due_on >= app.property_today(resident.property_id) - 30
     and app.capability_is_available(
           resident.property_id, 'billing_folios', 'finance')
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = resident.organization_id
          and message.idempotency_key like
              'overdue\_instalment:' || standing.instalment_id::text || ':%')
$$;

comment on function app.resident_overdue_alert_candidates(uuid) is
  'The one definition of which Resident is to be told an instalment is overdue, each once. Granted to nobody; asked by the two worker functions (NT-DEF-02, ADR 0087).';

revoke execute on function app.resident_overdue_alert_candidates(uuid) from public;
revoke execute on function app.resident_overdue_alert_candidates(uuid) from ranza_app;
revoke execute on function app.resident_overdue_alert_candidates(uuid) from ranza_auth;
revoke execute on function app.resident_overdue_alert_candidates(uuid) from ranza_worker;

-- Which Organizations have somebody to write to: ids and nothing else, because
-- the worker cannot scope itself to an Organization before it knows which one
-- has work (ADR 0018).
create function app.organizations_with_resident_overdue_alerts_due()
returns table (organization_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct due.organization_id
    from app.resident_overdue_alert_candidates() as due
$$;

comment on function app.organizations_with_resident_overdue_alerts_due() is
  'The Organizations with a Resident to be told an instalment is overdue: ids only, and executable by ranza_worker alone (NT-DEF-02).';

revoke execute on function app.organizations_with_resident_overdue_alerts_due() from public;
revoke execute on function app.organizations_with_resident_overdue_alerts_due() from ranza_app;
revoke execute on function app.organizations_with_resident_overdue_alerts_due() from ranza_auth;
grant execute on function app.organizations_with_resident_overdue_alerts_due() to ranza_worker;

-- What the worker is to write, for the one Organization its transaction is
-- scoped to. The Resident's address is in the row because the message is
-- addressed to it, and nowhere else.
create function app.resident_overdue_alerts_pending()
returns table (
  subject_id text,
  organization_id uuid,
  organization_name text,
  locale text,
  resident_name text,
  resident_email text,
  resident_phone text,
  amount_minor bigint,
  currency text,
  due_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading what a Resident is to be told requires a worker context'
      using errcode = '42501';
  end if;

  return query
  select due.subject_id, due.organization_id, due.organization_name,
         due.locale, due.resident_name, due.resident_email,
         due.resident_phone, due.amount_minor, due.currency, due.due_on
    from app.resident_overdue_alert_candidates(acting_organization) as due
   order by due.due_on, due.subject_id
   limit 200;
end;
$$;

comment on function app.resident_overdue_alerts_pending() is
  'What the Residents of one Organization are to be told about overdue instalments, with the contact to tell them at. Inside the worker''s Organization context; executable by ranza_worker alone (NT-DEF-02, ADR 0087).';

revoke execute on function app.resident_overdue_alerts_pending() from public;
revoke execute on function app.resident_overdue_alerts_pending() from ranza_app;
revoke execute on function app.resident_overdue_alerts_pending() from ranza_auth;
grant execute on function app.resident_overdue_alerts_pending() to ranza_worker;

-- ---------------------------------------------------------------------------
-- The people who reorder, told an item reached its reorder level
-- ---------------------------------------------------------------------------

-- Read by the handler of inventory.low_stock_reached (20260916019600), inside
-- the Organization context its transaction was scoped to. The event's payload is
-- whatever any member chose to publish, so what is read is the movement it
-- names and nothing it claims: the item, the place and the Property come from
-- the ledger row, and the quantity is what the ledger sums to now. An item that
-- has been restocked since the event is no longer low, and nobody is written to
-- about a shelf that is full.
--
-- Who is written to is each Staff Member who could act on it, and every
-- clause is one:
--
--   a role       an active membership in an active role holding
--                inventory.manage, the permission that orders stock. view is
--                for reading and adjust is for counting a shelf, and neither
--                reorders
--   reach        an organization-wide membership, or an active assignment to
--                the Property the stock is held at
--   a person     the user is active, and has an address
--   a gate       the Property keeps inventory, which also asks whether the
--                Organization is operating
--
-- One row per recipient, so the handler queues one message each, and a person
-- who is told once is never told again for the same movement.
create function app.inventory_low_stock_alert_targets(
  p_organization_id uuid,
  p_movement_id uuid
)
returns table (
  user_id uuid,
  recipient_email text,
  organization_name text,
  locale text,
  property_name text,
  item_name text,
  item_sku text,
  uom text,
  location_name text,
  on_hand_milli bigint,
  reorder_level_milli bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  acting_organization uuid := app.worker_organization_id();
begin
  if acting_organization is null then
    raise exception 'reading who is told of low stock requires a worker context'
      using errcode = '42501';
  end if;
  if p_organization_id is distinct from acting_organization then
    raise exception 'that movement belongs to another Organization'
      using errcode = '42501';
  end if;

  return query
  with moved as (
    select movement.scope_id, movement.item_id, movement.location_id
      from inventory.movements as movement
     where movement.id = p_movement_id
       and movement.organization_id = p_organization_id
  ),
  stock as (
    select moved.scope_id, item.name as item_name, item.sku as item_sku,
           item.uom as uom, item.reorder_level_milli as reorder_level_milli,
           place.name as location_name,
           (select coalesce(sum(held.delta_milli), 0)::bigint
              from inventory.movements as held
             where held.organization_id = p_organization_id
               and held.item_id = moved.item_id
               and held.location_id = moved.location_id) as on_hand_milli
      from moved
      join inventory.items as item
        on item.organization_id = p_organization_id
       and item.id = moved.item_id
      join inventory.locations as place
        on place.organization_id = p_organization_id
       and place.id = moved.location_id
     where item.is_active
       and item.reorder_level_milli > 0
  )
  select membership.user_id,
         staff.email,
         organization.name,
         organization.default_locale,
         property.name,
         stock.item_name, stock.item_sku, stock.uom, stock.location_name,
         stock.on_hand_milli, stock.reorder_level_milli
    from stock
    join public.properties as property
      on property.id = stock.scope_id
     and property.organization_id = p_organization_id
     and property.status = 'active'
    join public.organizations as organization
      on organization.id = p_organization_id
    join public.organization_memberships as membership
      on membership.organization_id = p_organization_id
     and membership.status = 'active'
    join public.staff_roles as role
      on role.scope_id = membership.role_scope_id
     and role.key = membership.role
     and role.status = 'active'
     and 'inventory.manage' = any (role.permissions)
    join public.users as staff
      on staff.id = membership.user_id
     and staff.status = 'active'
   where stock.on_hand_milli <= stock.reorder_level_milli
     and pg_catalog.btrim(staff.email) <> ''
     and app.organization_is_operating(p_organization_id)
     and app.capability_is_available(stock.scope_id, 'inventory', 'inventory')
     and (membership.access_scope = 'organization_wide'
          or exists (
            select 1 from public.property_assignments as assignment
             where assignment.property_id = stock.scope_id
               and assignment.user_id = membership.user_id
               and assignment.status = 'active'))
   order by membership.user_id;
end;
$$;

comment on function app.inventory_low_stock_alert_targets(uuid, uuid) is
  'The Staff Members to tell that the item of a movement is at or under its reorder level, with what to tell them. Read from the ledger row, not the event. Inside the worker''s Organization context; executable by ranza_worker alone (INV-DEF-03, ADR 0087).';

revoke execute on function app.inventory_low_stock_alert_targets(uuid, uuid) from public;
revoke execute on function app.inventory_low_stock_alert_targets(uuid, uuid) from ranza_app;
revoke execute on function app.inventory_low_stock_alert_targets(uuid, uuid) from ranza_auth;
grant execute on function app.inventory_low_stock_alert_targets(uuid, uuid) to ranza_worker;

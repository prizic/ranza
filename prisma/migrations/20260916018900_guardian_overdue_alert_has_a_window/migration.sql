-- An overdue instalment is written to a guardian for thirty days after it falls
-- due, and not after.
--
-- Without a bound the first pass after this ships would write to every
-- guardian once per historic overdue instalment, and guardian_alerts defaults
-- to on for every Resident already booked: one text message each, about a
-- payment a family may settled with the desk months ago. Leave decisions and
-- nights missed already have a window (three days); this gives the third kind
-- one. An instalment more than a month late is the desk's to chase, in person,
-- with the Resident's Folio open.
--
-- A correction and not an edit of 20260916018600: create or replace keeps the
-- grants, which are nobody's (the worker reaches it only through
-- app.guardian_alerts_pending()).
CREATE OR REPLACE FUNCTION app.guardian_alert_candidates(target_organization uuid DEFAULT NULL::uuid)
 RETURNS TABLE(kind text, subject_id text, organization_id uuid, property_id uuid, stay_id uuid, organization_name text, locale text, resident_name text, guardian_name text, guardian_phone text, guardian_email text, amount_minor bigint, currency text, due_on date, leave_status text, from_night date, to_night date, night date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with guardian as (
    select stay.id as stay_id, stay.organization_id, stay.property_id,
           stay.reservation_id, stay.status as stay_status,
           organization.name as organization_name,
           organization.default_locale as locale,
           guest.full_name as resident_name,
           particulars.guardian_name, particulars.guardian_phone,
           particulars.guardian_email
      from public.stays as stay
      join public.organizations as organization
        on organization.id = stay.organization_id
      join public.reservations as reservation
        on reservation.id = stay.reservation_id
      join public.guests as guest
        on guest.id = reservation.guest_id
       and guest.organization_id = stay.organization_id
      join public.guest_particulars as particulars
        on particulars.guest_id = guest.id
       and particulars.organization_id = stay.organization_id
     where stay.stay_type = 'resident'
       and stay.status in ('reserved', 'in_house')
       and particulars.guardian_alerts
       and (particulars.guardian_email is not null
            or particulars.guardian_phone is not null)
       and (target_organization is null
            or stay.organization_id = target_organization)
  )
  select 'instalment_overdue', standing.instalment_id::text,
         guardian.organization_id, guardian.property_id, guardian.stay_id,
         guardian.organization_name, guardian.locale, guardian.resident_name,
         guardian.guardian_name, guardian.guardian_phone, guardian.guardian_email,
         standing.outstanding_minor, standing.currency, standing.due_on,
         null::text, null::date, null::date, null::date
    from guardian
   cross join lateral app.payment_plan_standing(
          guardian.property_id, guardian.reservation_id) as standing
   where standing.reservation_id = guardian.reservation_id
     and standing.state = 'overdue'
     and standing.due_on >= app.property_today(guardian.property_id) - 30
     and app.capability_is_available(
           guardian.property_id, 'billing_folios', 'finance')
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = guardian.organization_id
          and message.idempotency_key like
              'guardian\_overdue\_v1:' || standing.instalment_id::text || ':%')

  union all

  select 'leave_decided', request.id::text,
         guardian.organization_id, guardian.property_id, guardian.stay_id,
         guardian.organization_name, guardian.locale, guardian.resident_name,
         guardian.guardian_name, guardian.guardian_phone, guardian.guardian_email,
         null::bigint, null::text, null::date,
         request.status, request.from_night, request.to_night, null::date
    from guardian
    join public.attendance_leave_requests as request
      on request.stay_id = guardian.stay_id
     and request.status in ('approved', 'declined')
     and request.decided_at > now() - interval '3 days'
   where app.capability_is_available(
           guardian.property_id, 'front_office', 'attendance')
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = guardian.organization_id
          and message.idempotency_key like
              'guardian\_leave\_v1:' || request.id::text || ':%')

  union all

  select 'absence', guardian.stay_id::text || ':' || latest.night::text,
         guardian.organization_id, guardian.property_id, guardian.stay_id,
         guardian.organization_name, guardian.locale, guardian.resident_name,
         guardian.guardian_name, guardian.guardian_phone, guardian.guardian_email,
         null::bigint, null::text, null::date,
         null::text, null::date, null::date, latest.night
    from guardian
    cross join lateral (
      select distinct on (mark.night) mark.night, mark.status
        from public.attendance_marks as mark
       where mark.stay_id = guardian.stay_id
         and mark.night >= app.property_today(guardian.property_id) - 3
       order by mark.night, mark.id desc
    ) as latest
   where guardian.stay_status = 'in_house'
     and latest.status = 'absent'
     and app.capability_is_available(
           guardian.property_id, 'front_office', 'attendance')
     and not exists (
       select 1 from public.attendance_leaves as leave
        where leave.stay_id = guardian.stay_id
          and leave.status <> 'cancelled'
          and latest.night between leave.from_night and leave.to_night)
     and not exists (
       select 1 from notifications.messages as message
        where message.organization_id = guardian.organization_id
          and message.idempotency_key like
              'guardian\_absent\_v1:' || guardian.stay_id::text || ':'
              || latest.night::text || ':%')
$function$;

-- A Resident withdrawing a request for nights away asked who they were only
-- through app.resident_own_stay(), which asks it of the acting user inside. The
-- definer sweep in tests/database/insert_grants.test.sql reads each writer's own
-- body for the question and cannot see into a callee, which is the right way
-- round: a writer that does not say who may call it is one a later edit to its
-- helper could leave open without anybody reading this function again.
--
-- A correction and not an edit of 20260916018500: the same signature, the same
-- result, and the question asked first, where this function can be read on its
-- own. create or replace keeps the grants, which are still ranza_app alone.
create or replace function app.resident_withdraw_leave_request(
  target_stay_id uuid,
  target_request_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  own record;
  moved integer;
begin
  if app.current_user_id() is null then
    raise exception 'withdrawing a request requires a signed-in Resident'
      using errcode = 'RZR01';
  end if;

  select * into own from app.resident_own_stay(target_stay_id);
  if not found then
    raise exception 'that Stay cannot withdraw a request'
      using errcode = 'RZR01';
  end if;

  update public.attendance_leave_requests as request
     set status = 'withdrawn', decided_at = now()
   where request.id = target_request_id
     and request.stay_id = own.stay_id
     and request.status = 'requested';
  get diagnostics moved = row_count;
  if moved = 0 then
    raise exception 'that request cannot be withdrawn'
      using errcode = 'RZR05';
  end if;
end;
$$;

-- The chart of accounts exists once something has posted. An Organization whose
-- first act is an adjusting entry has none, so the account picker had nothing to
-- offer and the person who keeps the books was stopped before the first line.
--
-- app.open_chart_of_accounts() makes the standard chart for the caller's own
-- Organization, on the same four gates as every other act on the books, and does
-- nothing when the chart is already there. It adds no account an Organization
-- does not already get the first time anything posts.

create function app.open_chart_of_accounts(p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.current_user_id() is null
     or not finance.caller_keeps_the_books(p_organization_id, 'finance.manage_accounting') then
    raise exception 'the chart of accounts cannot be opened there'
      using errcode = '42501';
  end if;

  perform finance.ensure_default_accounts(p_organization_id);
end;
$$;

comment on function app.open_chart_of_accounts(uuid) is
  'Creates the standard chart of accounts for an Organization that has none, and changes nothing when it exists. Needs finance.manage_accounting, whole-Organization reach and the finance capability.';

revoke execute on function app.open_chart_of_accounts(uuid) from public;
grant execute on function app.open_chart_of_accounts(uuid) to ranza_app;

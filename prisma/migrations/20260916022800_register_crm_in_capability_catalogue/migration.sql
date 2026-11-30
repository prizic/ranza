-- Register CRM (ADR 0080) in the capability catalogue introduced by ADR 0081
-- (WL-S2-05), so an Organization entitled to crm may switch it per Property
-- from Configuration.

insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('crm', 'crm', true)
on conflict (module_key, capability_key) do nothing;

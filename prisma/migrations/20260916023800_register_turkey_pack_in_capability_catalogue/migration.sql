-- Register the Turkey regional capability pack (ADR 0083) in the capability
-- catalogue introduced by ADR 0081 (WL-S2-05), so an Organization entitled to
-- turkey_pack may switch it per Property from Configuration.

insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('turkey_pack', 'turkey_pack', true)
on conflict (module_key, capability_key) do nothing;

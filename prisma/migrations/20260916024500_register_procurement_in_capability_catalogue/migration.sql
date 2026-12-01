-- Register procurement (ADR 0076) in the capability catalogue introduced by
-- ADR 0081 (WL-S2-05), so an Organization entitled to procurement may switch it
-- per Property from Configuration.
--
-- Its own migration, and numbered after the catalogue's: the catalogue is made
-- by 20260916022600, which sorts after the procurement migrations, so the row
-- cannot be written where the rest of the module is without failing on a
-- database built from scratch.

insert into public.capability_catalogue (module_key, capability_key, can_be_switched_off)
values ('procurement', 'procurement', true)
on conflict (module_key, capability_key) do nothing;

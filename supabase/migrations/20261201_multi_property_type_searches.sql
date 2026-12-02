-- Additive migration. Preserve historic scalar values, contracts and matches.
alter table public.lead_intake add column if not exists desired_property_types text[];
alter table public.temporary_demands add column if not exists property_types text[];
alter table public.temporary_demands drop constraint if exists temporary_demands_property_type_check;
alter table public.temporary_demands add constraint temporary_demands_property_type_check
 check (property_type = any(array['casa','departamento','cabana','habitacion','ph']));
alter table public.temporary_properties drop constraint if exists temporary_properties_property_type_check;
alter table public.temporary_properties add constraint temporary_properties_property_type_check
 check (property_type = any(array['casa','departamento','cabana','habitacion','ph']));
alter table public.temporary_demands add constraint temporary_demands_property_types_valid
 check (property_types is null or (cardinality(property_types) between 1 and 5 and property_types <@ array['casa','departamento','cabana','habitacion','ph']::text[]));

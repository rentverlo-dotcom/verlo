-- Independent price estimate; no existing data or status changes.
alter table public.caucion_applications
 add column if not exists applicant_dni text check (applicant_dni is null or applicant_dni ~ '^[0-9]{6,9}$'),
 add column if not exists initial_quote_required boolean not null default false,
 add column if not exists initial_quote_id uuid,
 add column if not exists initial_quote_amount_ars numeric(14,2),
 add column if not exists initial_quote_status text,
 add column if not exists initial_quote_valid_until timestamptz,
 add column if not exists initial_quote_offered_at timestamptz,
 add column if not exists initial_quote_decided_at timestamptz;
alter table public.caucion_applications add constraint caucion_initial_quote_consistency check (
 (initial_quote_id is null and initial_quote_amount_ars is null and initial_quote_status is null and initial_quote_valid_until is null and initial_quote_offered_at is null and initial_quote_decided_at is null)
 or (initial_quote_id is not null and initial_quote_amount_ars is not null and initial_quote_amount_ars>0 and initial_quote_status is not null and initial_quote_status in ('offered','accepted','declined') and initial_quote_valid_until is not null and initial_quote_offered_at is not null and initial_quote_valid_until>initial_quote_offered_at and ((initial_quote_status='offered' and initial_quote_decided_at is null) or (initial_quote_status in ('accepted','declined') and initial_quote_decided_at is not null)))
);
alter table public.caucion_applications add constraint caucion_initial_quote_before_qualification check (
 status not in ('prequalified','alternative_offered') or
 ((not initial_quote_required and initial_quote_id is null) or initial_quote_status is not distinct from 'accepted')
);
notify pgrst,'reload schema';

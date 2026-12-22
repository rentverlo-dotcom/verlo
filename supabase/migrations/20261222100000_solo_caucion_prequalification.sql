-- Additive migration for the independent product only. No changes to traditional
-- matching, contracts, payments, Auth or the existing caucion_* flow.
begin;
alter table public.solo_caucion_requests
  add column application_purpose text not null default 'external_rental'
    check (application_purpose in ('external_rental','prequalification')),
  alter column property_address drop not null,
  alter column precontract_key drop not null,
  drop constraint solo_caucion_requests_check1,
  add constraint solo_caucion_external_address_check
    check (application_purpose <> 'external_rental' or property_address is not null),
  add constraint solo_caucion_documents_before_payment_check
    check (status not in ('payment_pending','payment_confirmed','issued') or
      (property_address is not null and precontract_key is not null and
        (employment_type = 'none' or proof_key is not null)));

create or replace function public.solo_caucion_audit() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  completing_documents boolean;
  terms_changed boolean;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'submitted' or new.revision <> 0 or new.updated_by <> new.user_id then
      raise exception 'invalid initial solo caucion';
    end if;
  else
    if new.user_id <> old.user_id or new.email <> old.email or
       new.application_purpose is distinct from old.application_purpose or new.revision <> old.revision + 1 then
      raise exception 'invalid solo caucion revision or ownership';
    end if;
    completing_documents := (
      new.updated_by = old.user_id
      and old.status in ('submitted','under_review','more_info_required','prequalified','quoted','quote_accepted')
      and (old.property_address is null or old.precontract_key is null or
        (old.employment_type <> 'none' and old.proof_key is null))
      and new.property_address is not null and new.precontract_key is not null
      and (new.employment_type = 'none' or new.proof_key is not null)
      and (new.status = old.status or new.status = 'submitted')
    );
    terms_changed := (
      new.rent_ars is distinct from old.rent_ars
      or new.expenses_ars is distinct from old.expenses_ars
      or new.duration_months is distinct from old.duration_months
      or (old.property_address is not null and new.property_address is distinct from old.property_address)
    );
    if terms_changed and (not completing_documents or new.status <> 'submitted' or
      new.approved_total_ars is not null or new.premium_ars is not null or new.quote_valid_until is not null
      or (old.precontract_key is not null and new.precontract_key is not distinct from old.precontract_key)) then
      raise exception 'changed rental terms require a fresh evaluation and precontract';
    end if;
    if not (
      completing_documents or
      (old.status = 'submitted' and new.status in ('under_review','more_info_required','prequalified','not_eligible','withdrawn')) or
      (old.status = 'under_review' and new.status in ('more_info_required','prequalified','not_eligible','withdrawn')) or
      (old.status = 'more_info_required' and new.status in ('submitted','under_review','prequalified','not_eligible','withdrawn')) or
      (old.status = 'prequalified' and new.status in ('quoted','more_info_required','not_eligible','withdrawn')) or
      (old.status = 'quoted' and new.status in ('quoted','quote_accepted','prequalified','withdrawn')) or
      (old.status = 'quote_accepted' and new.status in ('payment_pending','withdrawn')) or
      (old.status = 'payment_pending' and new.status in ('payment_confirmed','withdrawn')) or
      (old.status = 'payment_confirmed' and new.status in ('issued','payment_confirmed')) or
      (old.status = 'issued' and new.status = 'issued')
    ) then raise exception 'invalid solo caucion transition'; end if;
    if new.status = 'quote_accepted' and old.status <> 'quote_accepted' and
       (old.quote_valid_until is null or old.quote_valid_until <= now()) then
      raise exception 'expired quote';
    end if;
    if new.status in ('payment_confirmed','issued') and new.premium_ars is distinct from old.premium_ars then
      raise exception 'paid quote cannot change';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
commit;

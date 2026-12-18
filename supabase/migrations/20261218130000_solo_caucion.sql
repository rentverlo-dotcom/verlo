-- Separate product. No changes to lead_intake, matches, contracts, payments,
-- existing caucion_* tables, triggers, policies or partner membership.
begin;
create table public.solo_caucion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  email text not null,
  full_name text not null check (char_length(full_name) between 3 and 150),
  phone text not null check (char_length(phone) between 7 and 30),
  dni text not null check (dni ~ '^[0-9]{6,9}$'),
  cuit_cuil text not null check (cuit_cuil ~ '^[0-9]{11}$'),
  property_address text not null check (char_length(property_address) between 5 and 250),
  rent_ars numeric(14,2) not null check (rent_ars > 0),
  expenses_ars numeric(14,2) not null check (expenses_ars >= 0),
  income_ars numeric(14,2) not null check (income_ars >= 0),
  duration_months integer not null check (duration_months between 1 and 120),
  employment_type text not null check (employment_type in ('salary_receipt','monotributo','self_employed','other_formal','none')),
  co_income_ars numeric(14,2) check (co_income_ars >= 0),
  precontract_key text not null,
  proof_key text,
  supplemental_key text,
  policy_key text,
  consent_at timestamptz not null,
  consent_version text not null default 'solo-caucion-v1',
  status text not null default 'submitted' check (status in (
    'submitted','under_review','more_info_required','prequalified','quoted','quote_accepted',
    'payment_pending','payment_confirmed','issued','not_eligible','withdrawn'
  )),
  revision integer not null default 0 check (revision >= 0),
  partner_note text check (char_length(partner_note) <= 2000),
  approved_total_ars numeric(14,2) check (approved_total_ars > 0),
  premium_ars numeric(14,2) check (premium_ars > 0),
  quote_valid_until timestamptz,
  payment_confirmed_at timestamptz,
  payment_reference text check (char_length(payment_reference) <= 180),
  net_premium_ars numeric(14,2) check (net_premium_ars > 0 and net_premium_ars <= premium_ars),
  issued_at timestamptz,
  insurer_name text check (char_length(insurer_name) <= 150),
  policy_number text check (char_length(policy_number) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid not null references auth.users(id) on delete restrict,
  check (employment_type = 'none' or proof_key is not null),
  check (status not in ('prequalified','quoted','quote_accepted','payment_pending','payment_confirmed','issued') or approved_total_ars is not null),
  check (status not in ('quoted','quote_accepted','payment_pending','payment_confirmed','issued') or (premium_ars is not null and quote_valid_until is not null)),
  check (status not in ('payment_confirmed','issued') or (payment_confirmed_at is not null and payment_reference is not null)),
  check (status <> 'issued' or (issued_at is not null and insurer_name is not null and policy_number is not null and policy_key is not null))
);
-- One open request at a time; historical completed/rejected requests are retained.
create unique index solo_caucion_one_open_per_user on public.solo_caucion_requests(user_id)
  where status not in ('issued','not_eligible','withdrawn');
create index solo_caucion_user_recent on public.solo_caucion_requests(user_id,created_at desc);
create index solo_caucion_partner_queue on public.solo_caucion_requests(status,created_at desc);

create table public.solo_caucion_events (
  request_id uuid not null references public.solo_caucion_requests(id) on delete restrict,
  revision integer not null,
  status text not null,
  actor_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  primary key(request_id,revision)
);
create table public.solo_caucion_push_subscriptions (
  endpoint text primary key check (char_length(endpoint) <= 2048),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now()
);
create index solo_caucion_push_user on public.solo_caucion_push_subscriptions(user_id);
alter table public.solo_caucion_requests enable row level security;
alter table public.solo_caucion_events enable row level security;
alter table public.solo_caucion_push_subscriptions enable row level security;
revoke all on public.solo_caucion_requests,public.solo_caucion_events,public.solo_caucion_push_subscriptions from public,anon,authenticated;
grant select,insert,update on public.solo_caucion_requests to service_role;
grant select,insert on public.solo_caucion_events to service_role;
grant select,insert,update,delete on public.solo_caucion_push_subscriptions to service_role;

create function public.solo_caucion_audit() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'submitted' or new.revision <> 0 or new.updated_by <> new.user_id then
      raise exception 'invalid initial solo caucion';
    end if;
  else
    if new.user_id <> old.user_id or new.email <> old.email or new.revision <> old.revision + 1 then
      raise exception 'invalid solo caucion revision or ownership';
    end if;
    if not (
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
    if new.status = 'quote_accepted' and (old.quote_valid_until is null or old.quote_valid_until <= now()) then
      raise exception 'expired quote';
    end if;
    if new.status in ('payment_confirmed','issued') and new.premium_ars is distinct from old.premium_ars then
      raise exception 'paid quote cannot change';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
revoke all on function public.solo_caucion_audit() from public,anon,authenticated;
grant execute on function public.solo_caucion_audit() to service_role;
create trigger solo_caucion_prepare before insert or update on public.solo_caucion_requests
  for each row execute function public.solo_caucion_audit();
create function public.solo_caucion_log() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.solo_caucion_events(request_id,revision,status,actor_id)
  values (new.id,new.revision,new.status,new.updated_by);
  return new;
end $$;
revoke all on function public.solo_caucion_log() from public,anon,authenticated;
grant execute on function public.solo_caucion_log() to service_role;
create trigger solo_caucion_log after insert or update on public.solo_caucion_requests
  for each row execute function public.solo_caucion_log();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('solo-caucion-private','solo-caucion-private',false,3500000,array['application/pdf','image/jpeg','image/png']);
-- No anon/authenticated storage access. Only server-issued short-lived signed URLs.
commit;

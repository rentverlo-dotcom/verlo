-- Additive only. No changes to historical leads or conversion replay.
create table if not exists public.lead_meta_events (
  lead_id uuid primary key references public.lead_intake(id) on delete cascade,
  event_id text not null unique,
  status text not null check (status in ('pending','sent','failed','skipped')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  http_status integer
);
alter table public.lead_meta_events enable row level security;
revoke all on public.lead_meta_events from public, anon, authenticated;
grant select,insert,update,delete on public.lead_meta_events to service_role;

-- Quote interest is not an authenticated application or an insurance approval.
create table if not exists public.solo_caucion_quote_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null check (length(email) between 3 and 254),
  full_name text not null check (length(full_name) between 3 and 150),
  phone text not null check (length(phone) between 8 and 30),
  purpose text not null check (purpose in ('external_rental','prequalification')),
  rent_ars numeric(14,2) not null check (rent_ars > 0),
  expenses_ars numeric(14,2) not null check (expenses_ars >= 0),
  duration_months integer not null check (duration_months between 1 and 120),
  consent_at timestamptz not null default now(),
  marketing_attribution jsonb,
  status text not null default 'pending' check (status in ('pending','quoted','converted')),
  premium_ars numeric(14,2) check (premium_ars > 0),
  quote_valid_until date,
  quoted_at timestamptz,
  quoted_by uuid,
  application_id uuid unique references public.solo_caucion_requests(id) on delete set null
);
create unique index if not exists solo_quote_open_email on public.solo_caucion_quote_requests(email) where status='pending';
create index if not exists solo_quote_email_created on public.solo_caucion_quote_requests(email, created_at desc);
alter table public.solo_caucion_quote_requests enable row level security;
revoke all on public.solo_caucion_quote_requests from public, anon, authenticated;
grant select,insert,update,delete on public.solo_caucion_quote_requests to service_role;

-- Attribution is private, isolated from the rental lead workflow.
alter table public.solo_caucion_requests
  add column if not exists marketing_attribution jsonb,
  add column if not exists marketing_consent_at timestamptz;
create table if not exists public.solo_caucion_attribution (
  email_key text primary key check (email_key ~ '^[0-9a-f]{64}$'),
  attribution jsonb not null check (jsonb_typeof(attribution)='object'),
  captured_at timestamptz not null default now()
);
create table if not exists public.solo_caucion_meta_events (
  request_id uuid primary key references public.solo_caucion_requests(id) on delete cascade,
  event_id text not null unique,
  status text not null check (status in ('pending','disabled','no_consent','no_click','qa_blocked','missing_configuration','sent','failed')),
  attempted_at timestamptz,
  sent_at timestamptz,
  http_status integer
);
alter table public.solo_caucion_attribution enable row level security;
alter table public.solo_caucion_meta_events enable row level security;
revoke all on public.solo_caucion_attribution, public.solo_caucion_meta_events from public, anon, authenticated;
grant select, insert, update, delete on public.solo_caucion_attribution, public.solo_caucion_meta_events to service_role;
-- Atomic, isolated conversion ledger: exactly one row per successful request.
create or replace function public.solo_caucion_record_meta_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.solo_caucion_meta_events(request_id,event_id,status)
    values (new.id,'solo_caucion:' || new.id::text,'pending')
    on conflict (request_id) do nothing;
  return new;
end;
$$;
revoke all on function public.solo_caucion_record_meta_event() from public, anon, authenticated;
drop trigger if exists solo_caucion_meta_event_insert on public.solo_caucion_requests;
create trigger solo_caucion_meta_event_insert after insert on public.solo_caucion_requests
for each row execute function public.solo_caucion_record_meta_event();

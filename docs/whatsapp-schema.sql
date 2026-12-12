-- Additive release SQL, pending verification on QA before production.
begin;
create table if not exists public.verlo_whatsapp_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  wa_id text unique check (wa_id ~ '^[0-9]{8,15}$'),
  consent_version text not null,
  enabled_at timestamptz,
  revoked_at timestamptz,
  challenge_hash text unique,
  challenge_expires_at timestamptz,
  check ((challenge_hash is null) = (challenge_expires_at is null))
);
create table if not exists public.verlo_whatsapp_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_key text not null,
  event_type text not null,
  area text not null,
  template text not null,
  status text not null check (status in ('pending','processing','accepted','sent','delivered','read','failed','unknown','cancelled')),
  provider_id text unique,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id,event_key)
);
alter table public.verlo_whatsapp_consents enable row level security;
alter table public.verlo_whatsapp_deliveries enable row level security;
revoke all on public.verlo_whatsapp_consents,public.verlo_whatsapp_deliveries from public,anon,authenticated;
grant select, insert, update, delete on public.verlo_whatsapp_consents,public.verlo_whatsapp_deliveries to service_role;
commit;

-- Already applied to Supabase production as migration 20261130195046.
-- Keep this file for reproducible QA/staging schema.
create table if not exists public.verlo_email_preferences (
  email_hash text primary key check (email_hash ~ '^[a-f0-9]{64}$'),
  match_emails_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.verlo_email_preferences enable row level security;
revoke all on public.verlo_email_preferences from anon, authenticated;
grant select, insert, update on public.verlo_email_preferences to service_role;
comment on table public.verlo_email_preferences is
  'Recipient-level opt-out for match summaries and historical reactivation. Only hash, no plaintext address. Service-role access only.';

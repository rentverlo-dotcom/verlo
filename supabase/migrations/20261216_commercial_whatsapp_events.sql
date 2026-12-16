-- Manual commercial WhatsApp follow-up, no external messaging integration.
-- Append-only event history; service-role APIs enforce the commercial allowlist.
create table if not exists public.commercial_whatsapp_events (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  role text not null check (role in ('tenant','owner')),
  status text not null check (status in ('sent','replied','followup','done','reset')),
  lead_match_id uuid references public.lead_matches(id) on delete set null,
  followup_at timestamptz,
  note text check (char_length(note) <= 500),
  actor_user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint commercial_whatsapp_email_normalized check (
    email = lower(btrim(email)) and position('@' in email) > 1 and length(email) <= 320
  )
);
create index if not exists commercial_whatsapp_events_person_date_idx
  on public.commercial_whatsapp_events (role,email,created_at desc,id desc);
create index if not exists commercial_whatsapp_events_due_idx
  on public.commercial_whatsapp_events (followup_at)
  where followup_at is not null;
alter table public.commercial_whatsapp_events enable row level security;
revoke all on public.commercial_whatsapp_events from public, anon, authenticated;
comment on table public.commercial_whatsapp_events is 'Append-only manual commercial contact ledger. Accessed exclusively through authorized commercial server API; no WhatsApp messages sent automatically.';

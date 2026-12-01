-- VERLO production incident ledger: private, service-role only.
-- Each critical error is recorded before attempting a notification.
create table if not exists public.verlo_operational_incidents (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  category text not null check (category in
    ('mercadopago_webhook_failure','signatura_webhook_storage_failure',
     'signatura_reconcile_failure','email_dispatch_failure',
     'email_recovery_failure','email_outbox_stalled',
     'signature_evidence_stalled','temporary_outbox_stalled')),
  severity text not null default 'critical' check (severity in ('critical','warning')),
  first_seen_at timestamptz not null default now(),
  notified_at timestamptz,
  notification_attempts integer not null default 0,
  last_notification_error text,
  constraint verlo_operational_incidents_fingerprint_size check (char_length(fingerprint) between 10 and 160)
);
alter table public.verlo_operational_incidents enable row level security;
revoke all on public.verlo_operational_incidents from anon, authenticated;
create index if not exists verlo_operational_incidents_unnotified
  on public.verlo_operational_incidents (first_seen_at)
  where notified_at is null;
comment on table public.verlo_operational_incidents is
  'Internal production issue ledger. No PII, no raw webhook payload, no user identifiers. Only service role.';

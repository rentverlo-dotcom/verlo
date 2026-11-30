-- VERLO production release candidate, 29 Nov 2026.
-- PREPARED ONLY; NOT APPLIED. Requires owner review before running.
-- Additive schema: no data copy from QA, no deletion or repricing.
-- QA-only qa_powermarket_email_requests intentionally omitted.
-- Prerequisites: complete backup and private-documents storage bucket.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $preflight$
DECLARE missing text;
BEGIN
  IF to_regclass('public.lead_contracts') IS NULL
    OR to_regclass('public.verlo_email_outbox') IS NULL
  THEN RAISE EXCEPTION 'Missing required VERLO tables'; END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'private-documents' AND public = false)
  THEN RAISE EXCEPTION 'Private contract storage bucket is missing'; END IF;
  SELECT string_agg(name, ',') INTO missing FROM unnest(ARRAY['contract_guarantors','guarantor_documents','guarantor_review_events','guarantor_push_subscriptions','signatura_contract_signings','signatura_tenant_identity_bindings','signatura_webhook_events']) AS name
    WHERE to_regclass('public.' || name) IS NOT NULL;
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'Partial migration already exists; inspect manually: %', missing;
  END IF;
END $preflight$;


-- SOURCE: supabase/migrations/20261126_contract_guarantor_participants.sql
-- Contract guarantor participants. Applied to isolated QA on 26-Nov-2026.
-- Never insert guarantors into lead_intake: that table is restricted to rental leads.
create table if not exists public.contract_guarantors (
  id uuid primary key default gen_random_uuid(),
  lead_contract_id uuid not null references public.lead_contracts(id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 3 and 200),
  dni text not null check (char_length(btrim(dni)) between 6 and 20),
  email text not null check (char_length(btrim(email)) between 5 and 254),
  phone text not null check (char_length(btrim(phone)) between 6 and 40),
  legal_address text not null default '',
  guarantee_kind text not null check (guarantee_kind in ('personal', 'property', 'salary')),
  status text not null default 'invited' check (status in ('invited','accepted','declined')),
  auth_user_id uuid references auth.users(id) on delete set null,
  invited_by_user_id uuid not null references auth.users(id),
  invited_at timestamptz not null default now(),
  accepted_at timestamptz,
  signatura_document_id uuid,
  signatura_signature_id uuid,
  signed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contract_guarantors_single_email unique (lead_contract_id,email),
  constraint contract_guarantors_acceptance_consistent check (
    (status='accepted' and accepted_at is not null and auth_user_id is not null)
    or (status<>'accepted' and accepted_at is null)
  ),
  constraint contract_guarantors_signature_consistent check (
    signed_at is null or (status='accepted' and signatura_document_id is not null and signatura_signature_id is not null)
  )
);
create unique index if not exists contract_guarantors_one_per_contract on public.contract_guarantors(lead_contract_id);
create index if not exists contract_guarantors_auth_user_idx on public.contract_guarantors(auth_user_id);
create index if not exists contract_guarantors_contract_idx on public.contract_guarantors(lead_contract_id);
alter table public.contract_guarantors enable row level security;
revoke all on table public.contract_guarantors from anon, authenticated;
grant all on table public.contract_guarantors to service_role;
-- Access through server endpoints that verify Auth and relation to exact contract.
alter table public.verlo_email_outbox drop constraint if exists verlo_email_outbox_recipient_role_check;
alter table public.verlo_email_outbox add constraint verlo_email_outbox_recipient_role_check
  check (recipient_role in ('tenant','owner','guarantor'));

-- SOURCE: supabase/migrations/20261126_guarantor_private_dossier_review.sql
-- Versioned, private guarantor dossier; reports do not auto-attach to contracts.
alter table public.contract_guarantors
  add column if not exists collateral_address text,
  add column if not exists collateral_jurisdiction text,
  add column if not exists collateral_registration text,
  add column if not exists collateral_owner text,
  add column if not exists review_status text not null default 'awaiting_documents',
  add column if not exists reviewed_by_user_id uuid references auth.users(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_reason text,
  add column if not exists document_revision integer not null default 0,
  add column if not exists approved_revision integer;
alter table public.contract_guarantors add constraint guarantor_review_status_valid check
  (review_status in ('awaiting_documents','submitted','under_review','changes_requested','rejected','approved'));
create table if not exists public.guarantor_documents (
  id uuid primary key default gen_random_uuid(),
  guarantor_id uuid not null references public.contract_guarantors(id) on delete cascade,
  kind text not null check (kind in ('deed','identity','income','ownership_report','inhibition_report','other')),
  storage_key text not null unique,
  original_name text not null,
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  bytes integer not null check (bytes between 1 and 10485760),
  document_revision integer not null,
  uploaded_by_user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists guarantor_documents_parent_idx on public.guarantor_documents(guarantor_id);
alter table public.guarantor_documents enable row level security;
revoke all on public.guarantor_documents from anon, authenticated;
grant all on public.guarantor_documents to service_role;
create table if not exists public.guarantor_review_events (
  id uuid primary key default gen_random_uuid(),
  guarantor_id uuid not null references public.contract_guarantors(id) on delete cascade,
  review_status text not null,
  reason text,
  actor_user_id uuid not null references auth.users(id),
  document_revision integer not null,
  created_at timestamptz not null default now()
);
alter table public.guarantor_review_events enable row level security;
revoke all on public.guarantor_review_events from anon, authenticated;
grant all on public.guarantor_review_events to service_role;

-- SOURCE: supabase/migrations/20261126_guarantor_push_subscriptions.sql
-- Guarantor Web Push is associated with a verified auth user, never a rental lead.
create table if not exists public.guarantor_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guarantor_push_subscriptions_user_idx
  on public.guarantor_push_subscriptions(auth_user_id) where revoked_at is null;
alter table public.guarantor_push_subscriptions enable row level security;
revoke all on table public.guarantor_push_subscriptions from anon, authenticated;
grant all on table public.guarantor_push_subscriptions to service_role;

-- SOURCE: supabase/migrations/20261126_guarantor_tenant_closing_invite.sql
-- Tenant closing token permits invitation without requiring an existing Auth account.
alter table public.contract_guarantors alter column invited_by_user_id drop not null;
alter table public.contract_guarantors
  add column if not exists invited_by_lead_id uuid references public.lead_intake(id),
  add column if not exists invitation_token_hash text,
  add column if not exists invitation_expires_at timestamptz,
  add constraint contract_guarantors_invitation_source
    check (invited_by_user_id is not null or invited_by_lead_id is not null);

-- SOURCE: supabase/migrations/20261126_signatura_contract_signings.sql
-- QA-only Signatura contract envelopes. Every provider create must have a unique reservation.
create table if not exists public.signatura_contract_signings (
  id uuid primary key default gen_random_uuid(),
  lead_contract_id uuid not null unique references public.lead_contracts(id) on delete restrict,
  status text not null default 'reserved'
    check (status in ('reserved','pending','completed','reconciliation_required')),
  document_sha256 text not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  document_id uuid unique,
  owner_signature_id uuid,
  tenant_signature_id uuid,
  guarantor_signature_id uuid,
  owner_email text not null,
  tenant_email text not null,
  guarantor_email text,
  started_by_user_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  archived_pdf_key text,
  constraint signatura_three_party_consistency check (
    (guarantor_email is null and guarantor_signature_id is null)
    or guarantor_email is not null
  )
);
alter table public.signatura_contract_signings enable row level security;
revoke all on table public.signatura_contract_signings from anon, authenticated;
grant all on table public.signatura_contract_signings to service_role;
create index if not exists signatura_contract_signings_document_idx
  on public.signatura_contract_signings(document_id) where document_id is not null;

-- SOURCE: docs/qa/signatura-tenant-identity-bindings.sql
CREATE TABLE IF NOT EXISTS public.signatura_tenant_identity_bindings (
  tenant_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  signatura_document_id uuid UNIQUE,
  signatura_signature_id uuid UNIQUE,
  verification_status text NOT NULL DEFAULT 'pending'
    CHECK (verification_status IN ('pending','verified','failed')),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT verified_requires_document
    CHECK (verification_status <> 'verified' OR
           (signatura_document_id IS NOT NULL AND
            signatura_signature_id IS NOT NULL AND
            verified_at IS NOT NULL))
);

ALTER TABLE public.signatura_tenant_identity_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.signatura_tenant_identity_bindings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.signatura_tenant_identity_bindings TO service_role;

-- No user-facing RLS policies. Only verified server-side service role
-- can correlate Signatura IDs to a VERLO tenant.
-- Never store DNI photographs, selfie, provider payload or audit certificate here.

-- SOURCE: docs/qa/signatura-webhook-inbox-setup.sql
create table if not exists public.signatura_webhook_events (
  id bigint generated always as identity primary key,
  fingerprint text not null unique
    check (fingerprint ~ '^[a-f0-9]{64}$'),
  document_id uuid not null,
  signature_id uuid null,
  notification_action text not null
    check (length(notification_action) between 1 and 80),
  new_status text null
    check (new_status is null or length(new_status) <= 80),
  received_at timestamptz not null default now(),
  reconciled_at timestamptz null
);

create index if not exists signatura_webhook_events_unreconciled_idx
  on public.signatura_webhook_events (received_at)
  where reconciled_at is null;

alter table public.signatura_webhook_events enable row level security;

-- No client (anonymous or authenticated) can read or write internal webhook receipts.
revoke all on table public.signatura_webhook_events from public, anon, authenticated;
revoke all on sequence public.signatura_webhook_events_id_seq from public, anon, authenticated;
-- Explicit service-role grants: never assume project-wide default ACLs.
grant select, insert, update on public.signatura_webhook_events to service_role;
grant usage, select on sequence public.signatura_webhook_events_id_seq to service_role;

COMMIT;
-- Read-only postflight:
SELECT name, to_regclass('public.'||name)::text AS created
FROM unnest(ARRAY['contract_guarantors','guarantor_documents','guarantor_review_events','guarantor_push_subscriptions','signatura_contract_signings','signatura_tenant_identity_bindings','signatura_webhook_events']) AS name;
SELECT c.conname,pg_get_constraintdef(c.oid)
FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
WHERE t.relnamespace='public'::regnamespace
  AND t.relname='verlo_email_outbox' AND c.conname='verlo_email_outbox_recipient_role_check';

-- Minimal isolated schema representing the tables touched by this migration.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,created_at timestamptz,updated_at timestamptz);
create table public.lead_intake(id uuid primary key default gen_random_uuid(),full_name text not null,email text not null,phone text not null,phone_normalized text,role text not null,intent text not null,availability_status text,accepted_guarantee_types text[]);
create table public.lead_matches(id uuid primary key default gen_random_uuid(),tenant_lead_id uuid not null references lead_intake,owner_lead_id uuid not null references lead_intake,status text not null default 'new',created_at timestamptz not null default now(),tenant_interest_at timestamptz,owner_interest_at timestamptz,tenant_verified_at timestamptz,ready_to_connect_at timestamptz,tenant_post_visit_decision text,owner_post_visit_decision text);
create table public.lead_contracts(id uuid primary key default gen_random_uuid(),lead_match_id uuid not null unique references lead_matches,tenant_lead_id uuid not null references lead_intake,owner_lead_id uuid not null references lead_intake,status text not null default 'draft',content text);
create table public.lead_contract_access_tokens(id uuid primary key default gen_random_uuid(),contract_id uuid not null references lead_contracts,lead_id uuid not null references lead_intake,role text not null,token text not null unique,revoked_at timestamptz,expires_at timestamptz,unique(contract_id,role));
create table public.signatura_tenant_identity_bindings(tenant_user_id uuid primary key references auth.users,verification_status text not null,verified_at timestamptz,signatura_document_id text,signatura_signature_id text);
create table public.caucion_applications(id uuid primary key default gen_random_uuid(),tenant_lead_id uuid not null references lead_intake,status text not null,decision_expires_at timestamptz,requested_rent_ars numeric,estimated_expenses_ars numeric,duration_months integer,monthly_income_ars numeric,employment_type text);
create table public.caucion_contract_reviews(id uuid primary key default gen_random_uuid(),application_id uuid not null references caucion_applications,lead_contract_id uuid not null references lead_contracts);
create table public.contract_guarantors(id uuid primary key default gen_random_uuid(),lead_contract_id uuid not null references lead_contracts);
alter table lead_intake enable row level security;
alter table lead_matches enable row level security;
alter table lead_contracts enable row level security;
alter table lead_contract_access_tokens enable row level security;
alter table signatura_tenant_identity_bindings enable row level security;

create table public.rentals(id uuid primary key default gen_random_uuid(),owner_lead_id uuid not null references lead_intake,lead_match_id uuid not null references lead_matches,status text not null);
create table if not exists public.lead_notification_events(event_key text primary key);

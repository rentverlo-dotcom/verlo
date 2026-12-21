-- Independent PowerMarket financial records. No change to contracts, approvals or solo-caucion state machine.
create table public.powermarket_accounting (
  source text not null check (source in ('verlo','external')),
  operation_id uuid not null,
  approval_review_id uuid,
  payment_confirmed_at timestamptz,
  payment_reference text check (char_length(payment_reference) between 1 and 180),
  payment_confirmed_by uuid,
  net_premium_ars numeric(15,2) check (net_premium_ars > 0),
  settled_at timestamptz,
  settled_on date,
  settlement_reference text check (char_length(settlement_reference) between 1 and 180),
  settled_by uuid,
  settled_net_ars numeric(15,2) check (settled_net_ars > 0),
  settled_commission_ars numeric(15,2) check (settled_commission_ars > 0),
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid not null,
  primary key (source, operation_id),
  check ((source='verlo' and approval_review_id is not null and payment_confirmed_at is not null and payment_reference is not null and payment_confirmed_by is not null) or
         (source='external' and approval_review_id is null and payment_confirmed_at is null and payment_reference is null and payment_confirmed_by is null and net_premium_ars is null and settled_at is not null)),
  check ((settled_at is null and settled_on is null and settlement_reference is null and settled_by is null and settled_net_ars is null and settled_commission_ars is null) or
         (settled_at is not null and settled_on is not null and settlement_reference is not null and settled_by is not null and settled_net_ars is not null and settled_commission_ars=round(settled_net_ars/2,2)))
);
alter table public.powermarket_accounting enable row level security;
revoke all on public.powermarket_accounting from public, anon, authenticated;
grant select, insert, update on public.powermarket_accounting to service_role;

create view public.powermarket_accounting_operations with (security_invoker=true) as
with approved as (
 select r.lead_contract_id as operation_id, r.application_id, r.id as review_id, e.created_at as approved_at,
        l.full_name, l.email,
        (r.status <> 'superseded' and r.contract_content_sha256=encode(sha256(convert_to(c.content,'UTF8')),'hex')
         and (select count(*) from public.caucion_contract_reviews rr where rr.lead_contract_id=r.lead_contract_id and rr.application_id=r.application_id and rr.status<>'superseded')=1
         and a.status in ('prequalified','alternative_offered') and c.tenant_lead_id=a.tenant_lead_id) is true as approval_current,
        (select max(ce.created_at) from public.caucion_events ce where ce.application_id=r.application_id 
         and ce.event_key='powermarket:certificate:'||r.id::text and ce.event_type='certificate_uploaded'
         and ce.actor_user_id is not null and ce.payload->>'review_id'=r.id::text and ce.payload->>'contract_id'=r.lead_contract_id::text) as certificate_at
 from public.caucion_contract_reviews r
 join public.caucion_events e on e.application_id=r.application_id and e.event_type='operation_approved'
    and e.event_key='powermarket:operation_approved:'||r.id::text and e.actor_user_id is not null
    and e.payload->>'review_id'=r.id::text and e.payload->>'contract_id'=r.lead_contract_id::text
    and e.payload->>'contract_sha256'=r.contract_content_sha256
 join public.caucion_applications a on a.id=r.application_id
 join public.lead_contracts c on c.id=r.lead_contract_id
 join public.lead_intake l on l.id=a.tenant_lead_id
), one_approval as (
 select distinct on (operation_id) * from approved order by operation_id, approval_current desc, approved_at desc, review_id desc
)
select 'verlo'::text as source, a.operation_id, a.application_id, a.review_id, a.full_name, a.email,
 a.approved_at, a.approval_current, a.certificate_at, null::text as external_status,
 f.payment_confirmed_at, f.payment_reference, f.net_premium_ars, null::timestamptz as issued_at,
 null::text as insurer_name, null::text as policy_number, f.settled_at, f.settled_on, f.settlement_reference,
 f.settled_net_ars, f.settled_commission_ars, coalesce(f.revision,-1) as revision,
 (a.operation_id='8dfdafa0-f67b-43b3-9dcf-d1eed8a677c6'::uuid) as is_test
from one_approval a left join public.powermarket_accounting f on f.source='verlo' and f.operation_id=a.operation_id
union all
select 'external'::text, s.id, null::uuid, null::uuid,s.full_name,s.email,
 null::timestamptz,false,null::timestamptz,s.status,s.payment_confirmed_at,s.payment_reference,s.net_premium_ars,
 s.issued_at,s.insurer_name,s.policy_number,f.settled_at,f.settled_on,f.settlement_reference,f.settled_net_ars,f.settled_commission_ars,
 coalesce(f.revision,-1),false
from public.solo_caucion_requests s left join public.powermarket_accounting f on f.source='external' and f.operation_id=s.id
where s.status in ('quote_accepted','payment_pending','payment_confirmed','issued') or s.payment_confirmed_at is not null;
revoke all on public.powermarket_accounting_operations from public, anon, authenticated;
grant select on public.powermarket_accounting_operations to service_role;

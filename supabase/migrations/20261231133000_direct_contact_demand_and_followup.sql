-- QA only. New contact requests, support/insurance leads, first/last click evidence.
alter table public.lead_matches
 add column if not exists direct_tenant_requested_at timestamptz,
 add column if not exists direct_tenant_whatsapp_last_at timestamptz,
 add column if not exists direct_owner_whatsapp_last_at timestamptz,
 add column if not exists direct_tenant_help_at timestamptz,
 add column if not exists direct_owner_help_at timestamptz,
 add column if not exists direct_tenant_insurance_at timestamptz,
 add column if not exists direct_owner_insurance_at timestamptz;

do $migration$
declare f text;
begin
 f := pg_get_functiondef('public.verlo_direct_contact(uuid,uuid,text,text,text,text)'::regprocedure);
 if position('direct_tenant_requested_at' in f)>0 then raise exception 'Already applied'; end if;
 f := replace(f, $$('status','consent','whatsapp','start')$$, $$('status','consent','whatsapp','start','request','identity_gate','help','insurance')$$);
 f := replace(f, $$  if actor_role='tenant' then
    update public.lead_matches set direct_tenant_viewed_at$$, $$  if p_action='identity_gate' then
    return jsonb_build_object('allowed', actor_role='tenant' and own_ok and other_ok and m.direct_tenant_requested_at is not null and m.direct_closing_started_at is null);
  end if;
  if p_action='request' and actor_role='tenant' and own_ok and other_ok and m.direct_closing_started_at is null then
    update public.lead_matches set direct_tenant_requested_at=coalesce(direct_tenant_requested_at,now()) where id=m.id returning * into m;
  end if;
  if p_action in ('help','insurance') then
    if p_action='help' then
      if actor_role='tenant' then
        update public.lead_matches set direct_tenant_help_at=coalesce(direct_tenant_help_at,now()) where id=m.id returning * into m;
      else
        update public.lead_matches set direct_owner_help_at=coalesce(direct_owner_help_at,now()) where id=m.id returning * into m;
      end if;
    elsif actor_role='tenant' then
      update public.lead_matches set direct_tenant_insurance_at=coalesce(direct_tenant_insurance_at,now()) where id=m.id returning * into m;
    else
      update public.lead_matches set direct_owner_insurance_at=coalesce(direct_owner_insurance_at,now()) where id=m.id returning * into m;
    end if;
  end if;
  if actor_role='tenant' then
    update public.lead_matches set direct_tenant_viewed_at$$);
 f := replace(f, 'direct_tenant_whatsapp_at=coalesce(direct_tenant_whatsapp_at,now())','direct_tenant_whatsapp_at=coalesce(direct_tenant_whatsapp_at,now()),direct_tenant_whatsapp_last_at=now()');
 f := replace(f, 'direct_owner_whatsapp_at=coalesce(direct_owner_whatsapp_at,now())','direct_owner_whatsapp_at=coalesce(direct_owner_whatsapp_at,now()),direct_owner_whatsapp_last_at=now()');
 f := replace(f, $$'can_personal',can_personal,'can_powermarket',can_powermarket);$$, $$'can_personal',can_personal,'can_powermarket',can_powermarket,
    'identity_requested',m.direct_tenant_requested_at is not null,
    'help_requested',case when actor_role='tenant' then m.direct_tenant_help_at else m.direct_owner_help_at end,
    'insurance_requested',case when actor_role='tenant' then m.direct_tenant_insurance_at else m.direct_owner_insurance_at end,
    'whatsapp_opened_at',case when actor_role='tenant' then m.direct_tenant_whatsapp_at else m.direct_owner_whatsapp_at end);$$);
 if position('identity_gate' in f)=0 or position('direct_tenant_requested_at=coalesce' in f)=0 or position('insurance_requested' in f)=0 then raise exception 'Unexpected direct-contact RPC'; end if;
 execute f;
end $migration$;

-- Same eligibility as the contact RPC. Never returns phone numbers, names or identity documents.
-- Service role only, so it can safely evaluate matches for a notification recipient.
create or replace function public.verlo_direct_ready_matches(p_match_id uuid default null,p_tenant_lead_id uuid default null,p_lead_id uuid default null,p_limit integer default 100)
returns table(match_id uuid,tenant_lead_id uuid,owner_lead_id uuid,tenant_email text,owner_email text)
language sql stable security invoker set search_path='' as $$
 select m.id,t.id,o.id,t.email,o.email
 from public.lead_matches m
 join public.lead_intake t on t.id=m.tenant_lead_id
 join public.lead_intake o on o.id=m.owner_lead_id
 join public.signatura_tenant_identity_bindings b on b.tenant_user_id=public.verlo_identity_auth_user_for_email(t.email)
 where m.status in ('new','reviewed','contacted') and m.direct_closing_started_at is null
 and t.role='tenant' and t.intent='tenant_search' and o.role='owner' and o.intent='owner_new_listing'
 and m.tenant_post_visit_decision is distinct from 'no' and m.owner_post_visit_decision is distinct from 'no'
 and lower(coalesce(o.availability_status,'')) not in ('rented','unavailable','alquilada','alquilado','no_disponible')
 and not exists(select 1 from public.rentals r where r.owner_lead_id=o.id and r.lead_match_id<>m.id and r.status='active')
 and b.verification_status='verified' and b.signatura_document_id is not null and b.signatura_signature_id is not null
 and public.verlo_identity_auth_user_for_email(o.email) is not null
 and public.verlo_identity_auth_user_for_email(o.email)<>b.tenant_user_id
 and t.direct_contact_consent_at is not null and o.direct_contact_consent_at is not null
 and t.direct_contact_consent_version='2026-12-31-v1' and o.direct_contact_consent_version='2026-12-31-v1'
 and t.direct_contact_consent_phone=nullif(trim(coalesce(nullif(t.phone_normalized,''),t.phone,'')),'')
 and o.direct_contact_consent_phone=nullif(trim(coalesce(nullif(o.phone_normalized,''),o.phone,'')),'')
 and regexp_replace(t.direct_contact_consent_phone,'[^0-9]','','g') ~ '^(549|54)?[1-9][0-9]{9}$'
 and regexp_replace(o.direct_contact_consent_phone,'[^0-9]','','g') ~ '^(549|54)?[1-9][0-9]{9}$'
 and (p_match_id is null or m.id=p_match_id)
 and (p_tenant_lead_id is null or t.id=p_tenant_lead_id)
 and (p_lead_id is null or t.id=p_lead_id or o.id=p_lead_id)
 and (not exists(select 1 from public.lead_notification_events e where e.event_key='direct_contact_ready:'||m.id||':'||t.id)
 or not exists(select 1 from public.lead_notification_events e where e.event_key='direct_contact_ready:'||m.id||':'||o.id))
 order by m.created_at desc,m.id
 limit greatest(1,least(p_limit,200))
$$;
revoke all on function public.verlo_direct_ready_matches(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.verlo_direct_ready_matches(uuid,uuid,uuid,integer) to service_role;

-- Independent insurance enquiry: useful even before a user has a match.
alter table public.lead_intake add column if not exists direct_insurance_requested_at timestamptz;
create or replace function public.verlo_direct_insurance_request(p_lead_id uuid,p_user_id uuid)
returns timestamptz language plpgsql security invoker set search_path='' as $$
declare requested timestamptz;
begin
 update public.lead_intake l set direct_insurance_requested_at=coalesce(l.direct_insurance_requested_at,now())
 where l.id=p_lead_id and l.role in ('tenant','owner') and l.intent in ('tenant_search','owner_new_listing')
 and p_user_id is not null and public.verlo_identity_auth_user_for_email(l.email)=p_user_id
 returning direct_insurance_requested_at into requested;
 return requested;
end $$;
revoke all on function public.verlo_direct_insurance_request(uuid,uuid) from public,anon,authenticated;
grant execute on function public.verlo_direct_insurance_request(uuid,uuid) to service_role;

create or replace function public.verlo_direct_verified_tenants(p_lead_ids uuid[])
returns table(lead_id uuid) language sql stable security invoker set search_path='' as $$
 select l.id from public.lead_intake l
 join public.signatura_tenant_identity_bindings b on b.tenant_user_id=public.verlo_identity_auth_user_for_email(l.email)
 where l.id=any(p_lead_ids) and l.role='tenant' and l.intent='tenant_search'
  and b.verification_status='verified' and b.signatura_document_id is not null and b.signatura_signature_id is not null
$$;
revoke all on function public.verlo_direct_verified_tenants(uuid[]) from public,anon,authenticated;
grant execute on function public.verlo_direct_verified_tenants(uuid[]) to service_role;

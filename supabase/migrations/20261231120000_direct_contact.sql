-- Additive; apply only in VERLO-QA before release. No historical consent backfill.
alter table public.lead_intake add column if not exists direct_contact_consent_at timestamptz,
  add column if not exists direct_contact_consent_version text,
  add column if not exists direct_contact_consent_phone text;
alter table public.lead_matches add column if not exists direct_closing_started_at timestamptz,
  add column if not exists direct_closing_started_by uuid references public.lead_intake(id),
  add column if not exists direct_tenant_viewed_at timestamptz,
  add column if not exists direct_owner_viewed_at timestamptz,
  add column if not exists direct_tenant_whatsapp_at timestamptz,
  add column if not exists direct_owner_whatsapp_at timestamptz;
alter table public.lead_contracts add column if not exists direct_guarantee_mode text
  check (direct_guarantee_mode in ('personal','powermarket')),
  add column if not exists direct_caucion_application_id uuid references public.caucion_applications(id);
create unique index if not exists lead_contracts_direct_caucion_unique on public.lead_contracts(direct_caucion_application_id)
  where direct_caucion_application_id is not null;

-- Guard against accidental public write policies, including the new fields.
do $$
begin
 if exists(select 1 from pg_policies where schemaname='public'
  and tablename in ('lead_intake','lead_matches','lead_contracts','lead_contract_access_tokens','signatura_tenant_identity_bindings')
  and cmd in ('ALL','UPDATE','INSERT','DELETE')) then
   raise exception 'Review client write policies before enabling direct contact';
 end if;
end $$;

-- QA may not yet contain the lookup already used by the existing closing
-- module. Add only if absent; no changes to Auth tables, settings or login.
do $outer$
begin
 if to_regprocedure('public.verlo_identity_auth_user_for_email(text)') is null then
  execute $ddl$create function public.verlo_identity_auth_user_for_email(p_email text)
   returns uuid language sql stable security definer set search_path = '' as $body$
   select case when count(*)=1 then (array_agg(id))[1] else null end
   from auth.users where lower(email)=lower(trim(p_email))
     and email_confirmed_at is not null and deleted_at is null
   $body$$ddl$;
 end if;
end $outer$;
revoke all on function public.verlo_identity_auth_user_for_email(text) from public,anon,authenticated;
grant execute on function public.verlo_identity_auth_user_for_email(text) to service_role;

create or replace function public.verlo_direct_contact(
  p_match_id uuid, p_user_id uuid, p_action text,
  p_tenant_token text default null, p_owner_token text default null, p_guarantee_mode text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  m public.lead_matches%rowtype;
  t public.lead_intake%rowtype;
  o public.lead_intake%rowtype;
  own public.lead_intake%rowtype;
  other public.lead_intake%rowtype;
  c public.lead_contracts%rowtype;
  tenant_user uuid;
  owner_user uuid;
  actor_role text;
  tenant_verified boolean := false;
  own_ok boolean;
  other_ok boolean;
  own_phone text;
  other_phone text;
  new_start boolean := false;
  application_id uuid;
  application_count integer;
  can_personal boolean;
  can_powermarket boolean;
  closing_token text;
  version constant text := '2026-12-31-v1';
begin
  if p_action not in ('status','consent','whatsapp','start') then
    raise exception 'invalid_action';
  end if;
  select * into m from public.lead_matches where id=p_match_id for update;
  if not found or m.status not in ('new','reviewed','contacted') then
    return jsonb_build_object('error','match_unavailable');
  end if;
  select * into t from public.lead_intake where id=m.tenant_lead_id for update;
  select * into o from public.lead_intake where id=m.owner_lead_id for update;
  if t.id is null or o.id is null or t.role <> 'tenant' or o.role <> 'owner'
    or t.intent <> 'tenant_search' or o.intent <> 'owner_new_listing' then
    return jsonb_build_object('error','match_unavailable');
  end if;
  tenant_user := public.verlo_identity_auth_user_for_email(t.email);
  owner_user := public.verlo_identity_auth_user_for_email(o.email);
  if p_user_id is not null and p_user_id=tenant_user and p_user_id is distinct from owner_user then
    actor_role := 'tenant'; own := t; other := o;
  elsif p_user_id is not null and p_user_id=owner_user and p_user_id is distinct from tenant_user then
    actor_role := 'owner'; own := o; other := t;
  else
    return jsonb_build_object('error','match_unavailable');
  end if;
  -- A declined visit remains declined. Do not resurrect unavailable properties.
  if m.tenant_post_visit_decision='no' or m.owner_post_visit_decision='no'
    or coalesce(o.availability_status,'') in ('rented','unavailable','alquilada','alquilado','no_disponible') then
    return jsonb_build_object('error','match_unavailable');
  end if;
  select count(*)=1 into tenant_verified from public.signatura_tenant_identity_bindings
    where tenant_user_id=tenant_user and verification_status='verified'
      and signatura_document_id is not null and signatura_signature_id is not null;
  own_phone := nullif(trim(coalesce(nullif(own.phone_normalized,''),own.phone,'')), '');
  other_phone := nullif(trim(coalesce(nullif(other.phone_normalized,''),other.phone,'')), '');
  if p_action='consent' then
    if own_phone is null or regexp_replace(own_phone,'[^0-9]','','g') !~ '^(549|54)?[1-9][0-9]{9}$' then return jsonb_build_object('error','phone_missing'); end if;
    update public.lead_intake set direct_contact_consent_at=now(),
      direct_contact_consent_version=version, direct_contact_consent_phone=own_phone
      where id=own.id returning * into own;
  end if;
  own_ok := coalesce(own.direct_contact_consent_at is not null and
    own.direct_contact_consent_version=version and own.direct_contact_consent_phone=own_phone and regexp_replace(own_phone,'[^0-9]','','g') ~ '^(549|54)?[1-9][0-9]{9}$',false);
  other_ok := coalesce(other.direct_contact_consent_at is not null and
    other.direct_contact_consent_version=version and other.direct_contact_consent_phone=other_phone and regexp_replace(other_phone,'[^0-9]','','g') ~ '^(549|54)?[1-9][0-9]{9}$',false)
    and tenant_user is not null and owner_user is not null;
  if actor_role='tenant' then
    update public.lead_matches set direct_tenant_viewed_at=coalesce(direct_tenant_viewed_at,now()) where id=m.id;
  else
    update public.lead_matches set direct_owner_viewed_at=coalesce(direct_owner_viewed_at,now()) where id=m.id;
  end if;
  can_personal := coalesce(cardinality(o.accepted_guarantee_types),0)=0
     or o.accepted_guarantee_types && array['any','property_guarantee','salary_guarantors'];
  -- Eligibility remains in PowerMarket. Here we only select the exact existing
  -- application, without moving it to another customer's search or contract.
  select count(*), (array_agg(a.id))[1] into application_count, application_id
    from public.caucion_applications a
    where a.tenant_lead_id=t.id and a.status not in ('draft','withdrawn','expired')
    and not exists(select 1 from public.lead_contracts c2
      where c2.direct_caucion_application_id=a.id and c2.lead_match_id<>m.id)
    and not exists(select 1 from public.caucion_contract_reviews r
      join public.lead_contracts c3 on c3.id=r.lead_contract_id
      where r.application_id=a.id and c3.lead_match_id<>m.id);
  can_powermarket := application_count=1 and (coalesce(cardinality(o.accepted_guarantee_types),0)=0
    or o.accepted_guarantee_types && array['any','caucion','insurance','surety_insurance']);
  if p_action in ('whatsapp','start') then
    if not (own_ok and other_ok and tenant_verified) then
      return jsonb_build_object('error','contact_not_ready');
    end if;
    if p_action='whatsapp' then
      if actor_role='tenant' then
        update public.lead_matches set direct_tenant_whatsapp_at=coalesce(direct_tenant_whatsapp_at,now()) where id=m.id;
      else
        update public.lead_matches set direct_owner_whatsapp_at=coalesce(direct_owner_whatsapp_at,now()) where id=m.id;
      end if;
      return jsonb_build_object('phone',other_phone);
    end if;
    -- Unique constraints already exist on (lead_match_id) and (contract_id,role).
    -- Locking the match serializes both users; no synthetic double OK.
    select * into c from public.lead_contracts where lead_match_id=m.id for update;
    if not found then
      if p_guarantee_mode is null or p_guarantee_mode not in ('personal','powermarket')
        or (p_guarantee_mode='personal' and not can_personal)
        or (p_guarantee_mode='powermarket' and not can_powermarket) then
        return jsonb_build_object('error','guarantee_not_available');
      end if;
      insert into public.lead_contracts(lead_match_id,tenant_lead_id,owner_lead_id,status,direct_guarantee_mode,direct_caucion_application_id)
        values(m.id,t.id,o.id,'draft',p_guarantee_mode,
          case when p_guarantee_mode='powermarket' then application_id else null end) returning * into c;
    elsif c.tenant_lead_id<>t.id or c.owner_lead_id<>o.id or c.status not in ('draft','generated','agreed','signed') then
      return jsonb_build_object('error','contract_unavailable');
    end if;
    -- A historical draft can be reused, but never silently change its guarantee
    -- once a guarantor, contract content or PowerMarket review exists.
    if c.direct_guarantee_mode is null and c.status='draft' and c.content is null
      and not exists(select 1 from public.contract_guarantors g where g.lead_contract_id=c.id)
      and not exists(select 1 from public.caucion_contract_reviews r where r.lead_contract_id=c.id) then
      if p_guarantee_mode is null or p_guarantee_mode not in ('personal','powermarket')
        or (p_guarantee_mode='personal' and not can_personal)
        or (p_guarantee_mode='powermarket' and not can_powermarket) then
         return jsonb_build_object('error','guarantee_not_available');
      end if;
      update public.lead_contracts set direct_guarantee_mode=p_guarantee_mode,
        direct_caucion_application_id=case when p_guarantee_mode='powermarket' then application_id else null end where id=c.id;
    end if;
    if m.direct_closing_started_at is null then
      update public.lead_matches set direct_closing_started_at=now(),
        direct_closing_started_by=own.id, tenant_verified_at=coalesce(tenant_verified_at,now()) where id=m.id;
      new_start := true;
    end if;
    insert into public.lead_contract_access_tokens(contract_id,lead_id,role,token)
      values(c.id,t.id,'tenant',p_tenant_token),(c.id,o.id,'owner',p_owner_token)
      on conflict(contract_id,role) do nothing;
    select token into closing_token from public.lead_contract_access_tokens
      where contract_id=c.id and lead_id=own.id and role=actor_role
        and revoked_at is null and (expires_at is null or expires_at>now());
    if closing_token is null then raise exception 'closing_token_unavailable'; end if;
    return jsonb_build_object('closing_token',closing_token,'contract_id',c.id,
      'new_start',new_start,'counterpart_lead_id',other.id);
  end if;
  return jsonb_build_object('own_consent',own_ok,'counterpart_consent',other_ok,
    'tenant_verified',tenant_verified,'has_phone',coalesce(regexp_replace(own_phone,'[^0-9]','','g') ~ '^(549|54)?[1-9][0-9]{9}$',false),
    'closing_started',m.direct_closing_started_at is not null,'role',actor_role,
    'can_personal',can_personal,'can_powermarket',can_powermarket);
end;
$$;
revoke all on function public.verlo_direct_contact(uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.verlo_direct_contact(uuid,uuid,text,text,text,text) to service_role;

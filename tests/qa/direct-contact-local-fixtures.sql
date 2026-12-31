-- LOCAL EPHEMERAL POSTGRES ONLY. Never run against any Supabase project.
begin;
do $$
declare
 t uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 tl uuid:=gen_random_uuid(); ol uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid();
 ol2 uuid:=gen_random_uuid(); mid2 uuid:=gen_random_uuid(); appid uuid:=gen_random_uuid();
 te text:='direct-tenant-'||t||'@example.com';
 oe text:='direct-owner-'||o||'@example.com';
 r jsonb; cid uuid;
begin
 insert into auth.users(id,email,email_confirmed_at,created_at,updated_at)
 values(t,te,now(),now(),now()),(o,oe,now(),now(),now()),(stranger,'stranger-'||stranger||'@example.com',now(),now(),now());
 insert into public.lead_intake(id,full_name,email,phone,phone_normalized,role,intent,accepted_guarantee_types)
 values(tl,'QA tenant',te,'1100000001','5491100000001','tenant','tenant_search',null),
 (ol,'QA owner',oe,'1100000002','5491100000002','owner','owner_new_listing',array['any']),
 (ol2,'QA owner second',oe,'1100000002','5491100000002','owner','owner_new_listing',array['any']);
 insert into public.lead_matches(id,tenant_lead_id,owner_lead_id) values(mid,tl,ol),(mid2,tl,ol2);
 r:=public.verlo_direct_contact(mid,stranger,'status');
 if r->>'error'<>'match_unavailable' then raise exception 'outsider authorized';end if;
 r:=public.verlo_direct_contact(mid,t,'whatsapp');
 if r->>'error'<>'contact_not_ready' or r ? 'phone' then raise exception 'unconsented phone exposed';end if;
 r:=public.verlo_direct_contact(mid,t,'consent');
 if (r->>'own_consent')::boolean is distinct from true then raise exception 'tenant consent missing';end if;
 r:=public.verlo_direct_contact(mid,o,'consent');
 if (r->>'own_consent')::boolean is distinct from true then raise exception 'owner consent missing';end if;
 r:=public.verlo_direct_contact(mid,o,'whatsapp');
 if r->>'error'<>'contact_not_ready' then raise exception 'unverified tenant exposed';end if;
 -- Cost gate: neither a login nor mere status lookup may start an identity.
 r:=public.verlo_direct_contact(mid,t,'identity_gate');
 if (r->>'allowed')::boolean then raise exception 'identity charged before request';end if;
 r:=public.verlo_direct_contact(mid,o,'request');
 r:=public.verlo_direct_contact(mid,t,'identity_gate');
 if (r->>'allowed')::boolean then raise exception 'owner started tenant identity';end if;
 r:=public.verlo_direct_contact(mid,t,'request');
 r:=public.verlo_direct_contact(mid,t,'identity_gate');
 if not (r->>'allowed')::boolean then raise exception 'valid explicit request blocked';end if;
 if exists(select 1 from public.verlo_direct_ready_matches(mid)) then raise exception 'notified before verification';end if;
 r:=public.verlo_direct_contact(mid,t,'help');
 if r->>'help_requested' is null then raise exception 'help not recorded';end if;
 if public.verlo_direct_insurance_request(tl,stranger) is not null then raise exception 'insurance IDOR';end if;
 if public.verlo_direct_insurance_request(tl,t) is null then raise exception 'insurance request missing';end if;
 insert into public.signatura_tenant_identity_bindings(tenant_user_id,verification_status,verified_at,signatura_document_id,signatura_signature_id)
 values(t,'verified',now(),'qa-doc-'||t,'qa-sig-'||t);
 if not exists(select 1 from public.verlo_direct_ready_matches(mid)) then raise exception 'ready notice missing';end if;
 if not exists(select 1 from public.verlo_direct_verified_tenants(array[tl])) then raise exception 'canonical identity absent';end if;
 r:=public.verlo_direct_contact(mid,t,'whatsapp');
 if r->>'phone'<>'5491100000002' then raise exception 'tenant phone not released';end if;
 r:=public.verlo_direct_contact(mid,o,'whatsapp');
 if r->>'phone'<>'5491100000001' then raise exception 'owner phone not released';end if;
 -- A number changed after consent must not be shared until authorized again.
 update public.lead_intake set phone_normalized='5491100000003' where id=ol;
 r:=public.verlo_direct_contact(mid,t,'whatsapp');
 if r->>'error'<>'contact_not_ready' or r ? 'phone' then raise exception 'changed phone exposed';end if;
 update public.lead_intake set phone_normalized='5491100000002' where id=ol;
 -- Existing insurance does not force this rental into the PM route.
 insert into public.caucion_applications(id,tenant_lead_id,status,requested_rent_ars,estimated_expenses_ars,duration_months,monthly_income_ars,employment_type)
 values(appid,tl,'under_review',200000,30000,24,1000000,'employee');
 r:=public.verlo_direct_contact(mid,t,'start','qa-t-'||t,'qa-o-'||o,'personal');
 if r ? 'error' then raise exception 'start failed: %',r;end if;
 cid:=(r->>'contract_id')::uuid;
 r:=public.verlo_direct_contact(mid,o,'start','qa-t-repeat-'||t,'qa-o-repeat-'||o,'powermarket');
 if (r->>'contract_id')::uuid is distinct from cid or (r->>'new_start')::boolean then raise exception 'duplicate contract on second start';end if;
 if (select count(*) from public.lead_contracts where lead_match_id=mid)<>1 or
 (select count(*) from public.lead_contract_access_tokens where contract_id=cid)<>2 then raise exception 'duplicate rows';end if;
 if not exists(select 1 from public.lead_contracts where id=cid and direct_guarantee_mode='personal' and direct_caucion_application_id is null) then raise exception 'guarantee changed';end if;
 if not exists(select 1 from public.lead_matches where id=mid and direct_closing_started_at is not null
  and direct_tenant_whatsapp_at is not null and direct_owner_whatsapp_at is not null
  and tenant_interest_at is null and owner_interest_at is null and ready_to_connect_at is null
  and tenant_post_visit_decision is null and owner_post_visit_decision is null) then raise exception 'historical OK forged or telemetry missing';end if;
 -- A different owner's explicit consent is required for another listing.
 r:=public.verlo_direct_contact(mid2,t,'whatsapp');
 if r->>'error'<>'contact_not_ready' then raise exception 'consent leaked across property';end if;
 r:=public.verlo_direct_contact(mid2,o,'consent');
 update public.caucion_applications set status='not_eligible' where id=appid;
 r:=public.verlo_direct_contact(mid2,t,'status');
 if (r->>'can_powermarket')::boolean then raise exception 'ineligible caucion available';end if;
 update public.caucion_applications set status='under_review' where id=appid;
 r:=public.verlo_direct_contact(mid2,t,'start','qa-t2-'||t,'qa-o2-'||o,'powermarket');
 if r ? 'error' then raise exception 'PM start failed: %',r;end if;
 if not exists(select 1 from public.lead_contracts where id=(r->>'contract_id')::uuid and direct_guarantee_mode='powermarket' and direct_caucion_application_id=appid) then raise exception 'PM not linked to exact operation';end if;
 insert into public.rentals(owner_lead_id,lead_match_id,status) values(ol,mid2,'active');
 r:=public.verlo_direct_contact(mid,t,'whatsapp');
 if r->>'error'<>'match_unavailable' then raise exception 'rented property available';end if;
 if has_function_privilege('anon','public.verlo_direct_contact(uuid,uuid,text,text,text,text)','EXECUTE')
 or has_function_privilege('authenticated','public.verlo_direct_contact(uuid,uuid,text,text,text,text)','EXECUTE') then raise exception 'public RPC accessible';end if;
end $$;
rollback;

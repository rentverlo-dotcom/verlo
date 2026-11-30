-- Roll back ONLY the two function definitions, preserving all production data.
-- Run manually after checking that no concurrent release changed either function.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.caucion_confirm_partner_operation(p_policy_id uuid, p_actor_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_policy public.caucion_policies%rowtype;
  v_application public.caucion_applications%rowtype;
  v_quote public.caucion_quotes%rowtype;
  v_contract public.lead_contracts%rowtype;
  v_review public.caucion_contract_reviews%rowtype;
  v_review_count integer;
  v_now timestamptz := now();
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.caucion_partner_users
    WHERE user_id = p_actor_user_id
      AND partner = 'powermarket'
      AND active = true
  ) THEN
    RAISE EXCEPTION 'partner_not_authorized'
      USING errcode = '42501';
  END IF;

  SELECT * INTO v_policy
  FROM public.caucion_policies
  WHERE id = p_policy_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'policy_not_found'
      USING errcode = 'P0002';
  END IF;

  IF v_policy.status = 'payment_confirmed' THEN
    RETURN jsonb_build_object(
      'id', v_policy.id,
      'status', v_policy.status,
      'payment_confirmed_at', v_policy.payment_confirmed_at,
      'already_confirmed', true
    );
  END IF;

  IF v_policy.status <> 'payment_pending' THEN
    RAISE EXCEPTION 'policy_not_awaiting_payment'
      USING errcode = '40001';
  END IF;

  SELECT * INTO v_application
  FROM public.caucion_applications
  WHERE id = v_policy.application_id;

  SELECT * INTO v_quote
  FROM public.caucion_quotes
  WHERE id = v_policy.quote_id
    AND application_id = v_policy.application_id;

  SELECT * INTO v_contract
  FROM public.lead_contracts
  WHERE id = v_policy.lead_contract_id;

  IF v_application.id IS NULL
     OR v_application.status NOT IN (
       'prequalified', 'alternative_offered'
     )
     OR (
       v_application.decision_expires_at IS NOT NULL
       AND v_application.decision_expires_at <= v_now
     )
     OR v_quote.id IS NULL
     OR v_quote.status <> 'accepted'
     OR v_quote.valid_until IS NULL
     OR v_quote.valid_until <= v_now
     OR v_contract.id IS NULL
     OR v_contract.tenant_lead_id
          <> v_application.tenant_lead_id
     OR v_contract.content IS NULL
  THEN
    RAISE EXCEPTION 'approval_quote_or_contract_invalid'
      USING errcode = '23514';
  END IF;

  SELECT count(*) INTO v_review_count
  FROM public.caucion_contract_reviews
  WHERE application_id = v_application.id
    AND lead_contract_id = v_contract.id
    AND status <> 'superseded';

  IF v_review_count <> 1 THEN
    RAISE EXCEPTION 'current_review_missing_or_ambiguous'
      USING errcode = '23514';
  END IF;

  SELECT * INTO v_review
  FROM public.caucion_contract_reviews
  WHERE application_id = v_application.id
    AND lead_contract_id = v_contract.id
    AND status <> 'superseded';

  IF v_review.status <> 'approved'
     OR v_review.contract_content_sha256 <>
       encode(
         digest(
           convert_to(v_contract.content, 'UTF8'),
           'sha256'
         ),
         'hex'
       )
  THEN
    RAISE EXCEPTION 'current_contract_not_approved'
      USING errcode = '23514';
  END IF;

  UPDATE public.caucion_policies
  SET status = 'payment_confirmed',
      payment_confirmed_at = v_now,
      payment_confirmed_by = p_actor_user_id,
      updated_at = v_now
  WHERE id = v_policy.id
    AND status = 'payment_pending';

  INSERT INTO public.caucion_events (
    application_id,
    event_key,
    event_type,
    actor_user_id,
    payload
  )
  VALUES (
    v_application.id,
    'powermarket:operation_confirmed:' || v_policy.id::text,
    'policy_payment_confirmed',
    p_actor_user_id,
    jsonb_build_object(
      'source_table', 'caucion_policies',
      'source_id', v_policy.id,
      'contract_id', v_contract.id,
      'quote_id', v_quote.id,
      'confirmation_method', 'partner_operator',
      'paid_to', 'powermarket'
    )
  );

  RETURN jsonb_build_object(
    'id', v_policy.id,
    'status', 'payment_confirmed',
    'payment_confirmed_at', v_now,
    'already_confirmed', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.temporary_confirm_reservation(p_match_id uuid, p_actor_id uuid, p_role text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  m record;
  r public.temporary_reservations%rowtype;
  v_owner uuid;
  v_tenant uuid;
begin
  if p_role not in ('owner','tenant') or p_actor_id is null then
    raise exception 'invalid_confirmation';
  end if;
  select id, property_id, demand_id, check_in, check_out, status,
         owner_decision, tenant_decision
  into m from public.temporary_matches where id = p_match_id;
  if not found then raise exception 'reservation_not_found'; end if;

  -- Property lock serializes all confirmations and availability checks.
  select owner_user_id into v_owner
    from public.temporary_properties where id = m.property_id for update;
  select tenant_user_id into v_tenant
    from public.temporary_demands where id = m.demand_id;
  if (p_role='owner' and p_actor_id is distinct from v_owner)
     or (p_role='tenant' and p_actor_id is distinct from v_tenant)
  then raise exception 'not_authorized'; end if;
  if m.status <> 'accepted' or m.owner_decision <> 'accepted'
     or m.tenant_decision <> 'accepted' then
    raise exception 'match_not_accepted';
  end if;
  
    IF m.check_in <
      (now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date
    THEN
      RAISE EXCEPTION 'expired_dates';
    END IF;
    if m.check_in is null or m.check_out is null
     or m.check_in >= m.check_out then raise exception 'invalid_dates'; end if;

  select * into r from public.temporary_reservations
   where match_id=p_match_id for update;
  if not found then raise exception 'reservation_not_found'; end if;
  if r.agreed_terms_owner_at is null or r.agreed_terms_tenant_at is null
    then raise exception 'terms_required'; end if;
  if r.status not in ('fee_paid','ready_to_block','confirmed')
    then raise exception 'payment_required'; end if;

  if exists (
    select 1 from public.temporary_reservations r2
    join public.temporary_matches m2 on m2.id=r2.match_id
    where m2.property_id=m.property_id and r2.id<>r.id
      and r2.status='confirmed'
      and m2.check_in<m.check_out and m.check_in<m2.check_out
  ) then raise exception 'dates_unavailable'; end if;

  if p_role='owner' then
    update public.temporary_reservations
     set confirmed_by_owner_at=coalesce(confirmed_by_owner_at,now())
    where id=r.id;
  else
    update public.temporary_reservations
     set confirmed_by_tenant_at=coalesce(confirmed_by_tenant_at,now())
    where id=r.id;
  end if;

  select * into r from public.temporary_reservations where id=r.id;
  if r.confirmed_by_owner_at is not null and r.confirmed_by_tenant_at is not null then
    update public.temporary_reservations
      set status='confirmed', confirmed_at=coalesce(confirmed_at,now())
    where id=r.id;
    r.status:='confirmed';
  elsif r.status<>'ready_to_block' then
    update public.temporary_reservations set status='ready_to_block' where id=r.id;
    r.status:='ready_to_block';
  end if;
  return jsonb_build_object('id',r.id,'status',r.status,
    'ownerConfirmed',r.confirmed_by_owner_at is not null,
    'tenantConfirmed',r.confirmed_by_tenant_at is not null);
end;
$function$;

COMMIT;

-- Tighten the already installed direct-contact RPC without rewriting history.
-- The exact replacement guards against silently patching an unexpected version.
do $migration$
declare
 old_definition text;
 new_definition text;
begin
 old_definition := pg_get_functiondef('public.verlo_direct_contact(uuid,uuid,text,text,text,text)'::regprocedure);
 new_definition := replace(old_definition,
  $old$or coalesce(o.availability_status,'') in ('rented','unavailable','alquilada','alquilado','no_disponible') then$old$,
  $new$or lower(coalesce(o.availability_status,'')) in ('rented','unavailable','alquilada','alquilado','no_disponible')
    or exists(select 1 from public.rentals r where r.owner_lead_id=o.id and r.lead_match_id<>m.id and r.status='active') then$new$);
 if new_definition = old_definition then raise exception 'Unexpected contact availability guard'; end if;
 old_definition := new_definition;
 new_definition := replace(old_definition,
  $old$a.status not in ('draft','withdrawn','expired')$old$,
  $new$a.status in ('submitted','under_review','more_info_required','prequalified','alternative_offered')
    and (a.status not in ('prequalified','alternative_offered') or a.decision_expires_at is null or a.decision_expires_at>now())$new$);
 if new_definition = old_definition then raise exception 'Unexpected caucion eligibility guard'; end if;
 execute new_definition;
end $migration$;

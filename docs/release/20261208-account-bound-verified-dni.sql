-- Permanent identity lookup for legacy and future Signatura bindings.
-- Applied to production on 2026-12-08. The route only calls this using
-- service_role, never from the client. Email must be verified in auth.users.
-- Return only the authenticated user's UUID, never any biometric payload.
create or replace function public.verlo_identity_auth_user_for_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where lower(u.email) = lower(btrim(p_email))
    and u.email_confirmed_at is not null
  order by u.created_at asc
  limit 1;
$$;

revoke all on function public.verlo_identity_auth_user_for_email(text)
  from public, anon, authenticated;
grant execute on function public.verlo_identity_auth_user_for_email(text)
  to service_role;

-- Optional historic binding repair, without any new Signatura verification.
update public.signatura_tenant_identity_bindings b
set tenant_email = lower(u.email), updated_at = now()
from auth.users u
where b.tenant_user_id = u.id
  and b.tenant_email is null
  and u.email_confirmed_at is not null
  and b.verification_status = 'verified';

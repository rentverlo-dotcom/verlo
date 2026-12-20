-- Isolated, service-only login telemetry. No change to Auth users or business tables.
CREATE TABLE IF NOT EXISTS public.verlo_auth_access_attempts (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 320),
  flow text NOT NULL CHECK (flow IN ('login','activation','legacy_login','legacy_intake')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL CHECK (status IN ('requested','accepted','rejected','rate_limited')),
  resolved_at timestamptz,
  error_code text CHECK (error_code IS NULL OR length(error_code) <= 64)
);
CREATE INDEX IF NOT EXISTS verlo_auth_access_attempts_recent_idx ON public.verlo_auth_access_attempts (requested_at DESC);
CREATE INDEX IF NOT EXISTS verlo_auth_access_attempts_email_idx ON public.verlo_auth_access_attempts (email, requested_at DESC);
ALTER TABLE public.verlo_auth_access_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.verlo_auth_access_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.verlo_auth_access_attempts TO service_role;

-- This returns only the minimal support data, not tokens or Auth metadata.
-- The later sign-in is evidence of account access, not proof that this particular
-- email or token was used. The RPC is executable by service_role alone.
CREATE OR REPLACE FUNCTION public.verlo_recent_auth_access_attempts()
RETURNS TABLE (id uuid, email text, flow text, requested_at timestamptz, status text, resolved_at timestamptz, error_code text, last_sign_in_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT a.id,a.email,a.flow,a.requested_at,a.status,a.resolved_at,a.error_code,u.last_sign_in_at
  FROM (SELECT * FROM public.verlo_auth_access_attempts WHERE requested_at >= now() - interval '7 days' ORDER BY requested_at DESC, id DESC LIMIT 200) a
  LEFT JOIN LATERAL (
    SELECT au.last_sign_in_at FROM auth.users au
    WHERE lower(btrim(au.email))=a.email AND au.email_confirmed_at IS NOT NULL
    ORDER BY au.last_sign_in_at DESC NULLS LAST LIMIT 1
  ) u ON true
  ORDER BY a.requested_at DESC,a.id DESC
$$;
REVOKE ALL ON FUNCTION public.verlo_recent_auth_access_attempts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verlo_recent_auth_access_attempts() TO service_role;

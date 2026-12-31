import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

const QA_URL = 'https://anptswspguyotnasoacq.supabase.co'

function qaVerified() {
  return process.env.VERCEL_GIT_COMMIT_REF === 'qa/verlo-e2e' &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL
}

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname
  const verified = qaVerified()
  // The isolation allowlist below is ONLY for QA. Production routes must
  // keep working after QA is merged into main; never inherit QA_API_LOCKED.
  const production =
    process.env.VERCEL_ENV === 'production' &&
    process.env.VERCEL_GIT_COMMIT_REF === 'main' &&
    process.env.NEXT_PUBLIC_SUPABASE_URL ===
      'https://bmgrpcqrdvwculrisasi.supabase.co'
  if (production) {
    // Temporarios is paused for the public launch. Keep its source, API,
    // payments/webhooks and database untouched for a later release.
    // Only public-facing pages are unavailable on the production domain.
    if (path === '/temporarios' || path.startsWith('/temporarios/')) {
      return NextResponse.redirect(new URL('/permanentes', request.url), 307)
    }
    if (path === '/') {
      return NextResponse.redirect(new URL('/permanentes' + request.nextUrl.search, request.url), 307)
    }
    // QA diagnostics and obsolete swipe routes must never be reachable with
    // production service-role credentials. Modern VERLO uses lead_matches.
    if (path.startsWith('/api/qa/')) {
      return NextResponse.json({ok:false,error:'not_found'}, {status:404})
    }
    const legacyPaths = new Set([
    "/api/likes/create",
    "/api/property-like",
    "/api/matches/create",
    "/api/matches/approve",
    "/api/matches/propose",
    "/api/matches/accept-terms",
    "/api/matches/system-create"
])
    if (legacyPaths.has(path) || /^\/api\/matches\/[^/]+\/approve-guarantee$/.test(path)) {
      return NextResponse.json({ok:false,error:'LEGACY_ENDPOINT_DISABLED'},
        {status:410,headers:{'Cache-Control':'no-store'}})
    }
    return NextResponse.next()
  }

  // Only the new solo-caucion API is allowed in the isolated QA preview.
  if (process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/solo-caucion' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL &&
      process.env.NEXT_PUBLIC_SOLO_CAUCION_ENABLED === 'true' &&
      ((path === '/api/caucion' && ['GET','POST','PATCH'].includes(request.method)) ||
       (['/api/caucion/document','/api/caucion/push'].includes(path) && request.method === 'POST'))) {
    return NextResponse.next()
  }

  // Isolated Temporarios Signatura candidate: QA DB only, preview only,
  // exactly these authenticated endpoints, synthetic @example.com accounts.
  // No production data or provider actions can be reached from this branch.
  if (process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'fix/temporarios-signatura-contracts' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL &&
      process.env.SIGNATURA_QA_ENABLED === 'true') {
    const temporaryQaMethods: Record<string, string[]> = {
      '/api/temporarios/mine': ['GET'],
      '/api/temporarios/contracts': ['GET', 'POST'],
      '/api/temporarios/contracts/pdf': ['GET'],
      '/api/temporarios/signatura': ['GET', 'POST'],
      '/api/temporarios/signatura/reconcile': ['POST'],
      '/api/temporarios/signatura/signed-pdf': ['GET'],
    }
    if (temporaryQaMethods[path]?.includes(request.method)) return NextResponse.next()
    if (path === '/api/webhooks/signatura' && request.method === 'POST' &&
        process.env.SIGNATURA_WEBHOOK_QA_ENABLED === 'true') return NextResponse.next()
  }

  // Explicit Signatura QA allowlist on the consolidated QA branch.
  // No provider calls from release previews or from any other database.
  if (verified && process.env.VERCEL_ENV === 'preview' &&
      process.env.SIGNATURA_QA_ENABLED === 'true') {
    const allowedMethods: Record<string, string[]> = {
      '/api/signatura/identity-start': ['POST'],
      '/api/signatura/identity-status': ['GET'],
      '/api/signatura/identity-reconcile': ['POST'],
      '/api/signatura/my-signing-url': ['GET'],
      '/api/signatura/contract-signing': ['GET','POST'],
      '/api/signatura/contract-reconcile': ['POST'],
      '/api/signatura/contract-signed': ['GET'],
    }
    if (allowedMethods[path]?.includes(request.method)) return NextResponse.next()
    if (path === '/api/webhooks/signatura' && request.method === 'POST' &&
        process.env.SIGNATURA_WEBHOOK_QA_ENABLED === 'true')
      return NextResponse.next()
  }

  // Signatura QA needs the existing Mi VERLO dashboard to load before the
  // authenticated tenant can start identity verification. This exact GET is
  // independently protected by Supabase Auth inside /api/mi-verlo.
  // The original qa/verlo-e2e and production allowlists are unchanged.
  if (request.method === 'GET' && path === '/api/mi-verlo' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // Mi VERLO loads these existing read-only panels alongside the Signatura
  // identity card. Permit only exact GET paths on this isolated QA branch.
  // Each handler independently authenticates with Supabase and enforces
  // ownership; none of their write methods or production routes are opened.
  if (request.method === 'GET' &&
      [
        '/api/identik/my-signing',
        '/api/identik/my-signed',
        '/api/powermarket/my-status',
        '/api/powermarket/my-quote',
        '/api/powermarket/owner-status',
      ].includes(path) &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // Initial tenant-only Signatura declaration. Explicitly authorized in QA;
  // handler checks the authenticated VERLO tenant and user confirmation.
  if (request.method === 'POST' && path === '/api/signatura/identity-start' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // The authenticated tenant may request only their own pending signing URL.
  // The route enforces Supabase Auth, tenant role and document ownership.
  if (request.method === 'GET' && path === '/api/signatura/my-signing-url' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // QA read-only response shape diagnostic. Returns only non-sensitive field
  // names from one existing completed demo, never document contents or URLs.
  if (request.method === 'GET' && path === '/api/qa/signatura-response-shape' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // Isolated reconciliation probe: Supabase Auth required inside route;
  // cannot mark anyone verified until biometrics approval is certified.
  if (request.method === 'POST' && path === '/api/signatura/identity-reconcile' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // Authenticated Signatura tenant identity status. Handler verifies Supabase Auth
  // and returns no private document or biometric identifiers.
  if (request.method === 'GET' && path === '/api/signatura/identity-status' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL) {
    return NextResponse.next()
  }

  // Isolated Signatura QA webhook. Its handler verifies the HMAC and persists
  // only minimal event metadata. All existing QA and production rules remain.
  if (request.method === 'POST' && path === '/api/webhooks/signatura' &&
      process.env.VERCEL_ENV === 'preview' &&
      process.env.VERCEL_GIT_COMMIT_REF === 'feature/signatura-qa-integration' &&
      process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL &&
      process.env.SIGNATURA_WEBHOOK_QA_ENABLED === 'true') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/buscar') {
    return NextResponse.redirect(new URL('/permanentes', request.url), 307)
  }
  if (verified && request.method === 'GET' && path === '/propietario/publicar-v2') {
    return NextResponse.redirect(new URL('/propietarios', request.url), 307)
  }

  // Direct-contact rehearsal: only the isolated QA preview and its existing
  // authenticated/token-protected contract routes. No payment or mail gateway.
  if (verified && process.env.VERCEL_ENV === 'preview' &&
      process.env.NEXT_PUBLIC_VERLO_DIRECT_CONTACT === 'true') {
    if (request.method === 'GET' && path === '/') {
      return NextResponse.redirect(new URL('/permanentes' + request.nextUrl.search, request.url), 307)
    }
    const directQa: Record<string, string[]> = {
      '/api/direct-contact': ['POST'],
      '/api/closing-view': ['GET'],
      '/api/closing-guidance': ['GET', 'POST'],
      '/api/closing-economic-draft': ['POST'],
      '/api/closing-legal-data': ['POST'],
      '/api/closing-generate': ['POST'],
      '/api/closing-agree': ['POST'],
      '/api/closing-reopen-guarantee': ['POST'],
      '/api/closing-final-status': ['POST'],
      '/api/closing-guarantor-invite': ['GET', 'POST'],
    }
    if (directQa[path]?.includes(request.method)) return NextResponse.next()
  }

  if (path === '/api/qa/status') {
    return NextResponse.json({
      ok: verified,
      branch: process.env.VERCEL_GIT_COMMIT_REF === 'qa/verlo-e2e',
      database: process.env.NEXT_PUBLIC_SUPABASE_URL === QA_URL,
      commit: process.env.VERCEL_GIT_COMMIT_SHA || null,
      directContact: verified && process.env.NEXT_PUBLIC_VERLO_DIRECT_CONTACT === 'true',
    }, { status: verified ? 200 : 503 })
  }

  if (verified && request.method === 'POST' &&
      path === '/api/webhooks/identik-electronic' &&
      process.env.IDENTIK_ELECTRONIC_WEBHOOK_SECRET &&
      (!process.env.IDENTIK_ELECTRONIC_API_BASE_URL ||
       process.env.IDENTIK_ELECTRONIC_API_BASE_URL ===
         'https://sandbox-electronica.identik.me/api/v2')) {
    return NextResponse.next()
  }

  // OIDC required inside GET (read-only) and POST (one-time send).
  if (verified && request.method === 'GET' && path === '/api/qa/identik/create-signing') {
    return NextResponse.next()
  }

  // One-time manual Github OIDC guarded Sandbox signing request, QA only.
  if (verified && request.method === 'POST' && path === '/api/qa/identik/create-signing') {
    return NextResponse.next()
  }

  // Authenticated GitHub OIDC is enforced inside the QA-only reconcile handler.
  if (verified && request.method === 'POST' && path === '/api/qa/identik/reconcile-pending') {
    return NextResponse.next()
  }

  if (verified && request.method === 'POST' && path === '/api/qa/identik/reconcile-completed') {
    return NextResponse.next()
  }

  // The archive handler requires signed GitHub OIDC and explicit intent.
  // This allowlist entry applies only to the isolated QA branch/database.
  if (verified && request.method === 'POST' &&
      path === '/api/qa/identik/archive-completed' &&
      (!process.env.IDENTIK_ELECTRONIC_API_BASE_URL ||
       process.env.IDENTIK_ELECTRONIC_API_BASE_URL ===
         'https://sandbox-electronica.identik.me/api/v2')) {
    return NextResponse.next()
  }

  if (verified && request.method === 'POST' && path === '/api/qa/identik/webhook-probe') {
    return NextResponse.next()
  }

  // These actions require a verified Supabase Auth session and independent
  // per-document ownership checks in the handlers. Allow no other new routes.
  if (verified && ['GET', 'POST'].includes(request.method) &&
      ['/api/identik/my-signing', '/api/identik/my-signed'].includes(path)) {
    return NextResponse.next()
  }

  // PowerMarket QA dashboard remains behind verified Supabase Auth and
  // caucion_partner_users checks inside every handler; never opens production.
  if (verified && (
    (request.method === 'POST' && [
      '/api/qa/powermarket/access',
      '/api/qa/powermarket/invite',
      '/api/powermarket/confirm-operation',
      '/api/powermarket/policy-certificate',
      '/api/powermarket/partner-documents',
      '/api/powermarket/contract-reviews/pdf',
    ].includes(path)) ||
    (['GET', 'PATCH'].includes(request.method) && [
      '/api/powermarket/applications',
      '/api/powermarket/contract-reviews',
      '/api/powermarket/quotes',
      '/api/powermarket/policies',
    ].includes(path)) ||
    (request.method === 'POST' && [
      '/api/powermarket/contract-reviews',
      '/api/powermarket/quotes',
      '/api/powermarket/policies',
    ].includes(path)) ||
    (request.method === 'GET' &&
      path === '/api/powermarket/partner-documents')
  )) return NextResponse.next()

  if (verified && request.method === 'POST' && path === '/api/qa/powermarket/submission') {
    return NextResponse.next()
  }

  // QA-only: workflow-specific signed GitHub OIDC + exact 3 demo case guard
  // are enforced inside the route; never open this route in production.
  if (verified && request.method === 'POST' && path === '/api/qa/powermarket/demo-pdfs') {
    return NextResponse.next()
  }

  if (verified && request.method === 'POST' && path === '/api/qa/contracts/lifecycle') {
    return NextResponse.next()
  }

  // Read-only Temporarios views: each handler validates the logged-in user's
  // Supabase access token and verifies resource ownership.
  if (verified && request.method === 'GET' && [
    '/api/temporarios/mine',
    '/api/temporarios/contracts',
    '/api/temporarios/contracts/pdf',
  ].includes(path)) {
    return NextResponse.next()
  }

  // Existing Temporarios customer handlers remain protected by Supabase Auth,
  // verified synthetic QA identities, and per-resource ownership checks.
  // Open only the QA-isolated flow needed for a real sandbox checkout.
  if (verified && request.method === 'POST' && [
    '/api/temporarios/properties',
    '/api/temporarios/demands',
    '/api/temporarios/matches/commit',
    '/api/temporarios/matches/decide',
    '/api/temporarios/reservations/start',
    '/api/temporarios/reservations/accept-terms',
    '/api/temporarios/reservations/confirm',
    '/api/temporarios/payments/prepare',
    '/api/temporarios/payments/reconcile',
    '/api/temporarios/contracts',
  ].includes(path)) {
    return NextResponse.next()
  }

  // Mercado Pago Sandbox webhook: isolated QA branch/database only.
  // The handler independently verifies the webhook signature and payment with MP.
  if (verified && request.method === 'POST' &&
      path === '/api/temporarios/payments/webhook') {
    return NextResponse.next()
  }

  // Signed GitHub Actions identity is verified inside the QA handler.
  if (verified && request.method === 'POST' && path === '/api/qa/temporarios/lifecycle') {
    return NextResponse.next()
  }

  if (verified && request.method === 'POST' && path === '/api/qa/mi-verlo/isolation') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/qa/contracts/preflight') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/qa/notifications/preflight') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/qa/mi-verlo/preflight') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/mi-verlo') {
    return NextResponse.next()
  }

  // Read-only CEO indicators; the handler independently requires a verified
  // Supabase Auth session and an allowlisted admin identity.
  if (verified && request.method === 'GET' && path === '/api/admin/dashboard') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/qa/identik/connectivity') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/qa/identik/schema-preflight') {
    return NextResponse.next()
  }

  // Read-only provider URL check; handler verifies exact workflow OIDC and SHA.
  if (verified && request.method === 'GET' && path === '/api/qa/identik/signing-url-check') {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' && path === '/api/qa/identik/readiness') {
    return NextResponse.next()
  }

  // The signed artifact endpoint performs its own contract-role and token checks.
  // Permit it only on the isolated QA branch with Identik's Sandbox URL.
  if (verified && request.method === 'POST' &&
      path === '/api/qa/identik/signed-artifact' &&
      (!process.env.IDENTIK_ELECTRONIC_API_BASE_URL ||
       process.env.IDENTIK_ELECTRONIC_API_BASE_URL ===
         'https://sandbox-electronica.identik.me/api/v2')) {
    return NextResponse.next()
  }

  if (verified && request.method === 'GET' &&
      (path === '/api/qa/tradicionales/preflight' || path === '/api/qa/tradicionales/result')) {
    return NextResponse.next()
  }

  if (verified && path === '/api/qa/tradicionales/media' && request.method === 'POST') {
    return NextResponse.next()
  }

  if (verified && path === '/api/qa/tradicionales/notify' && request.method === 'POST') {
    return NextResponse.next()
  }

  if (verified && path === '/api/lead-intake' && request.method === 'POST') {
    const data = await request.clone().json().catch(() => null)
    const email = String(data?.email || '').trim().toLowerCase()
    const source = String(data?.source || '').trim()
    const role = String(data?.role || '').trim()
    const intent = String(data?.intent || '').trim()
    const validRole = (role === 'owner' && intent === 'owner_new_listing') ||
      (role === 'tenant' && intent === 'tenant_search')

    if (email.endsWith('@example.com') && source.startsWith('qa_e2e_') && validRole) {
      return NextResponse.next()
    }
  }

  return NextResponse.json({ error: 'QA_API_LOCKED' }, {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export const config = { matcher: ['/', '/temporarios/:path*', '/api/:path*', '/buscar', '/propietario/publicar-v2'] }

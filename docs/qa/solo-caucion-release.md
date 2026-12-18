# Solo caución — release guard (2026-12-18)
 
A distinct product for a tenant with an external precontract. Entry: /caucion.
Existing /powermarket, /mi-verlo and /control/seguimiento gain a separate panel.
No new lead_intake, user_profiles, matches, traditional contracts, fees, signature
requests, or existing caucion_* records are created by the new module. Maxi's
existing active partner membership and the existing commercial allowlist are
read, not changed. The portal uses the existing verified-auth callback and
shouldCreateUser only in its separate access endpoint.

## Release order
1. Confirm TypeScript, unit/regression and mocked browser tests are green. QA must
   use the QA Supabase project only, synthetic accounts and no real provider sends.
2. Verify end-to-end with synthetic identities and private documents, including a
   new applicant and pre-existing tenant, partner operator, and commercial viewer.
   Unrelated users must get 403/404, and anonymous users must get 401 or 404.
3. Review the additive migration; apply to production only after verification.
   No existing table, grant, bucket policy, trigger or record is rewritten.
4. Merge with the feature flag absent/false; check the existing dashboards.
5. Enable NEXT_PUBLIC_SOLO_CAUCION_ENABLED=true for production **only** and redeploy.
   Verify actual production routes and authorized views before promoting acquisition.
   Roll back the feature by disabling the flag and redeploying; retain data and
   never delete submitted documents or old records to roll back UI code.
   The isolated preview enablement requires the exact feature branch and QA DB.
   Existing preview environment variables must not be copied from production.

## Data and operations
- Precontract mandatory; income proof mandatory if formal income; no documents
  are exposed in the commercial panel. The applicant's DNI is declared, not
  certified biometric identity. Private file URLs are signed for 60 seconds;
  no new public storage policy. Combined initial upload <3.8 MB, each file ≤3.5 MB.
- Partner reviews, precalifies, publishes a quote, the authenticated applicant
  accepts, partner instructs payment, records confirmed external payment and
  publishes the actual issued policy. No MercadoPago, contract fee or Signatura.
- Commission is estimated at 50% of the net premium specifically registered by
  the partner, not the total quoted premium or actual commission receipt.
- Shared email outbox uses unique solo-caucion keys and generic, private-safe copy;
  direct push is separated per user in a new subscription table. No real provider
  messages are sent in QA. Push acceptance is not evidence of device receipt.
- A status change is compare-and-swap by revision; database triggers audit it.
  The module requires an individually granted partner/verified commercial
  account for privileged views; customer operations are scoped to Auth user id.

## Evidence
- Executed 11 unit cases and full repository TypeScript locally, passed.
- QA database: fresh separate tables/bucket, RLS enabled (no anon/authenticated
  SELECT privileges); production storage-policy inspection found no broad policy
  applying to the new bucket. In a rolled-back transaction tested submission,
  duplicate prevention, invalid transition, approval → quote/accept → external
  payment confirmation → issuance, eight audit entries, unchanged existing match
  and contract counts. No emails or partner interactions in this test.
- Existing mocked PowerMarket and 13 auth cases passed; service-worker click tests
  passed. Existing commercial access test expects Alejandro's email to be denied
  with no env allowlist, which conflicts with the explicit allowlist already
  present at the base commit 49194ed. The exact test also fails on unmodified base;
  intentionally not changed in this release.
- The mocked browser suite is included as a branch CI gate. Local Playwright
  browser download was unavailable; do not claim it was executed until CI passes.
- No production migration, production flag change or provider actions at time of
  authoring this evidence. Real email delivery, push receipt and production
  PowerMarket use still require verification before activation.
- The independent legacy signing gate was also run on the unmodified base
  49194ed: exactly the same 119 passes and nine failing test names as the
  feature CI (guarantor annexes/onboarding, monitoring, signing gate and
  presentation). No contract code or legacy tests were changed.

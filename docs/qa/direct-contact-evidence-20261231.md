# QA local — contacto directo (31/12/2026)

## Isolation
No production deployment, remote database write, real Signatura call, payment or customer communication. Browser requests mocked, QA flag on, synthetic accounts; SQL run in local isolated PostgreSQL.

## Evidence
- 121 selected Playwright tests: 112 passed, 9 failed. Same 9 fail on baseline 26a5f2f (static source assertions in closing-owner-staged-draft, guarantor-contract-annexes, guarantor-onboarding and signatura-contract-finalization). They must be reconciled with runtime behavior before release; don't treat static checks as end-to-end proof.
- 4 separate service worker click tests passed.
- Real local PostgreSQL: two simultaneous closing starts serialized, only one contract, role-specific tokens, no private contact before both consents and verified tenant identity; access/guarantee/telemetry fixtures passed.
- Local Chromium: owner/tenant form and contact gates, identity only on contact request, WhatsApp popup (synthetic number), help, guarantee selection and navigation into closing. Contract lifecycle screens rendered with simulated API states, not a real end-to-end provider transaction.
- Notifications: real notification logic, outbox, mail transport and service worker exercised with stubs; both roles receive role-specific contact-ready and rental-active events; duplicate events suppressed; synthetic addresses only. No proof of real delivery.

## Local fixes
- Refresh verified identity badge in candidate card from direct contact state.
- Signed contract header says ALQUILER ACTIVO.
- Final signing reconciliation triggers deduplicated push/email to both roles through existing notification layer, only within existing QA flag and synthetic-address safeguards.
- Updated outdated mock fixture for selected per-contract guarantee; adapted SQL local test schema/fixtures.

## Release gates
- Resolve/validate 9 baseline suite failures with behavioral coverage, not just source assertions.
- Verify full generated/agreed/signed lifecycle from the actual APIs against a completely isolated DB and provider stubs.
- Review selective production changes, migrations and feature-flag activation separately. Existing direct-contact guard is tied to QA project and notifications are synthetic-only. Do not merge entire QA branch or switch project IDs. No production authorization in this task.
- Verify device-level push and email inbox delivery separately with test recipients and no Signatura charges.

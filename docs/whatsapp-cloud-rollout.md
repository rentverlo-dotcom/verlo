# WhatsApp Cloud API — VERLO

New independent transactional notifications channel; legacy disabled WhatsApp adapter remains inert.
Initial scope: daily match digests and selected Traditional/PowerMarket business milestones.
No GHL, bulk reactivation, advertising changes, or public sensitive URLs.

## Release gates

1. In Meta create a separate VERLO WhatsApp app in existing VERLO portfolio. Register the active business line and verify ownership. Do not change VerloAds.
2. In Meta WhatsApp Manager submit these static templates in Spanish (Argentina, es_AR). Request Utility classification, but Meta decides actual classification. Do not enable until approved:
   - verlo_coincidencias: "Hola. Tenés nuevas coincidencias en VERLO. Ingresá a https://verlo.lat/mi-verlo para revisarlas. Respondé BAJA para dejar de recibir avisos por WhatsApp."
   - verlo_novedad: "Hola. Hay una novedad en tu operación de VERLO. Ingresá a https://verlo.lat/mi-verlo para consultar los próximos pasos. Respondé BAJA para dejar de recibir avisos por WhatsApp."
3. Apply and verify docs/whatsapp-schema.sql in QA, then production. Server-only tables with RLS. Check service_role privileges and public denial. No existing tables modified.
4. Configure server-only Vercel production variables: WHATSAPP_GRAPH_VERSION (supported Graph version), WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_NUMBER (international digits), WHATSAPP_ACCESS_TOKEN (system user with messaging permission), WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN (random).
5. Set callback https://verlo.lat/api/webhooks/whatsapp and subscribe to messages for this business number. GET verifies token, POST verifies HMAC over exact body and checks phone ID. Never share keys in chat.
6. Deploy and verify. Keep VERLO_WHATSAPP_ENABLED unset/false until schema, templates and callback are confirmed. Set true only for production after review. Mi VERLO shows opt-in only once configured. User must actively send one-time ALTA challenge from their own WhatsApp. No outbound messaging for historical recipients without consent.
7. Use an authorized test user with consent: trigger one fresh event, verify provider ID and delivered/read webhook, check BAJA and duplicate suppression. Only then call the channel operational. Accepted is not delivered. Do not retry unknown/processing records automatically.
8. Rollback: disable VERLO_WHATSAPP_ENABLED; email and push unchanged. Existing subscriptions can be withdrawn in Mi VERLO or by BAJA. No message replay.

## Limitations

This is not a chatbot or a WhatsApp inbox. Temporarios, incoming support messages, marketing campaigns, automated retries and dashboard analytics are not part of the initial rollout. Generic static notifications protect personal and financial data. Templates must be approved and costs depend on Meta's classification and current pricing.

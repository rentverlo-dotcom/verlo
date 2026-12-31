# Contacto directo — QA (31/12/2026)

Rama aislada `feature/contacto-directo-20261231`. No desplegar a producción ni aplicar las migraciones en producción hasta aprobar el flujo y preparar el cambio de release.

## Alcance
- Formulario de propietarios e inquilinos: consentimiento obligatorio de WhatsApp vinculado al número exacto; activación de avisos opcional; recordatorio de email y spam. Se mantiene la activación push existente y magic link.
- Usuarios anteriores: consentimiento explícito, sin backfill. El backend comprueba autorización, titularidad de la cuenta, compatibilidad disponible e identidad Signatura del inquilino antes de entregar el número. No expone teléfonos en los datos generales del dashboard.
- WhatsApp, visita fuera de VERLO y comienzo contractual explícito por cualquiera de las partes. Un contrato por match; tokens individuales. Nunca se fabrican los OK comerciales. Los contratos anteriores en curso conservan sus accesos.
- Elección de modalidad existente (garante personal o solicitud PowerMarket de esta búsqueda). Se mantienen condiciones y aceptación bilateral, pago, reglas de garantía, Signatura, contrato y evidencia; sin alteraciones de precios.
- Demo de propietarios y seguimiento de consentimiento, contacto habilitado, aperturas de WhatsApp e inicios de cierre. Las aperturas no prueban conversaciones efectivas.

## Seguridad QA
Las dos migraciones aditivas `20261231120000_direct_contact.sql` y `20261231123000_direct_contact_eligibility.sql` fueron aplicadas únicamente al proyecto VERLO-QA (`anptswspguyotnasoacq`). La bandera pública exige explícitamente ese proyecto más `NEXT_PUBLIC_VERLO_DIRECT_CONTACT=true`. No se modificó Auth, servicio push, transporte de correo ni producción. Las notificaciones directas nuevas están desactivadas por defecto en QA; no habilitar envíos a personas reales. Los fixtures se ejecutan únicamente en PostgreSQL local descartable.

## Pruebas
- `npx tsc --noEmit`
- `npx playwright test tests/qa/direct-contact-flow.spec.ts`
- `PGLITE_MODULE_PATH=<ruta local de PGlite dist/index.js> node tests/qa/run-direct-contact-local.mjs`
- `EMBEDDED_POSTGRES_MODULE_PATH=<ruta local de embedded-postgres dist/index.js> node tests/qa/run-direct-contact-concurrency.mjs`
- Con una compilación local con variables QA y credenciales ficticias (no copiar secretos reales), iniciar Next en localhost:3345 y ejecutar `CHROMIUM_PATH=<chromium local> LOCAL_VERLO_URL=http://127.0.0.1:3345 node tests/qa/run-direct-contact-browser.mjs`. El navegador intercepta las peticiones externas y simula las respuestas del dashboard/API de contacto.

Regresión seleccionada: 77 de 85 pruebas anteriores pasan; las ocho restantes también fallan sin estos cambios en el commit base `26a5f2f925a17a45acfdeb7b67df08cf997d6a74`. Cinco pruebas nuevas pasan. Fixtures y concurrencia en dos sesiones reales PostgreSQL local pasan. El navegador Chromium local pasó el formulario, la demo completa, los bloqueos de identidad/consentimiento, la apertura de WhatsApp y el inicio de cierre, usando respuestas simuladas.

## Antes de producción
Verificar intake, sesión real por magic link y endpoints integrados en el entorno QA existente, recuperación de usuarios anteriores y ambos roles, entrega real de email/push en dispositivos autorizados, garantía/contrato/pago/firma de ambos caminos con los proveedores en ambiente de prueba. Validar las ocho regresiones históricas y revisar release guard, destinatarios QA y URLs de notificación. No existe autorización en esta etapa para cobrar, firmar, publicar la rama o migrar producción.

## Contact request, commercial follow-up and insurance
- New identity creation requires an authenticated tenant, an eligible match, both saved contact permissions and a prior explicit request for WhatsApp. No global registration-triggered identity creation; reuse verified identities and in-progress reservations.
- Both match cards expose existing relevant profile fields, without document images, exact private address or unrestricted contact data.
- Record first and latest authorized phone access per role; this is not proof that a WhatsApp message was sent. Follow-up queue proposes review after 24 hours if no closing, plus explicit help requests.
- Existing notification ledger is reused with a per-match/per-recipient key, role-specific text, and reconciliation hooks. QA notifications remain opt-in, synthetic recipients only. No paid identity, payment, signature or real notification is triggered by these checks.
- Migration 20261231133000 applied only in QA; browser test requires a locally installed Chromium executable. Production release remains prohibited pending QA validation.

## Corrección de alcance
Se retiran las ofertas de seguros adicionales, sus CTA, endpoints públicos y seguimiento comercial hasta acordar el producto. Se conserva la caución existente. No se borran las columnas de QA ni se modifica la base de datos.

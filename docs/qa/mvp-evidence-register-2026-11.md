# ACTA DE PREPARACIÓN DE PRUEBAS REALES — 01/12/2026 (PR #48, NO GO TODAVÍA)

**Alcance congelado.** T1 Temporarios (owner+tenant); TR1 Tradicional con garante (owner+tenant+guarantor); PM1 precalificada, PM2 alternativa aceptada, PM3 rechazo, PM4 solicitud de documentación; negativos: pago pendiente, expiración, firma duplicada, acceso ajeno. Reutilizar cuentas entre modalidades; 8 cuentas recomendadas, tres dispositivos (Chrome Mac, Android Chrome, iOS Safari) y cuatro contratos a firmar mediante Signatura en los recorridos positivos (2+3+2+2 sesiones de firma). Personas reales deberán validar DNI propio. No alterar cuentas históricas para simular estados.

## Resultados de auditoría de solo lectura
- Vercel: `main` producción `ec5b1a8` READY; PR #48 separada, última compilación previa `7dce744` READY. Los commits siguientes requieren verificar SHA de release completo; NEXT build READY no certifica el E2E Playwright ni Signatura.
- Supabase QA: `temporary_matches=1`, `temporary_reservations=1`, `temporary_contracts=0`, `signatura_temporary_contract_signings=0`, `signatura_contract_signings=0`, `contract_guarantors=0`; `caucion_applications=93` (90 submitted, 3 under_review), `caucion_quotes=0`, `caucion_policies=0`; notificaciones temporarias 2 `reservation_confirmed` pendientes.
- Supabase producción: `temporary_matches=2`, `temporary_reservations=2`, `temporary_contracts=1`, `signatura_temporary_contract_signings=0`, `signatura_contract_signings=0`, `contract_guarantors=0`, `caucion_applications=0`, `caucion_quotes=0`, `caucion_policies=0`; `caucion_partner_users=1` activo. No existe evidencia de una firma contractual real.
- SQL producción y QA: `temporary_notification_outbox`, `temporary_push_outbox`, disparador `temporary_notification_push_enqueue`, RPCs de claim de email y push existen. Código envía una notificación `temporary_action_required` al emitir firma temporaria (un evento/idempotencia por firmante, fanout email+push); entrega aún sin certificar. `TEMPORARY_NOTIFICATION_DELIVERY_ENABLED=false` en producción.
- Vercel producción: `SIGNATURA_PRODUCTION_ENABLED=false`, `SIGNATURA_CONTRACT_PRODUCTION_ENABLED=false`, `SIGNATURA_IDENTITY_PRODUCTION_ENABLED=false`, `SIGNATURA_SIGNER_BINDING_CERTIFIED=false`, `SIGNATURA_GUARANTOR_CLAUSE_APPROVED=false`. Ausentes: `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED`, `SIGNATURA_TEMPORARY_CONTRACT_ENABLED`, `VERLO_GUARANTOR_INVITES_LIVE`, `VERLO_GUARANTOR_ACCOUNTS_LIVE`, `VERLO_GUARANTOR_AUTH_MAIL_READY`. No declarar flujo habilitado.
- Las variables QA de Signatura/URL de Supabase están asociadas a otras ramas. `fix/temporarios-signatura-contracts` no tiene aislado un entorno QA completo; el middleware y auth exigen QA + `@example.com`, lo cual impide usar actores reales para biometría en esa Preview.
- PowerMarket: función `caucion_confirm_partner_operation` inspeccionada en QA y producción: requiere operador activo, póliza pendiente, solicitud/cotización vigentes y contrato del mismo inquilino. No exige aprobación contractual de PM. El socio real debe probar y registrar pago; nunca fabricar confirmación.
- Signatura primer flujo de identidad YA fue probado en QA (declaración y biometría). No repetirlo por rutina. No equivale a validar firmas contractuales 2/3 partes.

## Correcciones preparadas en PR #48 sin activar proveedores
1. URL de retorno de Signatura Temporarios validada antes de reservar documento pagable; SHA del documento confirmado. Creación permite piloto controlado antes de certificar biometría final, pero `reconcile` no finaliza sin prueba positiva y `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED`.
2. Un solo evento transaccional de firma Temporarios para alimentar email+push, idempotente. Falta probar despacho/recepción real una vez activado `TEMPORARY_NOTIFICATION_DELIVERY_ENABLED`.
3. La pantalla de contrato Temporarios muestra `blocked`/`unavailable` y refresca al regresar del proveedor; Mi VERLO Tradicional explica bloqueos de pago, caución o garante en vez de ocultarlos.
4. Alta de declaración de identidad Tradicional valida URL de retorno antes de reservar la operación pagable.
5. Corregido el copy engañoso de garante que indicaba «solo QA» en la pantalla de usuario.
6. Tests Playwright de preflight/documento/firma/privacidad/colas añadidos; no declarar PASS sin observar ejecución CI para el SHA exacto.

## Condiciones de inicio de pruebas humanas (sin ampliar alcance)
- PR #48 revisada, CI y Preview READY para último SHA, merge controlado a main y producción READY, rollback listo. Las migraciones de tabla Temporarios fueron aplicadas de manera aditiva a QA y producción; NO repetirlas.
- Verificar real SMTP/Auth de cuenta garante, habilitar sus tres flags de acceso solamente con evidencia de correo real y requisito de cláusula legal. Confirmar correo y Push efectivos para ambos participantes.
- Signatura: habilitación pilotada y controlada con 2/3 personas independientes; no marcar `SIGNATURA_SIGNER_BINDING_CERTIFIED` ni `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED` como «certificado» sin evidencia del proveedor. Primer documento con credenciales reales y consentimiento explícito puede consumir crédito; no reintentar creación si resultado incierto.
- Mercado Pago: confirmar monto/operación aprobada mediante webhook verificado, sin probar cobros con registros ficticios en producción. PowerMarket requiere participación del operador externo y confirmación de cobro propio.
- Evidencia requerida: una sesión por rol con captura de estado, IDs privados en registro interno, pago autorizado, webhook verificado, DNI del propio firmante, contrato PDF/certificado/ZIP, descarga desde Mi VERLO, entrega de email+push, pruebas negativas de permisos y duplicados.
- No reactivar 268 contactos ni publicidad hasta firmar y descargar en producción; sin evidencia real, resultado **NO GO**.

---

# ESTADO DE INTEGRACIÓN SIGNATURA TEMPORARIOS — 01/12/2026 (PR #48 ABIERTA)

- **Alcance contractual firme:** en Temporarios firman propietario e inquilino mediante Signatura con validación biométrica y archivo del PDF, certificado y ZIP; en Tradicionales firman propietario, inquilino y garante cuando corresponda. Aceptación electrónica no sustituye firma.
- **Código aislado:** PR #48, rama `fix/temporarios-signatura-contracts`, sin merge a `main` ni alteración de las flags de producción. El build del commit `d0cdfcd` fue READY en Preview, pero este hecho NO valida las firmas reales. Los cambios posteriores exigen CI y Vercel READY sobre el SHA exacto.
- **Bases QA y producción:** aplicada la migración `signatura_temporary_contract_signings` tanto en QA `anptswspguyotnasoacq` como en producción `bmgrpcqrdvwculrisasi`. Verificación en ambas bases: tabla vacía, RLS habilitado, roles `anon` y `authenticated` sin SELECT directo. Migración aditiva sin alterar datos ni estados existentes; las firmas siguen desactivadas y el código no se ha fusionado.
- **Integración:** inicio autorizado desde cada reserva acreditada con dos aceptaciones, DNI individual por firmante, documento Signatura único por contrato, idempotencia contra cobros repetidos, URL solo del usuario autenticado, conciliación con webhook HMAC DS de ambos, DNI biométrico y PDF/certificado/ZIP privado inmutable; descarga desde pantalla contractual de Mi VERLO Temporarios.
- **Comunicación:** aviso transaccional `signature_ready` a ambos participantes mediante cola nativa de VERLO, con claves idempotentes; no GHL ni WhatsApp. En QA solo se permite correo sintético y no se envía mediante proveedor.
- **QA y seguridad de entornos:** el candidato Preview solo admite QA si combina rama exacta, base QA y `SIGNATURA_QA_ENABLED=true`. Se comprobó que las variables específicas de QA existentes pertenecen a otras ramas: sin vínculo seguro de entorno QA para esta rama, no afirmar E2E real. `SIGNATURA_TEMPORARY_CONTRACT_ENABLED` y las certificaciones siguen como habilitación separada.
- **Suite propia:** workflow `temporarios-signatura-release-gate.yml` con `npx tsc --noEmit` y regresión Playwright de contrato tradicional, temporario, DNI, autorizaciones, doble cargo y descargas sin llamar a Signatura. **Pendiente resultado CI sobre último SHA**; no equiparar tests offline con evidencia real.
- **PENDIENTE antes de lanzamiento de firma:** 1) CI/Preview READY SHA final; 2) revisión del flujo de emails/push, permisos y compensación de fallos; 3) ambiente QA seguro para prueba integrada; 4) corroborar link de cada firmante, biometría y artefactos con Signatura real, una sola operación controlada y autorización del usuario; 5) migración productiva revisada y verificada; 6) flags productivas habilitadas solo después de certificación y monitoreo; 7) comprobar Tradicionales + Temporarios en Mi VERLO. No iniciar campañas de reactivación antes de eso.
- **Producción:** permanece `main`; no hubo operaciones reales, créditos Signatura consumidos, envío de campaña ni cambios de flags por esta PR.

---

# AJUSTE DE FIRMA SIGNATURA — 01/12/2026 (PR #47 FUSIONADA A MAIN; ACTIVACION REAL PENDIENTE)

- **Problema concreto confirmado:** en la ruta de alta contractual, el mapeo de IDs de firma dependia de que `POST /documents/create` incluyera valores BI/EM aunque la lista tuviera el largo esperado. Si el proveedor enviaba dos firmas con solo ID, VERLO bloqueaba sin recuperar `GET /documents/{id}` del mismo documento ya facturable.
- **Solucion aislada:** `resolveSignaturaSignerIds` primero intenta mapear BI(DNI) + EM(mail) desde la respuesta inicial; si falla, lee **una vez el mismo documento por GET** y vuelve a mapear. Exige ID de documento identico, identidades unicas y DNI exactos; ante ambiguedad conserva la reserva y exige conciliacion manual, sin crear otro documento ni asignar por posiciones.
- **Pruebas:** GitHub Actions #46659435104 SUCCESS (TypeScript y Playwright sin proveedor, pagos ni correos). Incluye casos respuesta de creacion parcial, firmas desordenadas, ID ajeno, DNI repetido y ausencia de GET innecesario.
- **Entrega:** PR #47 fusionada a `main`, commit `8715ae08d84a08c5e0bd01c8e7b1856820da003a`. Las flags Signatura NO fueron modificadas; no hubo mutaciones de datos Supabase ni consumo de creditos. El deploy productivo correspondiente debe verificarse READY antes de afirmar disponibilidad del nuevo codigo.
- **Bloqueo de certificacion real se mantiene:** QA `signatura_contract_signings`=0, aunque tiene 2 declaraciones de identidad y 4 eventos webhooks (2 DS, 2 DC). Esos eventos NO demuestran la firma contractual de dos personas. Antes de activar flags de creacion/firma, se requiere validar URL individual de cada firmante, asociacion BI/EM y archivado completo con un documento contractual controlado. `SIGNATURA_PRODUCTION_ENABLED`, `SIGNATURA_IDENTITY_PRODUCTION_ENABLED`, `SIGNATURA_CONTRACT_PRODUCTION_ENABLED`, `SIGNATURA_SIGNER_BINDING_CERTIFIED` permanecen false; `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED` ausente.

---

# ACTA DE LIBERACION — MONITOREO DE OPERACIONES — 01/12/2026

**Despliegue verificado:** GitHub PR #46 fusionada a `main`, commit `526a64c5b956e6399aabe1f41e07a94542836341`. Vercel producción `dpl_D2EzHfWdAA4DQxeQ8UGrFWZj1Jes` READY y el dominio `verlo.lat` apunta exactamente a ese deployment. GitHub Actions #46644088869 SUCCESS y Preview del mismo cambio READY.

- Soporte `SupportEmailBubble`: formulario visual y correo recibido en Zoho confirmados por capturas reales del usuario el 01/12; NO está roto.
- PostHog: proyecto 624428 coincide con el token instalado en Vercel; desde esta versión `capture_exceptions: true`, con fallbacks de error en Next.js. La conexión PostHog conserva **cero** destinos de alerta configurados y no incluye permiso `hog_function:write` para crearlos. No afirmar que PostHog envíe mails de nuevas excepciones sin configurar un destino real.
- Incidentes críticos de servidor: fallos internos de webhooks Mercado Pago/Signatura, conciliación de documento/firma, despacho/recuperación ZeptoMail generan intento automático de correo a `hola@verlo.lat` y registro persistente con deduplicación por categoría/hora. El registro evita datos privados; el aviso usa el ZeptoMail que ya estaba aprobado y habilitado. No altera el resultado de las operaciones.
- Control periódico `/api/cron/operations-health`: 14:00 UTC (=11:00 ART), una vez al día en Vercel Hobby. Detecta mails y notificaciones temporarias atascadas (más de 45 min) y `reconciliation_required` en firma. Es de lectura sobre transacciones; no reprocesa cobros, firmas ni mensajes a clientes.
- Tabla `public.verlo_operational_incidents` creada por migración `20261201090000` y verificada en Supabase PRODUCCION: RLS=true, anon/auth sin SELECT, 0 incidentes al liberar. El backend usa service role sin revelar datos de clientes.
- Vercel después de release: consulta de últimos 30 minutos sin clusters de runtime errors ni logs error/fatal. Esto no prueba que todas las operaciones comerciales funcionen; la primera prueba integral se mantiene.
- **No probado aún:** recepción de una alerta sintética de monitoreo y captura de un error real por PostHog. La lógica de alertas tiene 8/8 tests aislados, con DB y proveedor simulados. La captura de un error desde una página real y el destino de alertas de PostHog deberán verificarse aparte.
- Créditos ZeptoMail: USD 2,50 por 10.000 envíos según tarifa publicada; compra prepaga, no tarifa mensual fija. La cantidad comprada no garantiza recepción ni evita rebotes. El usuario gestiona recarga/créditos en su cuenta Zoho.
- **No se cambiaron las flags de Signatura, no se cobraron operaciones, no se consumieron créditos de firma y no se envió la campaña de 268 contactos.**

---

# Monitoreo de incidentes comerciales — 01/12/2026

## Objetivo y evidencia
- **Soporte**: probado por el titular con captura real de formulario de VERLO y correo recibido en Zoho Mail. Formulario global `SupportEmailBubble`, endpoint SMTP hacia `soporte@verlo.lat`, casilla con entrega confirmada. NO volver a declararlo roto ni migrarlo sin evidencia.
- **ZeptoMail**: tarifa pública indicada USD 2,50 por paquete de 10.000 correos, prepagos; la compra de créditos NO garantiza entrega ni recepción. Separar el soporte SMTP existente del envío transaccional API.
- **PostHog**: proyecto 624428 comparado con token de Vercel producción (coincidencia comprobada), analytics y replay ya configurados; antes del cambio no existían destinos de alertas de error (`error-tracking-alerts-list`: 0). La conexión PostHog no tiene permiso para crear estos destinos, por lo que no se afirma que estén habilitados.
- **Vercel**: errores de runtime visibles en Logs, pero ausencia de error no certifica una operación ni detecta estados de negocio atascados.

## Implementación controlada
- `app/layout.tsx` activa `capture_exceptions: true` sobre el PostHog existente, manteniendo redacción de URLs y entradas. Nuevos `app/error.tsx` y `app/global-error.tsx` permiten reintentar, ir a Mi VERLO y contactar soporte, advirtiendo no repetir pagos ni firmas sin comprobar su estado.
- `lib/monitoring/operational-incidents.ts` registra errores productivos con fingerprint no personal por categoría y hora en `verlo_operational_incidents`, evita el envío repetido del mismo tipo de incidente, avisa al operador por ZeptoMail a `hola@verlo.lat` y deja los fallos del proveedor como pendientes para recuperación controlada, sin reenvíos automáticos en resultados inciertos.
- Puntos de control de severidad alta: errores inesperados del webhook Mercado Pago, fallo al persistir webhook autenticado Signatura, errores 5xx de conciliación contractual, fallo de despacho ZeptoMail o de su recuperación diaria.
- Cron de salud `/api/cron/operations-health` a `0 14 * * *` UTC, limitado al entorno `main` y a `CRON_SECRET`. Revisa solo lectura: mails pendientes/error/unknown con más de 45 minutos, notificaciones temporarias atascadas y casos de firma `reconciliation_required`. No cobra, firma, reenvía campañas ni muta las operaciones.
- Migración `supabase/migrations/20261201090000_verlo_operational_incidents.sql` **aplicada y verificada en producción**: tabla existente, RLS=true, ni anon ni authenticated tienen SELECT, recuento inicial de incidentes 0.
- **Pruebas:** GitHub Actions #46643252125 concluido SUCCESS; 8 tests locales con provider y DB simulados, sin enviar correos reales. Último Preview de Vercel `e632584` READY.
- **Límite**: no hay aún verificación de que llegue un correo automático de incidente real a `hola@verlo.lat` ni confirmación de captura de una excepción real en PostHog. La configuración no monitoriza fallos invisibles que no emiten señal ni se reflejan en estados consultados; no promete cobertura 100%.
- **Liberación**: código en rama `fix/operational-incidents-monitoring-20261201`; NO fusionar hasta verificar CI y Preview. La tabla privada ya existe y no contiene datos de clientes.

---

# Auditoria Signatura + pagos — 01/12/2026 (rama controlada)

> Estado: **codigo corregido y pruebas offline; no confundir con E2E real**. Produccion mantiene los flags Signatura de firma e identidad en false. Sin gastos, solicitudes a Signatura, cobros, correos masivos ni mutaciones de Supabase prod en esta tanda.

## Hechos productivos verificados (Supabase VERLO / Vercel)
- Supabase produccion `bmgrpcqrdvwculrisasi`: existen `signatura_contract_signings`, `signatura_tenant_identity_bindings`, `signatura_webhook_events`, `contract_guarantors`, `guarantor_documents`, `lead_contracts`, `lead_payments`, `rentals` y `caucion_policies`. Las tablas sensibles tienen RLS habilitado y sin SELECT directo para anon ni authenticated; bucket `private-documents` existente y privado.
- Conteos operativos verificados el 01/12: `signatura_contract_signings=0`, `signatura_tenant_identity_bindings=0`, `signatura_webhook_events=0`, `contract_guarantors=0`, `lead_payments approved=0`, `rentals=0`, `lead_contracts agreed/signed=0`, `caucion_policies payment_confirmed/issued=0`. Coincide con la etapa pre-relanzamiento; NO es prueba de cobro ni firma completa.
- La conexion a Supabase QA devolvio permiso denegado en esta auditoria. Se conserva evidencia de la primera validacion biometrica y declaracion ya terminada el 25/11 en QA, sin volver a consumir creditos.
- Vercel produccion: `SIGNATURA_PRODUCTION_ENABLED=false`, `SIGNATURA_IDENTITY_PRODUCTION_ENABLED=false`, `SIGNATURA_CONTRACT_PRODUCTION_ENABLED=false`, `SIGNATURA_SIGNER_BINDING_CERTIFIED=false` y `SIGNATURA_GUARANTOR_CLAUSE_APPROVED=false`; `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED` sin configuracion constatada. No habilitar a ciegas.

## Guardas de dinero confirmadas por lectura del codigo vigente
- `lib/identik/traditional-signing-preflight.ts` exige contrato aceptado por ambos, coincidencia de tenant/owner y decisiones tras visita, `rentals` vinculada, `lead_payments.status='approved'` correspondiente al alquiler o credito consumido por ese alquiler, y aprobacion de garante si corresponde. Ningun pago de prueba se genero.
- `lib/powermarket/signing-approval.ts` permite contrato SIN caucion, pero con caucion exige aplicacion vigente y una poliza del contrato exacto con `payment_confirmed_at` y operador; la mera precalificacion no alcanza. No confundir con validacion de revision de texto ya sustituida. Tests heredados estaban desactualizados y se reemplazaron por contratos de prueba que reflejan este gate actual.
- La reserva unica por `lead_contract_id` en `signatura_contract_signings` precede a toda creacion facturable Signatura.

## Cambios aislados en `fix/signatura-payment-finalization-20261201` (NO en produccion)
1. `lib/signatura/contract-auth.ts` autoriza propietario/inquilino firmantes reales con Auth confirmada y validacion de participacion puntual; las flags de ALTA DE GARANTES no bloquean firmas ordinarias. Las flags de activacion Signatura y RLS se mantienen.
2. `lib/signatura/contract-identity.ts`: DNI legal unico por firmante y email, y vinculo explicito de cada signature ID a `validations.BI.value` del proveedor, sin inferir posiciones. La API publica de Signatura confirma ese formato (`AR:NNNNNNNN`) y `GET /signatures/{id}/biometrics` entrega `document_number`. Ante ausencia de datos, SE BLOQUEA; no certificar la asignacion con tests sinteticos como si fuera un E2E.
3. `app/api/signatura/contract-signing/route.ts`: validaciones BI + EM concretas por firmante; elimina orden secuencial (no asumir que el plan de creditos prepagos lo soporte); recupera por GET un documento ya creado, registra `document_id` inmediatamente para recuperacion manual, sin autorizar segundo documento facturable ante datos incompletos.
4. `app/api/signatura/contract-reconcile/route.ts`: valida DS webhook HMAC guardado, documento `CO`, firma `CO`, BI validada por cada firmante y coincidencia de DNI con contrato; guarda PDF, certificado PDF y ZIP de evidencia completos, privados e inmutables, con reintentos idempotentes solo si bytes coinciden. Sin evidencia completa, no marca el registro `completed`. Sin exponer biometria/photos a UI/logs.
5. `app/api/signatura/contract-signed/route.ts` y `components/signatura/MySignaturaContractSigning.tsx`: enlaces privados renovables de 60 s para cada firmante autorizado, contrato, certificado y ZIP. Los documentos archivados no vencen a los 60 s.
6. Playwright sin llamadas externas: bateria enfocada en identidad, caucion, pago y garante; correccion de fixtures de tests viejos que exigian revision contractual pasada en lugar de confirmacion de pago vigente. Pruebas offline no equivalen a firma contractual real.

## Gate residual NO subsanable por editar un flag
- Confirmar mediante un documento real controlado o evidencia oficial puntual del proveedor la asignacion exacta de las firmas BI/EM, invitacion y URL personal por dos/tres participantes. Se comprobo declaracion inicial del tenant, no ese flujo contractual completo. El generador falla cerrado si faltan campos de identidad.
- Revision juridica de fianza personal antes de aprobar `SIGNATURA_GUARANTOR_CLAUSE_APPROVED`.
- Prueba real y acotada posterior al primer pago genuino: dos usuarios / 3 si hay garante, pago VERLO, caucion cuando exista, firma y webhooks, archivado ZIP/certificado, descargas y Email+Push. No fabricar datos, gastos ni firmas.
- **El modulo no puede declararse 100% probado en produccion** mientras esta prueba no exista; la ausencia de eventos reales es una limitacion verificable, no una tarea de UI adicional.

---

# CORTE OPERATIVO ACTUALIZADO - 30/11/2026 | VERLO YA EN PRODUCCION

> Esta entrada reemplaza los estados previos de "no migrado a main" y los bloqueos de proveedor de correo que quedaron desactualizados en el historial de QA. La evidencia anterior se conserva debajo como historico; NO interpretarla como estado actual.

## Entorno productivo y fuente de verdad
- Produccion: https://verlo.lat; Vercel equipo `verlos-projects-b9e9c595`, proyecto `verlo_punto_0`, GitHub `rentverlo-dotcom/verlo` rama `main`; Supabase produccion ref `bmgrpcqrdvwculrisasi`. QA separado `anptswspguyotnasoacq`.
- Antes del corte de variables, produccion Vercel READY en `87beb381a34db8ae313efc8a4a5272b42cb2ae75`. Node 24.x / Next 15.5.29.
- Branding: `components/VerloBrand.tsx` y recursos dentro del mismo repositorio. NO existe repo independiente VerloBrand.
- Alcance comercial congelado: no agregar funciones; certificar Email + Push reales, firma Signatura con biometria, PowerMarket, pagos y regresion comercial. No gastar creditos ni disparar cobros, firmas o campanas sin prueba controlada.

## Email transaccional - proveedor listo y activacion de configuracion
- Entrega real verificada el 30/11 en bandeja Zoho Mail del titular: correo "VERLO | Prueba real de envio por API" y correo de template "VERLO | Tenes coincidencias de alquiler disponibles" (evidencia visual aportada). No repetir pruebas para demostrar transporte API.
- `lib/notifications/zeptomail.ts`: emisor `notificaciones@verlo.lat`, remitente VERLO, Reply-To `hola@verlo.lat`; Zoho CPaaS API, NO GHL. La aceptacion del proveedor NO equivale por si sola a recepcion; en estos dos casos el titular mostro recepcion real.
- Antes de habilitar: cuatro flags de produccion estaban en `false`: `VERLO_EMAIL_QUEUE_CAPTURE_ENABLED`, `VERLO_EMAIL_CUTOVER_APPROVED`, `VERLO_EMAIL_DISPATCH_ENABLED`, `VERLO_ZEPTO_EMAIL_LIVE`.
- **30/11**: los cuatro flags se editaron a `true` exclusivamente en Vercel Produccion y se volvieron a leer individualmente con valor `true`. Requieren un deployment de produccion que incorpore la nueva configuracion para que el runtime quede efectivo. No declarar correos automaticos E2E certificados hasta verificar deployment READY, variables en el runtime y un evento operacional real controlado.
- Supabase produccion `verlo_email_outbox`, lectura sin cambios: 2 registros `accepted` de pruebas administrativas (`match_digest_tenant`, `reactivation_match`); 0 registros `pending`/`failed` elegibles; 0 reactivaciones pendientes. Funciones `verlo_email_claim` y `verlo_email_finish` existentes. Al habilitar no hay un backlog listo para enviar.
- Separacion comercial: los **268 contactos historicos** tienen un template de reactivacion en **Zoho Campaigns**, importacion confirmada, envio masivo NO autorizado; se esperara a 1-2 operaciones reales exitosas y aprobacion del titular. NO usar ZeptoMail transaccional ni cron de backfill para esa campana. El dispatch transaccional cancela `reactivation_match`.
- Notificaciones: matches NUEVOS -> digest por destinatario una vez por dia, cron `0 17 * * *` (14:00 Argentina); no avisos individuales por match. Eventos POST MATCH -> Email+Push inmediatos a cada participante pertinente; correo no depende del permiso Push. Los correos operacionales se encolan con event key unica y se intentan despachar con `after()` en `lib/notifications/verlo-email-outbox.ts`; cron `0 20 * * *` (17:00 Argentina) recupera correos pendientes. La cron NO debe reemplazar el despacho inmediato.
- Los 799 matches existentes corresponden al piloto (0 posteriores al corte de `2026-10-09T13:45:00Z` en lectura del 30/11); no re-notificar historicos ni interpretar fallos antiguos como fallos del relanzamiento.

## Push y auditabilidad
- Usuario habilito Push en Android y confirmo recepcion real de bienvenida en produccion. NO significa que todas las plantillas ni circuitos esten certificados.
- Supabase produccion: 17 suscripciones de Tradicionales no revocadas, 90 `push_delivery_receipts` con acuse `delivered_at` y `displayed_at`; Temporarios y Garantes 0 suscripciones al 30/11; colas especificas de caucion y Temporarios sin entregas. El historico `lead_notification_events` (514 marcados failed) incluye etapas anteriores y no debe reintentarse masivamente.
- En `vercel.json`: cron match digest 17:00 UTC; temporarios 18:00 UTC (15:00 ART); recuperacion email 20:00 UTC (17:00 ART); caucion Push 23:00 UTC (20:00 ART), backfill historico 16:00 UTC (13:00 ART) condicionado. IMPORTANTE: Push diferidas de Temporarios/PowerMarket NO satisfacen por si solas la inmediatez operativa acordada; revisar antes de marcar verde.
- `TEMPORARY_NOTIFICATION_DELIVERY_ENABLED` sigue en false en produccion; NO activado con el corte de Email. Caución requiere `POWERMARKET_PUSH_ENABLED` y `POWERMARKET_PUSH_LIVE_ENABLED` efectivos; su valor no fue verificado por este registro.
- CTA Push redisenado en rama aislada `fix/verlobrand-push-cta-20261130`, PR #42, preview READY; no merge a main. Compartir identidad visual de VerloBrand y revisar en movil/desktop.

## Evidencia automatizada / limites
- GitHub Actions #46538508860 PASS: test Playwright de chequeos locales sobre prioridad Email, gates, deduplicacion, templates y crons, PR draft #43 rama `qa/notifications-launch-gate-20261130`. Es validacion de logica, NO prueba de entregas reales ni E2E integral.
- Nunca ejecutar indiscriminadamente `tests/e2e-real.spec.ts` contra `verlo.lat`: contiene POST que crean leads y pueden disparar Push reales. Primero pruebas aisladas/mocks, despues pocos casos controlados.
- Seguimiento inmediato: (1) deployment productivo READY con flags Email true; (2) comprobar runtime y cola sin enviar a historicos; (3) validar un evento comercial real de Email+Push en ambos roles; (4) verificar reglas de Temporarios/PowerMarket, Signatura, pagos y cierre MVP; (5) solo despues autorizar reactivacion Campaigns y ads.
- Politica de cambios: antes de modificar GitHub/Vercel/Supabase, declarar acciones y efecto en produccion. No modificar datos productivos ni disparar comunicacion masiva de forma implicita.

## Cierre de presentación contractual Signatura — 30/11/2026 (rama aislada, NO producción)

**Alcance exacto:** corrección de presentación y explicación de consentimiento de firma electrónica, SIN cambiar documentos ya firmados, cláusulas comerciales, lógica de cobro, proveedor, webhooks ni habilitaciones productivas.

- En `lib/powermarket/contract-pdf.ts` se eliminó la página adicional de líneas para firma manuscrita y aclaración y se cambió «Copia previa a la firma» por «Documento contractual». Se conserva el SHA256 como verificación interna y el contenido legal íntegro. La misma generación de PDF la usa Signatura contractual y el PDF de temporarios mediante el adaptador compartido.
- En `app/contracts/[id]/page.tsx` y `app/temporarios/contrato/ContractScreen.tsx` se ocultó el SHA técnico; continúa almacenado en base para controles internos. En la página de contrato tradicional se corrigió «firmado digitalmente» a «firmado electrónicamente» para no atribuir categoría legal específica sin demostrar certificado de certificador licenciado.
- `components/signatura/MySignaturaContractSigning.tsx` incorpora el argumento ofrecido por Signatura: el dibujo de una firma es una imagen reutilizable y no registra presión/trazo; la identificación, consentimiento y evidencia técnica se vinculan al documento exacto. Se describe con precisión «certificado de firma electrónica» y no se atribuye por defecto condición legal de firma digital argentina.
- `app/cierre/[token]/page.tsx` ya no indica imprimir y firmar a mano; remite a Mi VERLO y Signatura. Se conserva funcionalidad de imprimir/guardar copia.
- Pruebas locales `tests/powermarket-pdf.spec.ts` y `tests/signatura-presentation.spec.ts`: orientadas a PDF generado, textos, marcas, no inclusión de hashes ni espacios de firma, guardas existentes. Workflow aislado `VERLO Signatura presentation safe release` sin envíos, claves externas, alta de clientes, llamadas al proveedor ni costos.
- Signatura YA probada anteriormente: identidad inicial de tenant en QA con biometría, declaración, webhooks DS y conciliación de identidad verificada el 25/11. No volver a consumir créditos por esa prueba.
- Signatura contractual EN PRODUCCIÓN todavía no habilitable de manera responsable: Vercel verificado el 30/11 con `SIGNATURA_PRODUCTION_ENABLED=false`, `SIGNATURA_IDENTITY_PRODUCTION_ENABLED=false`, `SIGNATURA_CONTRACT_PRODUCTION_ENABLED=false`, `SIGNATURA_SIGNER_BINDING_CERTIFIED=false`, `SIGNATURA_GUARANTOR_CLAUSE_APPROVED=false`; `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED` no configurada. Los controles de backend requieren pruebas de asignación firma-persona y biometría por cada participante. No alterar esas variables sin evidencia, ni crear documentos facturables para fingir E2E.
- Supabase PRODUCCIÓN (solo lectura 30/11): `signatura_contract_signings=0`, `signatura_tenant_identity_bindings=0`, `signatura_webhook_events=0`, `contract_guarantors=0`. Las tablas están presentes, pero no hay un contrato/identidad real para certificar una firma de punta a punta. Acceso MCP a Supabase QA devolvió error de permisos; no suplantar esta evidencia.
- Código de conciliación archiva PDF firmado con URL privada renovable; el ZIP y certificado adicional del proveedor se descargan por API en el adaptador pero no están archivados como objetos independientes en `contract-reconcile`. No afirmar «certificado archivado» sin verificación real.
- **No está concluido el E2E contractual real** hasta que haya evidencia real por rol, mapeo Signatura validado, cobro VERLO aprobado y, cuando corresponda, confirmación de caución. Los problemas de branding y copy NO exigen repetir la primera biometría que ya aprobó el usuario.


---

# ACTUALIZACION MAESTRA — 25/11/2026 | Cierre MVP VERLO, hilo 4

## DECISIÓN DE CIERRE — 27/11/2026 | SIETE HITOS HASTA META ADS, SIN NUEVO DESARROLLO

El titular ordenó priorizar el paso de QA a producción y el encendido de campañas Meta Ads cuanto antes. El checklist operativo **reemplaza** las 34 verificaciones detalladas por **siete hitos bloqueantes y acotados**, sin agregar funciones: `docs/qa/preproduction-pending-checklist-2026-11-27.md` (commit `04341ed`).

1. Integrar rama funcional Signatura + garante a QA principal de manera selectiva.
2. Certificar Signatura contractual con única prueba paga controlada (preflight gratuito antes, no repetir biometría probada).
3. Certificar correo VERLO (ZeptoMail y Auth) y Push esencial.
4. Confirmar E2E operativo con PowerMarket y bloqueo de firma cuando falta pago/aprobación.
5. Ejecutar UNA regresión comercial final de Tradicionales/Mi VERLO/MP y Temporarios/MP, sin rehacer pruebas ya aprobadas.
6. Preparar y ejecutar, **solo tras revisión y autorización**, migración selectiva a `main` y producción, con backup, migraciones compatibles con pagos existentes de ARS 29.900 y rollback.
7. Smoke `verlo.lat`, medir captación/conversión con PostHog y Meta Lead/Purchase, prender Meta Ads y monitorear operaciones.

**No equivale a decir 7/44 pendientes:** el registro histórico reconoce 44 tareas congeladas pero no aporta inventario individual fiable. Esta es una lista ejecutiva de siete entregables de salida. No se vuelve a convertir cada prueba en un proyecto o tarea nueva. Mejoras cosméticas, SEO avanzado, tableros adicionales y refactorizaciones preventivas quedan fuera. Únicamente arreglar defectos comprobados que impidan operar con seguridad, cobro y firma.

**Evidencia al fijar alcance:** `feature/signatura-qa-integration` `f6f9dc0` READY y Actions offline SUCCESS, sin firma contractual E2E; `qa/verlo-e2e` HEAD `107341e` antes de documento, `main` `4451d71` sin migrar. No se hizo merge a `main`, no se tocaron datos de producción ni se consumieron créditos Signatura en esta tarea.

---

## Checklist de verificaciones QA pendientes antes de producción — 27/11/2026

- Checklist operativo congelado guardado en [`docs/qa/preproduction-pending-checklist-2026-11-27.md`](preproduction-pending-checklist-2026-11-27.md), commit `85c3b87`: **34 verificaciones pendientes en siete frentes**, basadas en el alcance MVP existente. **No confundir 34 verificaciones agrupadas con 34 tareas restantes del listado original de 44**, que no está desglosado de forma íntegra y auditable en los documentos maestros revisados.
- Orden prioritario: seguridad y compatibilidad, flujo real Tradicionales/Mi VERLO, ZeptoMail + Auth SMTP + Push, expediente de garante + Signatura con una sola operación paga condicionada a preflight gratuito, Temporarios + MP, PowerMarket y métricas/empaquetado para main.
- Signatura: el titular confirma créditos acreditados; esto no sustituye la prueba del proveedor. QA `f6f9dc0` READY/Actions SUCCESS pero E2E contractual de 3 partes pendiente. No crear nuevos documentos Signatura ni habilitar variables pagas hasta completar preflight, y no tocar `main` o Supabase producción.

---

## CERTIFICACION SHA EXACTO SIGNATURA — 27/11/2026 | READY / SIN GASTO

- **Verificado ahora:** rama `feature/signatura-qa-integration`, HEAD `f6f9dc0018e6bb30b7744bd977fdd118c7a80769`. **Vercel Preview READY para el mismo SHA exacto**; workflow GitHub Actions `VERLO Signatura guarantor offline QA` **SUCCESS** para el mismo SHA. Quedan superados los gates de despliegue y pruebas offline focalizadas, **no** el E2E con Signatura.
- **Supabase QA solo lectura:** 0 filas en `signatura_contract_signings`, 0 en `contract_guarantors`, 134 contratos en estado `agreed`. No se creo documento de firma contractual, garante ficticio, autenticacion ficticia ni evento de cobro en esta verificacion. Ningun credito consumido por el flujo.
- **Proximo gate antes de la UNICA prueba paga autorizada:** completar un expediente QA genuino con propietario/inquilino/garante de prueba autorizados; autenticar cuentas propias, asociar documento/garantia, informes y aprobacion, verificar datos del contrato + pago, demostrar el mapeo de cada participante a su URL Signatura sin crear documentos extra. Aun no hay expediente de garante que cumpla esos requisitos. No usar arbitrariamente un contrato `agreed` historico ni marcarlo como firmado. Sin mails externos configurados, la activacion del garante sigue pendiente.
- Los flags `SIGNATURA_CONTRACT_QA_ENABLED`, `SIGNATURA_SIGNER_BINDING_CERTIFIED`, `SIGNATURA_GUARANTOR_CLAUSE_APPROVED` y `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED` siguen como gates a certificar antes de consumo; no activarlos basados solamente en build verde. Sin cambios a main, Supabase produccion ni Vercel Production.

---

## Autorización de prueba paga Signatura — 27/11/2026 | PREFLIGHT GRATUITO, SIN CRÉDITOS CONSUMIDOS

El titular autorizó **una única prueba real de un documento Signatura con hasta tres firmantes**, **solo** tras pasar verificaciones gratuitas, sin reintentos automáticos, y sin consumir créditos por fallas previsibles. **El documento NO se creó** en esta intervención: no se realizó llamada `POST /documents/create` ni se modificaron datos de producción.

Evidencia de preflight:
- Supabase QA `anptswspguyotnasoacq`, consulta solo lectura: `signatura_contract_signings=0`, `contract_guarantors=0`, `lead_contracts.status='agreed'=134`. Por tanto **NO existe actualmente un expediente de garante de prueba** preparado con consentimiento, documentación aprobada, pago habilitado y los tres actores para probar el camino completo. No crear al azar documentos facturables sobre los 134 contratos anteriores.
- Se detectó URL `complete_url` de retorno Signatura contractual **hardcodeada a Preview antiguo**; corregida en `feature/signatura-qa-integration` commit `dece752`: retorno por `VERCEL_BRANCH_URL`/ `VERCEL_URL`, únicamente dominio .vercel.app validado, rama QA y proyecto Supabase QA exactos; si falla la URL, se corta ANTES de reservar/documento pago. El `POST` de firma contractual se restringe a QA explícita, fuera de producción. Añadida prueba anti-regresión en commit `f6f9dc0` sin invocación externa.
- Seguridad de gasto: `SIGNATURA_CONTRACT_QA_ENABLED` y `SIGNATURA_SIGNER_BINDING_CERTIFIED` deben ser true para crear documentos; la firma del garante requiere además `SIGNATURA_GUARANTOR_CLAUSE_APPROVED`; la conciliación final requiere `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED`. **NO activar flags sin demostrar mapeo inequívoco de firmantes y validez de cláusula**. La llamada real debería hacer una sola reserva única por contrato y nunca reintentar automáticamente un resultado incierto.
- Estado del último HEAD al redactar: workflow `f6f9dc0` QUEUED, Vercel Preview `f6f9dc0` QUEUED; el previo `dece752` BUILDING / Action IN_PROGRESS. **No decir READY ni test aprobado antes de observar resultado exacto**.
- Próximo gate: disponer de **un contrato de prueba completo** desde formulario, tenant y owner QA autenticados, garante independiente autenticado con documentación aprobada, pago QA confirmado/autorizado; certificar el contrato PDF y mapeo de IDs de Signatura contra documentación del proveedor sin generar otro documento. Verificar saldo y costo aplicable por operación. **Solo entonces** ejecutar una vez el documento de tres firmantes autorizado, monitorear los tres enlaces, webhook y PDF final.
- No fusionar a main/prod, no habilitar correo externo/Push ni realizar gasto sin la previa preparación de usuario y controles. Se mantienen 44 tareas congeladas, sin añadir ítems.

---

## Auditoria de enlace de invitacion de garante — 26/11/2026 (QA, cierre)

- Se hallo un **error real de cruce de ambientes**: `/api/closing-guarantor-invite` almacenaba enlace `https://verlo.lat/garante/activar?invite=...` en QA y la plantilla nativa `safeVerloEmailUrl` solo aceptaba el dominio produccion, por lo que enlaces QA no se conservarian. Corregido en rama `feature/signatura-qa-integration` con `a5c197c` y commits anteriores relacionados: URL de invitacion usa exclusivamente el dominio de rama Preview confiable (`VERCEL_BRANCH_URL`, fallback `VERCEL_URL`); la plantilla admite ese host solo para `/garante/activar`, si rama y Supabase QA coinciden, sin aceptar dominios arbitrarios. En produccion sigue `verlo.lat`. Validacion del host ocurre **antes** de insertar invitacion para no dejar registros incompletos por host invalido.
- Se incluyo prueba de regresion `tests/qa/guarantor-onboarding.spec.ts`: impide cruce de ambientes, enlace generico `/mi-verlo` como sustituto y reserva anterior a verificaciones. **No afirma E2E de correo**: QA permanece en `@example.com`, no envio real de invitaciones ni SMTP Auth configurado; `VERLO_GUARANTOR_AUTH_MAIL_READY` sigue protegiendo cualquier activacion autentica.
- En lectura de Vercel, nuevos Preview de Signatura estaban `QUEUED` y no se obtuvo `READY` para HEAD exacto. Algunos workflows anteriores de pruebas offline (hasta `745d64b`) SUCCESS; al incorporar el ultimo test `a5c197c` habia nuevas ejecuciones pendientes. Confirmar workflow + deployment exactos, y despues E2E real de correo/cuenta/garante/contrato. El codigo no se fusiono a QA principal ni a `main`, sin cambios en Supabase produccion. Sigue alcance congelado 44 tareas.

---

## Cierre de seguridad del correo de garante — 26/11/2026 (tanda posterior)

- **Rama funcional:** `feature/signatura-qa-integration`. Cambios: `6d03194` habilita lectura de cuenta garante también para producción solo si `VERLO_GUARANTOR_ACCOUNTS_LIVE`, `VERLO_GUARANTOR_INVITES_LIVE` y `VERLO_EMAIL_CUTOVER_APPROVED` están explícitamente en true; acceso QA mantiene aislamiento y email Auth verificado. **Esto no habilita producción** ni configura los flags.
- **Invitación honesta:** `995be53` modifica `/api/closing-guarantor-invite` para consultar el resultado real de la cola (`queued`/`duplicate` vs `pending_configuration`) y retornar siempre `emailDeliveryConfirmed:false`; la inserción de participante no equivale a email enviado. `cdb6e44` presenta al inquilino ese estado sin mentir sobre entrega. La cola QA solo admite emails sintéticos `@example.com`, dispatcher requiere producción/cutover y continúa sin agenda automática: NO hay correos reales enviados ni certificado de inbox.
- **Activación separada:** `dc7205d` bloquea la solicitud de `supabase.auth.signInWithOtp` desde `/garante/activar` mientras `VERLO_GUARANTOR_AUTH_MAIL_READY` no esté en true. El propósito es impedir que el garante reciba correos por el remitente predeterminado de Supabase. **Antes de activar flag:** configurar/verificar Auth SMTP con remitente VERLO y validar una recepción real, sin cambiar ni afectar Zoho Mail; no asumir que ZeptoMail API habilita automáticamente el SMTP de Supabase Auth. Mantener GHL/WhatsApp fuera.
- **Tests:** `86ea9f1` tuvo workflow offline de garante SUCCESS tras adaptar el test de gates productivos. `97acd28` y otras ejecuciones intermedias fallaron por la aserción anterior que exigía el viejo código de QA; corregida en `86ea9f1`. Nuevos tests para estado de cola/gate SMTP en `97acd28`, `f21413e`, y controles de aislamiento. **La ejecución del HEAD final y su Vercel READY requieren confirmación**, no deducir del estado de otro SHA.
- **Sigue pendiente:** configuración real del servicio ZeptoMail/SMTP del proyecto QA, enlace recibido y creación de cuenta con email VERLO, E2E expediente privado+revisión y firma Signatura de 2/3 participantes con contrato final. No modificar `main`, Supabase producción ni activar servicios pagos antes de esa certificación. Se mantiene alcance 44 tareas.

---

## Continuación cierre QA: bloqueo de acuerdo contractual por garante — 26/11/2026

- **Rama Signatura** `feature/signatura-qa-integration`: se corrigió `app/api/closing-agree/route.ts` (commit `d413065`) para rechazar la aceptación del contrato de inquilino/propietario cuando exista garante no aceptado, documentación sin aprobación propietaria vigente o revisión de documentos cambiada (`approved_revision !== document_revision`). Valida además que nombre/DNI y matrícula/domicilio del inmueble de garantía estén en el texto acordado. Es un **bloqueo en la aceptación**, complementario al preflight de firma y al bloqueo del generador. **Limitado explícitamente a Preview QA Signatura**; `main` y producción intactos.
- Prueba estática de regresión `tests/qa/guarantor-onboarding.spec.ts` añadida en `84acbd8`. Trigger de workflow incluye ahora `app/api/closing-agree/route.ts` en `83490da`. Al asentar este registro, la última ejecución de test observada era `84acbd8` **in_progress** y los Preview más recientes estaban en `QUEUED/BUILDING`; **no afirmar SUCCESS ni READY de esos commits sin nueva verificación**.
- **Hallazgo de activación y envío**: el botón de invitación desde `/cierre/[token]` reserva registro y encola `guarantor_invited`, pero QA exige `@example.com` y el despachador de ZeptoMail exige producción y flags de corte. La activación en `/garante/activar` solicita `supabase.auth.signInWithOtp`; **su correo no está integrado aún con ZeptoMail ni certificado con remitente VERLO**. El envío real de invitación, registro de cuenta y correo de firma E2E siguen PENDIENTES. No confundir `enqueueVerloEmailSafely` con entrega ni `READY` de build con QA E2E.
- **Gate de versión**: a la revisión en vivo, HEAD previo era `c578852` con Actions offline SUCCESS pero sin deployment exacto encontrado; después de los nuevos commits corresponde certificar el HEAD y su Preview exactos antes de fusionar. No promover a `main` por el solo estado histórico de otros builds.
- Alcance congelado: las validaciones son parte de la tarea de garante/contratos de los **44 ítems**, no nueva funcionalidad. No hubo datos reales cargados, emails enviados ni firmas facturables en este paso.

---

## Garantía propietaria: expediente privado, invitación desde formulario y revisión del propietario — 26/11/2026 (implementación QA, NO E2E)

**DECISIÓN APROBADA POR EL USUARIO. Se mantiene dentro de contratos/firmas/comunicaciones del alcance congelado de 44 tareas, sin agregar ítem 45.** Rama de implementación: `feature/signatura-qa-integration`, último commit observado `c578852` (no integrado todavía en `qa/verlo-e2e` ni en `main`).

- **Alta sin segundo paso en Mi VERLO**: en `app/cierre/[token]/page.tsx` para inquilino se monta `TenantGuarantorInviteForm` durante cierre aún no aceptado. Al confirmar DNI/nombre/email/celular/domicilio/tipo, `POST /api/closing-guarantor-invite` verifica el token privado como `tenant` y su contrato exacto, registra una sola invitación y captura evento `guarantor_invited` en outbox ZeptoMail. Código de invitación aleatorio con hash SHA-256 y vencimiento 7 días; URL de activación `/garante/activar`. No exige Auth previo al tenant de cierre: guarda `invited_by_lead_id`. Si hay caución sin garante particular no se agrega firmante obligatorio.
- **Cuenta individual**: `/garante/activar` valida invitación vigente + email correcto antes de solicitar acceso por `supabase.auth.signInWithOtp(shouldCreateUser:true)`; al autenticarse verá su invitación en Mi VERLO y decidirá si acepta. **ADVERTENCIA**: todavía falta certificar que el correo de activación Auth salga con remitente VERLO y que se reciba un correo real. QA restringe invitaciones a `@example.com`, no envía emails externos. La captura en la outbox NO es confirmación de entrega. No repetir como «cuenta activada» hasta E2E real.
- **Documentos del garante**: `app/api/guarantors/dossier`, `GuarantorDossier` y `MyGuarantorPortal` permiten datos de propiedad (dirección, jurisdicción, matrícula, titular) y archivos de escritura/título, DNI o ingresos. Upload con enlace firmado a bucket `private-documents`, máximo 10 MB, solo PDF/JPG/PNG y verificación de firma del archivo al confirmar; lectura via enlace temporal autenticado. No escribir documentos en el texto/PDF del contrato ni adjuntarlos automáticamente.
- **Propietario**: `OwnerGuarantorReview` y `/api/guarantors/owner` listan únicamente expedientes de contratos propios desde Mi VERLO. Recibe evento email `guarantor_documents_submitted` y Push para dispositivos previamente suscritos (en QA, proveedor no envía). Descarga documentación desde su sesión, solicita certificados registrales FUERA de VERLO, sube informe de dominio e inhibiciones al mismo expediente y registra `under_review`, `changes_requested`, `rejected` o `approved`, con motivo y actor. Garante y, ante decisión relevante, inquilino reciben intents de aviso. No divulgar escritura/DNI como adjuntos al correo.
- **Aprobación obligatoria y versionada**: QA Supabase tiene `contract_guarantors.review_status`, `document_revision`, `approved_revision`, datos de inmueble y revisión; nuevas tablas `guarantor_documents`, `guarantor_review_events` con RLS y acceso service-role desde endpoints verificados. Garantía propietaria exige escritura + informe dominio + informe inhibiciones y datos registrales. El generador `closing-generate` y el preflight de firma revisan `approved_revision === document_revision` y aprobación del propietario; cambios documentales revocan la aprobación. Una garantía rechazada/no revisada NO permite generar ni firmar ese contrato. La decisión del propietario NO implica que VERLO haya certificado la titularidad o constituido hipoteca.
- **Contrato**: la cláusula de garantía identifica garante e inmueble, pero documentos y certificados permanecen en expediente privado salvo anexo expreso y jurídicamente justificado. **La redacción definitiva de obligaciones de fianza aún requiere revisión jurídica** antes de habilitar la firma contractual Signatura.
- **QA aplicado**: migraciones `guarantor_private_dossier_review_qa` y `guarantor_tenant_closing_invite_qa` aplicadas al proyecto QA aislado `anptswspguyotnasoacq`; columnas y tablas verificadas. Nunca se aplicaron a Supabase producción. Hubo un ERROR de compilación anterior por nombre `OWNER_KIN`, corregido en commit `e32c98f` y se observó Preview READY de ese SHA. Pruebas offline de flujo previa `0139cc18`, `fef6e9b0` SUCCESS; **no se certificó aún build READY de todo el HEAD `c578852`, ni E2E documental / correo / OTP / Signatura**. Revisar despliegue exacto y test en próximo cierre.
- **Pendientes para liberar**: recepción real ZeptoMail + Auth sin Supabase-branded email, activación real nuevo garante, subida privada y permisos del propietario, certificados, prueba de aceptación y rechazo, versionado, contrato con cláusula legal revisada, Signatura 3 identidades/firmas correctas y archivo PDF, regression completa y merge QA -> main. GHL prohibido; WhatsApp desactivado. Ningún envío real, firma facturable ni prueba con personas reales desde este desarrollo.

---

## DECISION APROBADA — Expediente de garante y garantia propietaria (26/11/2026)

**Decisión aprobada por titular de VERLO. EN ALCANCE CONTRACTUAL CONGELADO, NO es nueva feature opcional. Implementacion E2E AUN PENDIENTE.**

1. **Alta:** inquilino ingresa nombre/apellido, DNI, email, telefono y tipo de garantia directamente en el formulario de cierre. Guardado confirmado -> evento de invitacion en outbox ZeptoMail -> envio real desde VERLO (con deduplicacion, estado de entrega y reintento). No hacer que inquilino visite separadamente Mi VERLO para invitar. El remitente, dominio, credenciales/creditos del proveedor y cuenta Auth deben estar certificados. Despues de recibir invitacion, el garante se activa con su propio email sin registrarse como lead. En QA actual solo se capturan `@example.com`, correo real NO disponible.
2. **Expediente:** garante autentica, acepta voluntariamente participar, informa domicilio, jurisdiccion, datos de matricula y titularidad del inmueble de garantia y sube escritura/titulo y documentos exigidos. Carga en bucket privado con controles de tamano/formato, sin URLs publicas. No presumir autenticidad por subir foto o PDF. El inquilino ve estado (sin documentos sensibles innecesarios).
3. **Propietario:** en **Mi VERLO > Revisar garantia** ve datos y documentos del expediente mediante URL temporal autenticada; VERLO le envia Email + Push opt-in por `guarantor_documents_submitted`, sin adjuntar escrituras ni datos sensibles al correo. Descarga/revisa, pide informe de dominio/gravamenes e inhibiciones por su cuenta ante Registro jurisdiccional, y adjunta esos informes a expediente. No convertir VERLO en gestor/certificador.
4. **Decision:** propietario marca `documents_requested`, `under_review`, `changes_requested`, `rejected` o `approved` con motivo, fecha, actor e identificacion de version de documentos. Si falla informe: rechaza o solicita correccion, se notifica a inquilino y garante y se bloquea firma hasta nueva garantia aceptada. Si cambia la persona, titularidad, inmueble o documento esencial, invalida aprobacion y exige nueva revision. El aprobado es una DECISION DEL PROPIETARIO, no un certificado oficial emitido por VERLO.
5. **Contrato final:** cláusula DÉCIMA CUARTA debe consignar garante (nombre, identificacion y domicilio), inmueble ofrecido (domicilio, matricula, jurisdiccion, titular), modalidad/alcance de la fianza y la declaracion expresa del garante. Revisar legalmente obligaciones y art. 1225 CCCN. Documentos subidos y certificados quedan como expediente privado/versionado, **NO se fusionan automaticamente en cada copia del contrato**, salvo anexo expresamente pactado, necesario y aceptado por los firmantes. No afirmar que ofrecer escritura constituye hipoteca ni que la garantia fue certificada por VERLO. Solo se habilita firma Signatura para 3 personas tras aceptacion del garante, decision `approved` del propietario, acuerdo de texto y gates de pago/caucion correspondientes; PDF firmado persiste y es descargable desde Mi VERLO.
6. **Acreditacion de release:** formulario tenant -> email realmente recibido -> Auth del garante nuevo -> subida privada real -> aviso email/push owner -> descarga autorizada -> informe externo incorporado -> aprobacion/rechazo y bloqueo -> clausula contractual correcta -> tres biometrías y firmas correctas -> webhooks validos -> PDF final descargable para las 3 partes. QA no es produccion y deploy READY / tests de mock no aprueban esta lista. No hacer merge a main ni generar documentos de pago sin certificacion y controles.

**Fuentes legales de referencia, no sustituyen dictamen del abogado:** Codigo Civil y Comercial de la Nacion art. 1225 (fianza locativa) y arts. 1574 ss. (fianza), Registro de la Propiedad Inmueble CABA informes 1 y 2; validar segun jurisdiccion.

---

## Estado de Vercel / GitHub Actions al cierre de la tanda de garante — 26/11/2026 (verificado)

- **Vercel rama Signatura + garante** `feature/signatura-qa-integration`: HEAD `6d0b505f7cccf01383005cadee1152e9a1a97d60` **READY** en deployment `dpl_J6JrM194ozp2o7BchxBLbQn5vJzV` (`verlopunto0-862adzam7-verlos-projects-b9e9c595.vercel.app`). Incluye codigo del alta/invitacion de garante, acceso independiente de Mi VERLO, opt-in Push, templates/outbox de email, envelope Signatura de 2/3 firmantes protegido por flags, validaciones y PDF privado. **No es produccion ni acredita E2E real con proveedor.**
- **Vercel rama QA principal** `qa/verlo-e2e`: HEAD previo a este asiento `39b71bb182188aaa447c5f9609844a12d1dfc9e1` **READY** (`dpl_AjGXH1rvGWqhMGvruTT3CKyPVcDp`), con evidencia actualizada. La implementacion nueva del garante permanece en la rama de Signatura, **todavia no integrada a qa/verlo-e2e ni main**. Este asiento actualiza solo el registro de QA; se espera despliegue READY de la nueva revision documental.
- **Despliegues intermedios**: muchos `CANCELED` porque los commits consecutivos fueron reemplazados por otros mas recientes; no deben confundirse con el ultimo HEAD. Dos deployments anteriores `1e35167c` y `8bac18d9` tuvieron estado **ERROR** por el mismo problema de compilacion de TypeScript en `components/signatura/MySignaturaContractSigning.tsx:25` (iterar `Set<string>` sin objetivo ES2015). Arreglado con `Array.from(new Set(...))` desde commit `dd72027f`; **HEAD actual READY**.
- **GitHub Actions**: workflow `VERLO Signatura guarantor offline QA` **SUCCESS** para `9b20d3e` y varias revisiones previas; un fallo intermedio de test en `ec4373e` fue corregido en `9b20d3e`. Las Actions de tests offline no representan transacciones proveedor, email, Push o firma verdadera. La aprobacion build del HEAD actual se constata por Vercel READY.
- **No se habilito el cobro/firma real**: `SIGNATURA_CONTRACT_QA_ENABLED`, `SIGNATURA_SIGNER_BINDING_CERTIFIED`, `SIGNATURA_GUARANTOR_CLAUSE_APPROVED`, `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED` requieren certificacion y habilitacion controlada. Emision real de invitaciones de correo, Push en dispositivo, vinculacion DNI-enlace de cada firmante, tres firmas, webhook, PDF firmado, y revision juridica son pendientes. No se genero un documento pago en esta tanda.
- **DB**: migraciones solo aplicadas en Supabase QA. **Main y Supabase produccion no modificados.** Alcance congelado 44 tareas, no agregar item 45.

---

## Incorporacion del garante y firma contractual Signatura — 26/11/2026 (desarrollo QA en curso)

- **Separacion funcional correcta:** el garante NO se crea como un `lead_intake` (la base limita esos roles a tenant/owner), sino como participante de un `lead_contracts` con cuenta Auth verificada propia. El inquilino solicita invitacion con nombre, DNI, email, celular y tipo de fianza; el garante ve su invitacion en Mi VERLO, acepta expresamente participar, y luego el contrato identifica sus datos. La aceptacion de invitacion NO sustituye la firma legal.
- **Infraestructura QA aplicada** en proyecto aislado `anptswspguyotnasoacq`: tablas `contract_guarantors`, `signatura_contract_signings`, `guarantor_push_subscriptions`, indice de garante unico por contrato y `verlo_email_outbox.recipient_role` extendido a `guarantor`. Comprobado RLS habilitado sin policies para cliente y acceso a tablas via service_role, mas autorizacion puntual por servidor. Ningun cambio en Supabase produccion.
- **Rama de implementacion** `feature/signatura-qa-integration` (NO main ni QA consolidada): `app/api/guarantors`, `/mine`, `/push`, `MyGuarantorInvite`, `MyGuarantorPortal` y `GuarantorPushSubscribe` para invitacion segura, acceso a Mi VERLO y Push voluntario ligado a auth.users.id, sin lead falso. Las invitaciones en QA solo admiten emails sinteticos `@example.com`; sin correos externos reales.
- **Documentos:** `closing-generate` genera el dato de garante solo si este acepto; `checkTraditionalSigningReadiness` impide que el flujo Identik tradicional emita una firma bilateral omitiendo garante. Firma contractual de dos o tres participantes se traslada en la rama Signatura a `/api/signatura/contract-signing`, `contract-reconcile` y `contract-signed`; enlaces por cuenta y papel contractual, reserva unica antes de crear documento facturable, comprobacion de pago VERLO y caucion, HMAC webhook previo, estado proveedor `CO` y validacion biometrica de todos, PDF privado con URL temporal renovable. No confiar en orden implicito de links: exige mapeo firmante-enlace certificado.
- **Flags de NO activacion** hasta certificacion: `SIGNATURA_CONTRACT_QA_ENABLED`, `SIGNATURA_SIGNER_BINDING_CERTIFIED`, `SIGNATURA_GUARANTOR_CLAUSE_APPROVED` (para fianza personal), `SIGNATURA_CONTRACT_IDENTITY_BINDING_CERTIFIED`, `VERLO_GUARANTOR_PUSH_LIVE`, ademas de los flags ZeptoMail ya previstos. No afirmar que una firma real de tres personas fue hecha. Ningun documento pagado creado ni Push/email externo real emitido en esta tanda.
- **Pruebas:** workflow `VERLO Signatura guarantor offline QA` creado en feature branch, ejecuciones recientes con SUCCESS (`31f7195`, `5372f81`, `9b20d3e`) para seguridad/estructura sin servicios externos. Un fallo intermedio `ec4373e` fue por casing de asercion y corregido en `9b20d3e`. Vercel feature SHA `5372f81` READY; SHAs posteriores estaban en cola de build, **NO certificados por declarar READY el anterior**.
- **Bloqueos pendientes dentro de alcance contractual existente:** E2E de alta/invitacion/OTP real con correo remitente VERLO, mapeo Signatura de cada firma y DNI/biometria al participante correcto, tres firmas con webhook real y PDF descargable, revision juridica de redaccion de fianza, confirmacion del estado del proveedor y creditos ZeptoMail, push voluntario en dispositivo real, y luego fusion ordenada a QA principal y produccion con migraciones. No agregar trabajo 45. No tocar main/prod sin certificacion.

---

## Hallazgo bloqueante de firma contractual — 26/11/2026 (auditoria de codigo, NO E2E)

- **Integracion Signatura para declaracion de identidad:** en `feature/signatura-qa-integration`, `/api/signatura/my-signing-url` consulta unicamente el binding de `signatura_tenant_identity_bindings` para el documento de declaracion inicial del tenant. No constituye implementacion de firma contractual bilateral.
- **Firma de contratos sigue en Identik:** `app/mi-verlo/page.tsx` de la rama Signatura importa y renderiza `MyIdentikSigning`; ese componente llama `/api/identik/my-signing` y `/api/identik/my-signed`, muestra enlace al dominio Identik y descarga del PDF de Identik. El `POST /api/identik/my-signing` sigue llamando `makeIdentikElectronicClient`. Signatura no sustituyo aun la firma de contratos tenant+owner. **BLOQUEANTE para go-live con proveedor Signatura como unico proveedor de validacion y firma**.
- **Controles vigentes NO perder:** `checkTraditionalSigningReadiness` valida contrato acordado por ambos, match/visita, pago aprobado VERLO vinculado al alquiler y `checkPowerMarketSigningApproval` cuando hay caucion; el endpoint Identik lo invoca antes de crear documento y antes de exponer URL en GET. Cualquier sustitucion por Signatura debe preservar controles servidor, autenticacion por ambas partes, idempotencia, webhooks, PDF final persistente y acceso en Mi VERLO.
- La ruta Identik todavia contiene una notificacion `signature_ready` por `sendEmailToLeadOnce` (Zoho SMTP), distinta de la cola ZeptoMail nativa. Revisar cutover como parte del frente Email + Push, sin enviar correos reales en QA.
- **Clasificacion:** identidad Signatura QA previamente aprobada por caso; contrato Signatura bilateral **PENDIENTE / NO CERTIFICADO**. No confundir las dos firmas, no repetir biometria inicial ya pagada. Auditoria read-only, sin tocar prod/DB/main. Alcance congelado 44 tareas.

---

## Certificacion adicional de correo y diagnostico Actions — 26/11/2026

- QA `1076c4c`: nuevo set de casos negativos ZeptoMail (HTTP 200 sin aceptacion EM_104, 429, incertidumbre de red y dispatcher manual protegido) ejecutado con mocks. GitHub Actions **VERLO email migration safe QA: SUCCESS** y Vercel Preview del SHA exacto **READY**. No acredita entrega real de correos.
- Runs antiguos de aislamiento/matching `45824474488` y `45824467377`: los jobs fallaron en **preflight de coincidencia de SHA desplegado** ("Exact QA commit never reached Vercel"), ANTES de correr E2E; Vercel registra esos deployments antiguos como CANCELED. **No equivale a fallo funcional del matching ni certificacion E2E**. No debilitar el control de SHA.
- Falla historica Email `45824350393`: 54/55 pruebas aprobadas; unica asercion antigua exigia `enqueueVerloEmailSafely` donde Temporarios usa `enqueueVerloEmail`. Test fue ajustado despues; `53e795d` y `1076c4c` tienen workflow de email SUCCESS.
- `vercel.json`: cron para matching, temporarios, backfill historico y PowerMarket Push; **no** cron para el dispatcher ZeptoMail. Correo en vivo, creditos, remitente y recepcion real siguen PENDIENTES. Solo codigo/tests QA; main y prod intactos. Alcance 44 tareas.

---

## Seguimiento ZeptoMail sin plan pago confirmado — 26/11/2026 (pendiente diferido)

- El titular informa que **no tiene contratado ningun plan pago de Zoho/ZeptoMail**. No se comprobaron saldo, creditos gratuitos, cuotas efectivas, agente de envio ni habilitacion comercial: **NO asumir envio disponible** ni afirmar que esta bloqueado sin comprobar panel.
- **Pendiente para revisar despues, dentro de Email + Push existente (no sumar tarea a las 44):** comprobar plan/creditos actuales y limites reales de ZeptoMail, estado Verified del dominio/remitente, despacho/recepcion real con un destinatario autorizado, outbox, reintentos/idempotencia, cron de dispatch y banderas del cutover en produccion. Determinar si hace falta recargar creditos antes de habilitar envios reales.
- Decisiones vigentes: **GHL retirado** y WhatsApp deshabilitado; comunicacion transaccional por ZeptoMail + Push. No activar envios de produccion ni afectar Zoho Mail antes de la certificacion. **Diferir revision comercial, no omitir gate operativo de correo para lanzamiento.**
- Verificacion de registro: la cabecera reciente documenta el retiro de GHL y las pruebas pendientes; apartados historicos inferiores conservan estados ya superados y deben leerse como historial, no como fotografia vigente. Ultimo HEAD QA observado antes de esta anotacion: `ad14b6b`.

---

## Retiro definitivo de transporte GHL, correo nativo VERLO — 26/11/2026

- **Decisión de producto:** GHL no se usa más para envío de correos ni WhatsApp. VERLO usará ZeptoMail (outbox nativa) y Push. No enviar desde QA ni habilitar envío ZeptoMail en producción hasta certificar remitente, recepción y cutover.
- Vercel **previo a esta tanda**: QA `9fbeae7` READY; Signatura `ab61948` READY. Los commits de retiro que siguen están en construcción/cola y NO se declaran certificados por el mero commit.
- Tradicionales: `lib/lead-notifications.ts` elimina llamada `sendGhlEmail`, utiliza `enqueueVerloEmail` y borra helpers y datos de tags/tokens/resumen hechos solo para el proveedor anterior. Commits QA `a23f018`, Signatura `c7dda43`.
- Temporarios: `app/api/temporarios/notifications/dispatch/route.ts` elimina webhook `services.leadconnectorhq.com` y encola a `verlo_email_outbox` con mismo event_key, validación de relación del destinatario y copy de fechas/acciones. Commits QA `7610bb6`, Signatura `87b6dc9`. Encolar != email entregado.
- Se anulan rutas de red en `lib/notifications/email.ts` y `lib/notifications/whatsapp.ts`: funciones legadas retornan skipped GHL_RETIRED / WHATSAPP_DISABLED, sin petición externa. Los tests de `tests/e2e-real.spec.ts` y `tests/email-migration.spec.ts` verifican retiro y cortes. Commits QA `6637d7b`, Signatura `ac91537`.
- Digest reciente: `app/api/cron/match-digest/route.ts` deja de consultar `ghl_digest_daily_reservations` y `reserve_ghl_digest_slot`. Mantiene lote acotado por ejecución (50) y unicidad de event_key, elimina límite GHL de 50 por día. Commits QA `10f8cb8`, Signatura `f9ecf87`. Tests QA `53e795d`, Signatura `ea4ea7b`.
- **No se considera completado el go-live de correo:** confirmar estado de dominio en ZeptoMail, entrega real, banderas de captura/dispatch, periodicidad de dispatcher y no duplicados. El backfill histórico separado conserva nombres de tablas GHL pero no es una salida a GoHighLevel; su ejecución requiere habilitación especial independiente, NO se inició.
- No se tocaron producción ni Supabase, no se enviaron correos reales y no se ejecutó backfill.

---


## Baja definitiva de GHL en QA — 26/11/2026

- **Decisión explícita:** VERLO no utilizará GoHighLevel ni WhatsApp. Canales previstos: ZeptoMail por cola nativa y Web Push. No habilitar servicios externos hasta certificar proveedor, remitente y entrega real.
- Verificación Vercel previa: QA `9fbeae7` READY y Signatura `ab61948` READY. La tanda de baja GHL se está reconstruyendo y NO se declara READY hasta verificar SHA nuevo.
- Tradicionales: `lib/lead-notifications.ts` deja de invocar `sendGhlEmail`, encola en `verlo_email_outbox`; se retiran helpers innecesarios de tags, resumen, tokens y payload GHL. Commit QA `a23f018`, Signatura `c7dda43`. El evento de cola no significa correo entregado.
- Temporarios: `app/api/temporarios/notifications/dispatch/route.ts` deja de llamar a LeadConnector y usa `enqueueVerloEmail` con mismo `event_key` y validación de destinatario. Commit QA `7610bb6`, Signatura `87b6dc9`.
- Se neutralizan todas las llamadas de red desde los módulos obsoletos `lib/notifications/email.ts` y `lib/notifications/whatsapp.ts`: retornan `GHL_RETIRED` / `WHATSAPP_DISABLED` sin llamadas externas; no hace falta borrar referencias históricas de tests o esquema SQL para cortar transporte. Pruebas `tests/email-migration.spec.ts` exigen que estas rutas no hagan `fetch` a GHL. Commits QA `0be064e`, Signatura `9ff733c`.
- **Pendiente para habilitar producción:** verificar ZeptoMail real (dominio/sender, aceptación y recepción), validar outbox y endpoint dispatch, aprobar banderas de cutover y agenda de ejecución. Mientras esas banderas estén apagadas, los nuevos correos no se envían. No se realizaron envíos ni cambios en producción.

---


## Email y Push — revisión de cierre 26/11/2026 (solo código QA)

- Las plantillas de correo VERLO de tradicionales, temporarios y caución se revisaron: el evento `signature_ready` explica validar/firma y regreso a Mi VERLO; `policy_payment_confirmed` usa lenguaje de caución, distingue al inquilino que pagó del propietario, y nunca presupone póliza emitida. Cambios en `lib/notifications/verlo-email-templates.ts`: QA `3440c8b`, Signatura `8c9c4d6`.
- Se corrigió `app/api/cron/powermarket-push/route.ts` para eliminar el nombre del socio de los mensajes públicos de caución, preservando destinatarios, eventos y destino `/mi-verlo`. Commits QA `08bb58f`, Signatura `5a1bfb8`.
- Se reforzó bloqueo de emisión ZeptoMail desde todos los entornos no productivos (`lib/notifications/zeptomail.ts` y `app/api/admin/email-dispatch/route.ts`) y se aisló captura QA de ambas ramas con destinatarios sintéticos `@example.com` (`lib/notifications/verlo-email-outbox.ts`). No se dispararon correos a usuarios reales ni se cambió Supabase/producción.
- Pruebas estáticas actualizadas en `tests/email-migration.spec.ts` para copy y aislamiento, commits QA `69d0dd4`, Signatura `ab61948`. Vercel se encontraba QUEUED al momento de la revisión: **no se puede declarar READY** sin comprobación posterior.
- **Pendiente real de lanzamiento:** el flujo tradicional `lib/lead-notifications.ts` todavía llama `sendGhlEmail` (GHL legado), mientras la cola ZeptoMail requiere cutover y envío habilitados de forma explícita; no certificar migración completa por existencia de plantillas. `app/api/temporarios/notifications/dispatch/route.ts` también conserva salida GHL. Verificar aceptación del proveedor, recepción en casilla, push real, control de duplicados y habilitar transición solo tras aprobación final. No se despacharon notificaciones reales en esta auditoría.

---


## Avance PostHog — 26/11/2026, eventos de negocio (sin transacciones QA)

- Vercel QA general commit `de895e3` **READY** y rama Signatura commit `0a40e83` **READY**. READY solo valida despliegue, no recepcion de eventos en PostHog.
- Se inspecciono PostHog proyecto 624428: unicamente dashboard inicial `Your starter dashboard` (ID 2127052); la taxonomia del 26/11 no muestra eventos comerciales personalizados observados en los ultimos 30 dias. Sin permiso `dashboard:write` para crear tablero desde conexion actual.
- `lib/posthog-server.ts`: emision HTTPS de eventos exclusivamente en `VERCEL_ENV=production`, seudonimizacion y UUID determinista para evitar recuento duplicado por retries. No registra PII ni usa clicks como pagos; fallos PostHog no cancelan cobros.
- Tradicionales `app/api/webhooks/mercadopago/route.ts`: evento `verlo_traditional_payment_approved` luego de aprobacion persistida y sincronizacion de match, no en replay duplicado. Temporarios `app/api/temporarios/payments/webhook/route.ts`: `verlo_temporary_fee_approved` luego de RPC de pago, con UUID determinista por intento. PowerMarket `app/api/powermarket/confirm-operation/route.ts`: `verlo_caucion_partner_payment_confirmed` tras RPC, con `payment_receiver=powermarket` y sin imputarlo como ingreso cobrado por VERLO. Eventos de socio no representan por si solos comision efectivamente liquidada.
- La rama Signatura incluye eventos de UX `identity_verification_initiated`, `identity_verification_resumed` y `identity_verification_state_observed`; no son ingresos. `app/layout.tsx` excluye ambas ramas preview de PostHog y pixel Meta para evitar contaminacion productiva.
- Pruebas de cobertura agregadas a `tests/posthog-funnel.spec.ts`. **NO CERTIFICADO E2E:** envio, recepcion, deduplicacion y atribucion a usuario/campana en PostHog produccion; dashboard ejecutivo pendiente; Meta CAPI Purchase pendiente. No se realizaron nuevos pagos ni verificacion biometrica, ni se toco DB o main.

---

**Prioridad:** esta seccion es la fotografia mas reciente; las entradas debajo son historial y pueden contener decisiones superadas. **Alcance congelado en 44 tareas / siete grupos**, sin tareas nuevas. **NO** tocar main ni produccion antes de aprobar QA. Ninguna prueba se declara aprobada solo por tener un deploy READY.

## Auditoria de cierre — 25/11/2026, contratos y caucion (lectura sin mutaciones)

- **Hallazgo RESUELTO en DB QA:** se consulto `pg_get_functiondef` de `public.caucion_confirm_partner_operation(uuid,uuid)`. La funcion **actual** ya NO exige un registro `caucion_contract_reviews.status='approved'`: la variable `v_review` permanece declarada pero **no es usada**. Esto corrige la anotacion historica inferior que decia que ese veto estaba aun activo. No se ejecuto ninguna migracion nueva en esta auditoria.
- El RPC actual exige operador PowerMarket activo, poliza en `payment_pending`, caucion `prequalified` o `alternative_offered` vigente, cotizacion `accepted` vigente y contrato correspondiente al mismo `tenant_lead_id` con contenido; tras confirmar guarda `payment_confirmed_at`, `payment_confirmed_by` e inserta evento `policy_payment_confirmed`. Es idempotente para `payment_confirmed`. **Revision estatica/SQL APROBADA, E2E pendiente**.
- `lib/powermarket/signing-approval.ts` en `qa/verlo-e2e` contiene `checkPowerMarketSigningApproval`: para caucion exige exactamente una poliza ligada al contrato en `payment_confirmed` o `issued`, con fecha y operador de confirmacion. **Aun falta verificar que el endpoint real que expone la firma invoque este control servidor**; no confundir la existencia del helper con proteccion E2E certificada.
- `app/api/powermarket/policies/route.ts` controla cotizacion aceptada/vigente, mismo inquilino/contrato y estados de caucion para crear/avanzar poliza. `app/api/powermarket/confirm-operation/route.ts` exige bearer autenticado, operador socio activo y llama RPC, ademas intenta encolar emails para ambas partes despues de confirmacion sin revertir el cobro si falla la notificacion.
- Supabase QA al momento de la lectura: `select count(*) from public.caucion_policies` devolvio **0**. **NO** se ejecuto `Confirmar operacion` real ni simulada en esta tanda. La prueba con Maxi continua pendiente. Sin escrituras en SQL, sin deploy funcional, sin produccion.
- `app/api/closing-agree/route.ts` implementa consumo idempotente de `lead_payments` aprobados asociado al alquiler. **No** constituye por si solo prueba de que el proveedor de firma esta bloqueado si falta el cobro VERLO; hace falta inspeccionar y certificar el gate especifico de firma.

---

## Auditoria estatica adicional — 25/11/2026, gate de aceptacion/firma

- Se inspecciono `app/api/closing-agree/route.ts` en `feature/signatura-qa-integration`: valida que ambos actores hayan marcado «si» luego de la visita y, cuando el token pertenece al **tenant**, impide aceptar si `lead_matches.tenant_paid_at` es nulo. Posteriormente busca `lead_payments` aprobados y los consume de modo idempotente por alquiler, segun evidencia del archivo. **Aprobado solo para la accion de aceptar contrato**, NO para emitir enlace de firma.
- Se inspecciono `app/contracts/[id]/page.tsx`: pagina de **visualizacion** de estado `ready_to_sign`/`signed`; no emite invitaciones ni implementa guardas de pago. No confundir esta pagina con un endpoint de firma.
- Se inspecciono `lib/powermarket/signing-approval.ts`: la funcion `checkPowerMarketSigningApproval` requiere confirmacion de cobro de caucion ligada al contrato, pero la busqueda disponible en el repositorio (rama por defecto) solo muestra llamadas en rutas de **polizas y certificado**, no demuestra invocacion por un endpoint que cree enlace de firma. **Sin identificar y auditar la ruta real que inicia firma, el bloqueo de firma NO esta certificado**, ni para pago VERLO ni para caucion.
- **Estado:** auditoria parcial sin codigo ni DB modificados; PROXIMO GATE: identificar en el flujo vigente el handler que crea/abre la sesion real de firma (Signatura/contrato) y demostrar que consulta guardas servidor antes de crear o exponer enlaces. No implementar soluciones alternativas ni asumir que una comprobacion en UI basta. Esto pertenece a la tarea de seguridad existente, no agrega alcance.


## Correccion de seguridad del endpoint real de firma — 25/11/2026

- Se siguio el boton **«Firmar contrato»** en `components/identik/MyIdentikSigning.tsx` hasta `GET/POST /api/identik/my-signing`. El `POST` hace `checkTraditionalSigningReadiness(db, contractId)` **antes** de reservar y crear el documento en Identik; el `GET` repite la misma prevalidacion antes de exponer la URL personal ya registrada. Este es el endpoint vigente de firma contractual Identik en Mi VERLO, **distinto** de la primera declaracion de identidad Signatura.
- La prevalidacion comprueba `lead_contracts.status='agreed'`, conformidad de ambas partes, `lead_matches.tenant_paid_at`, decisiones posteriores a visita y elegibilidad de la caucion. `checkPowerMarketSigningApproval` requiere caucion vigente y registro de poliza `payment_confirmed/issued` con fecha y operador asociado al **mismo contrato**; para contratos sin caucion no exige PowerMarket.
- **HALLAZGO:** `tenant_paid_at` por si solo no garantiza un pago aprobado. Consulta read-only de Supabase QA: 132 contratos `agreed`, 132 alquileres ligados, **131** con prueba de pago aprobado y **1** contrato `ab9620ad-71f6-4654-ad2c-0739c9115861` con `tenant_paid_at` pero **sin `lead_payments` aprobado para el inquilino**. No se borro ni modifico ese dato.
- **CORRECCION EN QA:** `lib/identik/traditional-signing-preflight.ts` exige ahora el alquiler especifico asociado al contrato+match+inquilino y, adicionalmente, un `lead_payments.status='approved'` del mismo inquilino ligado al contrato/match, o un credito ya consumido por ese alquiler. Si falta prueba, retorna `verlo_payment_not_verified` y **no crea ni expone** enlace Identik. La comprobacion corre junto al requisito existente de `tenant_paid_at` y antes del gate PowerMarket. Commits: `818d3911` en `qa/verlo-e2e` y `ccdbf1a3` en `feature/signatura-qa-integration`.
- **EVIDENCIA:** lectura de ambos archivos del repositorio confirmo presencia de los nuevos controles y conservacion de `checkPowerMarketSigningApproval`. Query SQL de solo lectura con la misma logica de asociacion: **132** contratos, **131** con prueba y **1** bloqueado; ninguno sin alquiler. NO se ejecutaron firmas ni pagos al comprobar esta correccion.
- **ESTADO DE CERTIFICACION:** correccion implementada en codigo QA y cotejada contra datos QA. Faltan build READY, test de rechazo/aceptacion en endpoint y E2E con firma/tercero antes de marcarlo APROBADO integralmente. No se toco `main`, Supabase ni produccion. No hacer nuevos deploys manuales si Vercel ya esta construyendo automaticamente. Alcance existente: control de firma y pagos, **no** tarea nueva.

---

## E2E real de identidad inicial Signatura — 25/11/2026, 14:03 AR

- **Prueba de usuario COMPLETADA en QA**: `rentverlo@gmail.com` inicio desde `/mi-verlo` con el boton `Validar identidad`, abrio la declaracion `VERLO QA - Activacion de identidad` en `connect.signatura.co`, y regreso a `/mi-verlo` de manera rapida. La pantalla muestra `Identidad verificada`. **NO repetir la validacion ya pagada solo por esta evidencia.**
- **Persistencia comprobada en Supabase QA**: `signatura_tenant_identity_bindings` del usuario `891d6e62-456d-43e3-8976-049517e5d35d` tiene `verification_status=verified`, `verified_at=2026-11-25 17:03:18.175+00`; documento `01a213a2-d793-70d6-a19a-36764d8a40e1`, firma `01a213a2-da44-71f3-9152-e358a5ee67fe`. `signatura_webhook_events` registro evento `DS` para firma a las `17:03:12Z` y `DC/CO` del documento a las `17:03:21Z`. La conciliacion implementada en `app/api/signatura/identity-reconcile/route.ts` requiere esos datos y `signatures[].validations.BI.validated === true` antes de cambiar a verificado; el estado persistido confirma que se cumplio esa guarda en la ruta de QA. No publicar DNI, selfie ni otros datos de biometria.
- **Contadores en cero SON CORRECTOS**: 0 matches en `lead_matches` para el lead QA `1a386b86-e19a-4adc-8305-520dddba135e`; los contadores de Mi VERLO miden matches/operaciones/alquileres, no validaciones. La tarjeta de identidad es independiente.
- **INCIDENCIA VISUAL PENDIENTE**: el visor de Signatura mostro un sello con texto «Documento firmado electronicamente» y detalles de consulta **antes** de que el usuario pulsara el boton `Firmar` (captura del 25/11 aprox. 14:00 AR). La existencia del sello previo NO demuestra firma anticipada: la verificacion se basa en estado de proveedor + evento firmado + BI validada. Se debe **aclarar con Signatura** si es marca anticipada del visor y evitar presentar un documento como firmado antes del acto de firma. No se ha demostrado aun que el PDF descargable estuviera firmado antes del click; no cambiar ni invalidar documentos sin evidencia. No pedir repetir firma biometrica para investigarlo.
- **Pendientes del mismo alcance congelado**: experiencia embebida dentro de VERLO (no navegar al dominio externo como experiencia final; disponibilidad de iframe/SDK pendiente de verificar con Signatura), redaccion legal definitiva de declaracion (actual PDF marcado provisional) y ensayo de reutilizacion de una misma identidad verificada para mas de una visita. No confundir estado QA aprobado con cumplimiento total para produccion.

---

## Signatura — evidencia y pendientes

- **Tecnica YA PROBADA (24/11):** documento demo firmado con DNI frente/dorso, selfie y firma; certificado generado. Eventos `document_signed` y `document_status_changed` recibidos en Supabase QA (`signatura_webhook_events`, 2 registros observados). `GET /documents/{id}` y HTTPS `signatures[].url` comprobados. **NO repetir desde cero** biometria, firma ni webhooks sin motivo de regresion.
- **Integracion inicial en QA, NO E2E:** rama `feature/signatura-qa-integration`; commits `50c12179`, `174e33c1`, `e4761d64`, `814de6d9`, `a1ce0e25`, `316cf9c3`, `c291a411`, `248a69c`. Control de tenant basado en usuario autenticado y lead; rutas `identity-start`, `identity-reconcile`, `my-signing-url`; UI Mi VERLO, PDF provisional **solo de prueba**, webhooks. Falta probar que la primera declaracion se asocia a `auth.users.id` y se reutiliza en multiples solicitudes sin nueva validacion. Al ultimo control `signatura_tenant_identity_bindings`: **0 registros**. El PDF provisional no es texto legal comercial.
- **Acceso bloqueado:** Supabase Auth QA tenia Site URL erronea `localhost:3000`; se cambio a `https://verlopunto0-git-feature-signatu-009bb9-verlos-projects-b9e9c595.vercel.app` y redirect `/**`. Login posteriormente recibio `429 over_email_send_rate_limit`. Commit `920efe7` informa correctamente el limite; **dos deploys READY del mismo commit** (un automatico y otro manual), no dos cambios. Cambiar de correo no resolvio bloqueo de proyecto. No insistir con OTP mientras 429, no contratar SMTP, no deshabilitar login. La espera de una hora es **estimacion, no restablecimiento confirmado**.
- **Tenant de ensayo QA:** existia el auth user `rentverlo@gmail.com` sin lead; se creo un solo `lead_intake` exclusivo QA, `id=1a386b86-e19a-4adc-8305-520dddba135e`, `role=tenant`, `intent=tenant_search`, `source=qa_signatura_identity_test`. Verificado sin `lead_matches`. Falta sesion de navegador y recorrido end-to-end.

## PowerMarket — evidencia y pendientes

- **Panel desplegado:** rama `qa/verlo-e2e` commits `a59497e`, `09e5089` READY; cambios en Signatura `ca6e9ca`, `5742ea7`. Ficha privada presenta nombre, contacto y DNI desde `user_contract_data` (por `tenant_user_id`) o `tenant_verifications` (por lead), sin archivos biometricos. Las solicitudes sin documento mostraban «No informado».
- **DB QA verificada (25/11):** **91 solicitudes**: 88 automatizadas `submitted` (`source=qa_e2e_caucion_submission`) y **3 demos `under_review`** (`source=qa_demo_powermarket`). Las 91 tenian `tenant_user_id=NULL` en ese control. No confundir 88 solicitudes de test con usuarios reales.
- **Tres demos:** «Inquilino de prueba»: solicitud `af0ac065-89d3-4630-8f60-053f5ae13766`, alquiler ARS 800.000, expensas ARS 120.000, ingresos ARS 2.800.000, 24 meses. «Ingresos bajos»: alquiler 980.000, expensas 120.000, ingresos 1.300.000. «Monotributista y co-inquilino»: alquiler 660.000, expensas 100.000, ingresos 1.900.000. Todas en evaluacion al control.
- **Identificacion exclusivamente demo:** para la primera solicitud se inserto en Supabase **QA** `tenant_verifications` un `document_number=QA-DNI-0001 (DATO DE PRUEBA)`, `status=pending`, asociado a lead `1a87a179-9059-441e-bd55-bd5b9d70fee3`; registro `b7ef6c10-5224-4390-a569-a2dc6555069a`. Se leyo nuevamente y se verifico que no hay frente/dorso/selfie. **No es DNI real ni validacion de identidad**; falta comprobar visualizacion en navegador del panel.
- **Operador Maxi:** `mpagoto@pmb.com.ar` en `caucion_partner_users` con `active=true` y `partner=powermarket` (Supabase QA). Panel: `https://verlopunto0-git-qa-verlo-e2e-verlos-projects-b9e9c595.vercel.app/powermarket`. El propietario envio instrucciones el 25/11 para abrir tres fichas y probar precalificar, rechazar y proponer monto alternativo. **No consta aun** inicio real de sesion ni devolucion de Maxi; limite de emails Supabase QA puede afectar acceso.
- **Segundo tramo SIN certificar:** inquilino acuerda contrato en VERLO; PowerMarket revisa, cobra caucion y presiona `Confirmar operacion` solo tras acreditarse el cobro; VERLO registra confirmacion y habilita firma **solo** si se cumplen todas las condiciones (contrato VERLO pagado, caucion aprobada/vigente cuando corresponda, identidades y firma). La UI de `Confirmar operacion` existe para poliza `payment_pending`, pero **no** se ha certificado el E2E. Las anotaciones historicas de la funcion SQL `caucion_confirm_partner_operation` y revisiones contractuales contienen decisiones contradictorias: leer funcion real actual antes de aprobar. No confirmar pagos, emitir polizas ni contactar proveedor en nombre del usuario.
- **Simulador:** existe captacion/persistencia de solicitudes y tres demos precargadas; **simulador comercial completo NO terminado/certificado**, falta formula de PowerMarket. No afirmar que las demos salieron de un simulador operativo.

## Resto del alcance congelado: estado de continuidad

- **Contratos y pagos:** falta auditar/confirmar bloqueo de firma sin pago de contrato VERLO y, para caucion, sin aprobacion/pago vigente segun condiciones. No dar por aprobado hasta prueba y evidencia.
- **Email, Push, analitica:** falta certificar contenidos y entrega reales, PostHog y Meta CAPI `Purchase` para tradicionales, temporarios, caucion y combos; ver evidencia historica y evitar duplicados.
- **QA/regresion y migracion:** preservar datos productivos; aplicar migraciones aprobadas y no copiar DB QA; no merge a `main` ni lanzamiento sin gate final.
- **Continuidad en nuevo hilo:** recuperar esta seccion, verificar repos/QA antes de cambiar estados, actualizar evidencia con SHA + fecha + entorno + resultado, no repetir ensayos acreditados, **no abrir tareas fuera de las 44**.
- **Seguridad:** no guardar accesos, tokens, documentos reales ni selfies en el registro. Solo URLs publicas de entornos QA.

---

## PowerMarket: acceso externo y contrato de consulta — 17/11/2026

- El propietario solicitó retirar exclusivamente las acciones de aprobación o solicitud de cambios de versión contractual del panel PowerMarket. **Commit `461ac4d`** en `qa/verlo-e2e`: eliminados ambos botones y el callback cliente `reviewDecision` del dashboard `app/powermarket/page.tsx`; queda acceso privado para leer el PDF. Se modificó copy para indicar que los términos contractuales son responsabilidad de las partes del alquiler. **Ninguna plantilla ni generador de contrato real fue modificada.**
- Los PDF de los tres casos QA fueron generados a partir de **texto ficticio de demostración** contenido en `lead_contracts` QA; no representan el contrato completo comercial de VERLO. Los contratos reales y el generador comercial no se sobrescribieron, ni se tocó Supabase producción.
- La ruta backend `PATCH /api/powermarket/contract-reviews` y reglas internas de aprobación contractual **siguen presentes**. Requieren análisis separado de dependencias antes de deshabilitarse, porque podrían condicionar firma y confirmación de operación. **No atribuir a estos cambios la eliminación completa de la capacidad de aprobar desde API ni un E2E definitivo.**
- Acceso del operador de PowerMarket: `https://verlopunto0-git-qa-verlo-e2e-verlos-projects-b9e9c595.vercel.app/powermarket`, utilizar únicamente `mpagoto@pmb.com.ar`, botón `Enviar acceso desde VERLO`. El servidor envía un enlace personal vía `/api/qa/powermarket/invite`, restringido a destinatarios permitidos, que exige que el operador VERLO haya sido habilitado antes. **No se certificó entrega efectiva del correo a PowerMarket.**
- [Actions #44135281443](https://github.com/rentverlo-dotcom/verlo/actions/runs/44135281443): **SUCCESS** de pruebas de lectura/visualización QA para el commit de UI. Vercel Preview del mismo SHA estaba BUILDING durante la consulta; verificar READY antes de informar que el cambio está visible.


# VERLO — Registro maestro de certificacion del MVP (alcance congelado)

**Actualizado:** 2026-11-16. **Rama de trabajo:** `qa/verlo-e2e`. **Objetivo:** lanzamiento inmediatamente despues de aprobar Namirial. Este documento es un registro de evidencia, NO una autorizacion de deploy.

## Reglas permanentes
1. Registrar por componente: caso, SHA exacto, Actions/run/job, entorno, evidencia y clasificacion (APROBADO / FALLIDO / PENDIENTE / NO CERTIFICADO).
2. Una aprobacion es **por caso concreto y SHA**: no significa aprobacion global ni certificacion de produccion. Mantener un caso APROBADO como evidencia historica; cambios posteriores en el componente exigen evaluar impacto, no repetir pruebas indiscriminadamente.
3. No repetir una prueba aprobada excepto si cambia su implementacion/dependencia relevante, la regresion final del release exige el control, o hay falla reproducible.
4. Distinguir un fallo de infraestructura/autenticacion del workflow de un fallo de negocio; no declarar que se rompio un circuito sin haberlo ejecutado.
5. No modificar Supabase ni datos reales sin SQL revisado y ejecutado por el propietario; no enviar emails o invitaciones a usuarios reales desde QA.
6. CI verde, Vercel Ready y tests con dobles no equivalen a experiencia real, entrega efectiva, pagos reales ni firma con biometria.

## Evidencia confirmada de los runs de 16/11/2026

| ID | Caso y alcance preciso | Estado | SHA | Evidencia | Observaciones / siguiente paso |
|---|---|---|---|---|---|
| IDENTIK-URL-READ | GET Identik Sandbox de documento existente con `includeSigningUrls=true`: HTTP 200, 2 destinatarios coincidentes y **2 URLs HTTPS validas**; sin nuevas invitaciones | **APROBADO (lectura del proveedor)** | `e95049a` | [Actions #272 / identik-sandbox-preflight](https://github.com/rentverlo-dotcom/verlo/actions/runs/43876226867) | Los logs muestran `recipientsMatched:2`, `validSigningUrls:2`. NO certifica apertura efectiva de iframe por los dos usuarios ni uso en produccion |
| IDENTIK-WEBHOOK-QA | Endpoint publico QA de webhook accesible por HTTP 200 autenticado, sin crear documento de proveedor | **APROBADO** | `e95049a` | [Actions #272 / qa-e2e](https://github.com/rentverlo-dotcom/verlo/actions/runs/43876226867) | Es prueba de conectividad; no certifica que Identik haya emitido todos los eventos reales |
| QA-DEPLOY-SHA | QA identifica rama/DB correctas y SHA exacto del deploy | **APROBADO** | `e95049a` | [Actions #272](https://github.com/rentverlo-dotcom/verlo/actions/runs/43876226867) | Control puntual del entorno, no release |
| CONTRACT-LIFECYCLE | API QA de matching, doble OK, contrato, bloqueo de pagos, PDF | **NO EJECUTADO / BLOQUEADO** | `e95049a` | [Actions #272 / qa-e2e](https://github.com/rentverlo-dotcom/verlo/actions/runs/43876226867) | HTTP 403 antes de ejercitar aserciones: comprobar autenticacion GitHub OIDC; no declarar fallo de contratos |
| IDENTIK-URL-READ-OLD | GET anterior sin parametro explicitado: 2 firmantes, 0 URLs | **FALLIDO; causa de regresion identificada** | `2e54766` | [Actions #265](https://github.com/rentverlo-dotcom/verlo/actions/runs/43872990804) | Regresion corregida por GET con parametro, ver IDENTIK-URL-READ |
| QA-STATIC-TEST | Test textual de orden de guardado/notificacion | **FALLIDO POR DEFECTO DEL TEST** | `0e4b3f4` | [Actions #268](https://github.com/rentverlo-dotcom/verlo/actions/runs/43874989618) | Comprobaba la primera ocurrencia del nombre de la funcion importada, no su invocacion. Ajustado en `e95049a`; no equivale a certificacion funcional |

## Evidencia historica documentada, no revalidada en esta actualizacion

| ID | Caso | Estado documentado | Fuente |
|---|---|---|---|
| IDENTIK-ARCHIVE-33 | Documento Sandbox 33 completed; PDF firmado y constancia en almacenamiento privado QA | **APROBADO HISTORICO para existencia de artefactos** | [Release readiness 12/11](release-readiness-2026-11-12.md), referencia a QA #194, 2do intento; requiere autorizacion real de descarga por cada parte |
| IDENTIK-ARCHIVE-32 | Documento Sandbox 32 | **PENDIENTE (documento)** | [Release readiness 12/11](release-readiness-2026-11-12.md) |
| TEMPORARIOS-MP | Pago, reserva, webhook e importe de $49.999 contra historicos de $29.900 | **NO CERTIFICADO para release** | [Release readiness 12/11](release-readiness-2026-11-12.md) |
| POWERMARKET-REAL | Cotizacion vinculante, aprobacion, cobro por socio y emision de poliza | **NO CERTIFICADO end-to-end real** | [Release readiness 12/11](release-readiness-2026-11-12.md) |
| EMAIL-PUSH-DELIVERY | Entrega real y recepcion de avisos por destinatario y canal | **NO CERTIFICADO globalmente** | [Release readiness 12/11](release-readiness-2026-11-12.md) |
| NAMIRIAL-BIOMETRIA | DNI frente/dorso, selfie, vivacidad, rechazo y reintento | **BLOQUEO EXTERNO** | [Release readiness 12/11](release-readiness-2026-11-12.md) |


## Actualizacion 16/11/2026 — QA #273 exitoso (commit `5d09b2f`)

**Fuente:** [GitHub Actions #273](https://github.com/rentverlo-dotcom/verlo/actions/runs/43916200119). Se inspeccionaron los pasos de los dos jobs. `qa-e2e` y `identik-sandbox-preflight` terminaron SUCCESS. `identik-reconcile-pending`, `identik-sandbox-reconcile`, `identik-sandbox-send` e `identik-archive-completed` quedaron SKIPPED segun su condicion de ejecucion (no se consideran fallos, ni pruebas aprobadas en este run).

| ID | Caso | Estado en #273 | Evidencia y limite |
|---|---|---|---|
| QA-DEPLOY-SHA | Comparacion exacta SHA, rama y DB QA | **APROBADO** | Ambos jobs verificaron commit desplegado |
| IDENTIK-URL-READ | Recuperar enlaces de firma existentes por lectura real Identik Sandbox | **APROBADO** | Preflight paso sin invitaciones, valida disponibilidad, no firma humana |
| IDENTIK-CONTRACT-PREFLIGHT | Verificar contrato sintetico autorizado sin efectos de proveedor | **APROBADO** | Preflight de contrato del job Identik; no genera documento |
| IDENTIK-WEBHOOK-QA | Alcanzabilidad y autenticacion del webhook QA | **APROBADO** | HTTP via test de QA; no certifica entrega real de eventos por Identik |
| CONTRACT-LIFECYCLE | Captacion sintetica, matching, doble OK, revisiones legales, generacion y acuerdo, pago sintetico y PDF | **APROBADO EN QA SIN COBROS REALES** | Paso `Exercise synthetic match interest and contract double OK`, ya no bloqueado por 403 |
| POWERMARKET-SUBMISSION | Solicitud QA, concurrencia e idempotencia | **APROBADO EN QA** | Paso `Exercise real QA caucion submissions and concurrent idempotency`; no prueba emision real del socio |
| TEMPORARIOS-LIFECYCLE | API QA con dos usuarios Auth, aceptacion, reserva y contrato | **APROBADO EN QA** | Paso `Exercise two real QA Auth users through Temporarios APIs, reservation and contract`; pago simulado |
| MI-VERLO-AUTH | Dos usuarios reales QA Auth y aislamiento de roles | **APROBADO EN QA** | Paso `Verify real QA Auth with two synthetic customer roles` |
| CONTRACT-PDF | Generador contractual PDF | **APROBADO EN PRUEBAS AUTOMATICAS** | Paso `Verify existing contractual PDF generator` |
| IDENTIK-RELEASE-GUARDS | Condiciones de firma e invariantes de seguridad | **APROBADO EN PRUEBAS AUTOMATICAS** | Paso `Verify Identik release and signing security gates without provider calls` |
| IDENTIK-LINK-SAFEGUARDS | Controles del codigo para enlaces privados | **APROBADO EN PRUEBAS AUTOMATICAS** | Paso `Verify private Identik personal signing link safeguards`; no prueba navegacion humana |
| MP-WEBHOOK-STATES | Transiciones de webhook y estado MP | **APROBADO EN PRUEBAS AUTOMATICAS** | Paso `Verify Mercado Pago contract webhook states without sending payments` |
| CAUCION-DISCOUNT | Calculo de tarifa/bonificacion del contrato | **APROBADO EN PRUEBAS AUTOMATICAS** | Paso `Verify contract fee and PowerMarket 50 percent discount without network or charges` |
| POSTHOG-FUNNEL | Instrumentacion de eventos, privacidad | **APROBADO EN PRUEBAS AUTOMATICAS** | Paso `Verify PostHog funnel instrumentation and privacy without delivery` |
| QA-PLAYWRIGHT | Suite aislada de pruebas QA | **APROBADO** | Paso `Run isolated QA Playwright suite` |
| IDENTIK-MANUAL-JOBS | Conciliacion y archivado manual, envio Sandbox | **NO EJECUTADOS EN #273** | Jobs SKIPPED intencionalmente; conservar evidencia historica independiente |

**Efecto sobre el bloqueo de 403 de #272:** la ruta de contratos ahora se ejecuto y aprobo en #273. El cambio fue reintento acotado ante 403 con OIDC fresco; no se relajaron permisos. Sin embargo, no se declara resuelta universalmente toda intermitencia de GitHub OIDC solo por este exito.

**Regla de no duplicacion:** conservar #273 como evidencia suficiente para estos escenarios sinteticos salvo cambio material/defecto concreto o verificacion final de release. No convertir pruebas simuladas en afirmaciones de cobro real, biometria Namirial o entrega efectiva de email/push.

## Bloque comunicaciones — auditoria de cierre 16/11/2026

- **Fuente revisada (solo codigo QA):** `lib/email.ts`, `lib/push.ts`, `lib/notifications/zeptomail.ts`, `lib/notifications/verlo-email-outbox.ts`, `lib/notifications/verlo-email-templates.ts`, `app/api/qa/notifications/preflight/route.ts` y `app/qa/notificaciones/page.tsx`.
- **Hallazgo verificado:** Zoho SMTP legacy y ZeptoMail coexisten con compuertas de activacion. No afirmar que ZeptoMail este cortado ni que emails hayan sido recibidos; no hay prueba de entrega real en esta auditoria.
- **Hallazgo verificado:** `sendPushToLead` distingue aceptacion de proveedor y fallos, pero ninguna lectura de codigo certifica recepcion de Push en dispositivo.
- **Correccion de copy en QA:** commit `aeeecd5`, reemplaza tres menciones comerciales explicitas a PowerMarket en plantillas transaccionales. No afecta la semantica de eventos, pagos ni rutas. **PENDIENTE verificar CI para SHA**; no declarar aprobado anticipadamente.
- **Pendiente real para cerrar bloque:** prueba supervisada de recepcion en casilla de email por cada flujo necesario y un dispositivo real con suscripcion Push; cotejar contenido, destino y registro por canal. No hacer disparos masivos ni usar datos sintéticos con destinatarios reales.
- **Alcance de este control:** auditoria estatica + ajuste de copy, no certificacion global de entregabilidad. Conservar evidencias anteriores de #273 sin repetirlas.

## Actualizacion 16/11/2026 — QA #274 / autenticacion intermitente

- [Actions #274](https://github.com/rentverlo-dotcom/verlo/actions/runs/43946593056), SHA `aeeecd5`: preflight Identik **APROBADO**; QA E2E **INTERRUMPIDO por HTTP 403 en el paso de Mi VERLO con dos usuarios QA**.
- Antes del 403 aprobaron: webhook QA de Identik, contrato sintetico tradicional y doble OK, solicitud sintetica de caucion e idempotencia, ciclo de Temporarios con Auth QA y PDF contractual. No volver a ejecutarlos aisladamente: evidencia de #273 cubre la suite completa.
- El HTTP 403 se produjo al invocar `/api/qa/mi-verlo/isolation`, antes de ejecutar sus aserciones. **No es evidencia de un defecto de autorizacion de usuarios reales**; tampoco constituye exito de Mi VERLO para #274. Mi VERLO ya habia pasado en #273.
- Correccion de CI `913a9fb`: unicamente para esta invocacion, hasta tres intentos si hay HTTP 403 antes de crear usuarios sinteticos, con GitHub OIDC nuevo por intento; falla cerrada para otros codigos. **PENDIENTE EVIDENCIA de una nueva ejecucion**. No cambia controles de acceso a produccion ni validacion de tokens.
- El commit `aeeecd5` es un ajuste de redaccion de emails: no modifica autenticacion ni lógica de matching o contratos. Mantener aprobado previo por alcance. No confundir Vercel Ready con QA verde.

## Actualizacion 16/11/2026 — QA #275: test de email desactualizado

- [Actions #275](https://github.com/rentverlo-dotcom/verlo/actions/runs/43947634453), commit `913a9fb`: los jobs de preflight Identik aprobaron; en el job QA se supero la autenticacion de Mi VERLO y falló **1 de 112 tests Playwright** en `tests/qa/zeptomail-transport.spec.ts` por una asercion desactualizada que exigia literalmente `PowerMarket` en el email `policy_payment_pending`.
- La redaccion de marca blanca de la plantilla se habia cambiado deliberadamente en `aeeecd5`. No es un defecto de entrega de email ni del pago: es inconsistencia entre test y requisito. Los otros 111 tests Playwright finalizaron aprobados en esa ejecucion.
- Correccion `816a5c9`: el test verifica pago directo con la entidad correspondiente, enlace a Mi VERLO y ausencia del nombre del socio; conserva comprobaciones independientes del correo de propietario. **PENDIENTE** CI de este commit.
- Evidencia previa #273 sigue siendo valida para recorridos comerciales; no relanzar pruebas de clientes reales ni deshacer la decision de marca blanca para satisfacer un test.

## Actualizacion 16/11/2026 — QA #277 y separacion de pruebas

- [Actions #277](https://github.com/rentverlo-dotcom/verlo/actions/runs/43950315925), SHA `2f84d4f`: `identik-sandbox-preflight` **APROBADO**, suite Playwright **111/112 aprobadas**; la restante fue `tests/qa/contracts-security-preflight.spec.ts` por HTTP 409 de `/api/qa/contracts/preflight`.
- Respuesta observada del preflight: `invalidTenantTokenRejected: true`, `invalidOwnerTokenRejected: true`, `invalidContractTokenRejected: true`, `contractRecords: 127`, `compatibleMatches: 0`. Por tanto la prueba de **rechazo de tokens falsificados SI comprobo las tres defensas**, pero el endpoint no devolvio 200 por una exigencia adicional de cantidad de matches.
- Analisis de codigo: el preflight de **seguridad** consultaba `lead_matches` con `score >= 80` y condicionaba `ok` a `count > 0`. Esto acopla seguridad a datos variables de QA. **No demuestra fallo del algoritmo**. La prueba independiente de ciclo contractual crea una pareja sintética y verifica match con `score >= 80`, doble OK y contrato, y aprobo en #277.
- Correccion aislada: `cef0003` elimina la consulta de conteos del preflight de seguridad; conserva los tres rechazos reales de tokens. `6228166` actualiza el test para verificar especificamente el invariante de autorizacion y no depender de fixtures de matching.
- **PENDIENTE** aprobar esta correccion en CI sobre el SHA definitivo. No se tocaron algoritmos de matching, SQL, clientes, ni credenciales. La evidencia historica #273 continua valida para los casos probados.

## Cierre comprobado 16/11/2026 — Actions #280 y comunicaciones QA

**SHA fijo certificado:** `e3be0be827874ebc9c950f2501254c043031a592`. [Actions #280](https://github.com/rentverlo-dotcom/verlo/actions/runs/43954940970) = **SUCCESS**, jobs `qa-e2e` e `identik-sandbox-preflight` aprobados. Los jobs opcionales de envio/conciliacion Identik se omitieron por diseño y no estan aprobados en esta ejecucion.

**Verificaciones completadas en el run #280:** rama/DB/SHA de QA; webhook de Identik accesible; matching sintetico real + doble OK + generacion/acuerdo contractual; solicitud de caucion/idempotencia; flujo de Temporarios con dos identidades QA; PDF contractual; aislamiento de roles en Mi VERLO; controles de firma y enlaces privados; tests automatizados de webhooks Mercado Pago, descuento de caucion 50%, PostHog, y suite Playwright aislada. **No equivalen a cobro real, entrega real, poliza emitida ni biometria real.**

**Comunicaciones: consulta independiente de solo lectura, 16/11/2026:** `GET /api/qa/notifications/preflight` sobre el preview cuyo `/api/qa/status` reporta exactamente `e3be0be827874ebc9c950f2501254c043031a592`. Resultado HTTP 200:
- `ok: true`, `qaOnly: true`, `noExternalDelivery: true`
- `matchedNotificationEvents: 322`
- `matchedEmailIntents: 322`
- `sentPushEvents: 0`, `nonPendingEmailIntents: 0`.

**Interpretacion aprobada:** auditoria de 322 eventos QA con 322 intenciones de email y cero entregas externas, consistente con bloqueo QA. No prueba entrega a casilla ni dispositivo.

**Vista previa de email y push:** `GET /qa/notificaciones` retorno HTTP 200 en el mismo Preview; muestra textos sin enviar nada ni acceder a datos de clientes. Vista previa NO certifica recepción.

**Pendiente sin duplicar pruebas:** una entrega real supervisada de correo con remitente y Reply-To correctos; al menos una suscripcion y notificacion Push en dispositivo compatible con acuse de recepcion; confirmar enlaces a Mi VERLO. No activar envios masivos ni alterar clientes para esta prueba.

**Riesgos de release detectados en lectura de codigo/documentacion:** `package.json` mantiene `next: 14.0.0`, Vercel usa Node 24.x mientras Actions usa 20; reconciliar dependencias y lockfile con build y pruebas en version final. Preparar migraciones aditivas que conserven pagos historicos de $29.900 antes de permitir nuevas altas de $49.999. No mover indiscriminadamente QA a main, ni SQL sin revision/ejecucion del propietario.

**Estado del historial:** los errores de los runs #274-279 quedan registrados como incidentes historicos, supersedidos para el alcance funcional cubierto por el #280. Las certificaciones reales pendientes siguen abiertas.

## Mercado Pago — consolidacion historica (16/11/2026, sin ejecutar nuevas pruebas)

La documentacion de release del 12/11 confirma dos pagos historicos de Temporarios en **Supabase produccion** con estado `approved` e importe ARS 29.900. En el historial de pruebas del proyecto se identificaron los pagos Sandbox siguientes:
- Pago MP `182802783071` — ARS 29.900, 12/10/2026, aprobado (historico).
- Pago MP `183768078988` — ARS 29.900, 12/10/2026, aprobado (historico).
- Pago MP `189434035796` — ARS 49.999, 13/11/2026, aprobado por Mercado Pago Sandbox segun registro de trabajo previo. **La ultima evidencia recuperada no acredita por si sola transicion de reserva a `fee_paid`**; no repetir la compra. Validar el estado final por lectura de evidencia existente/DB, sin cobro nuevo.
- [Actions QA #280](https://github.com/rentverlo-dotcom/verlo/actions/runs/43954940970), SHA `e3be0be`: pruebas automaticas de estados y duplicados de webhook de contrato Mercado Pago y calculo del 50% de bonificacion aprobadas **sin efectuar pagos ni llamar al proveedor**. Incluye escenarios de rechazo de montos y divisas incorrectas y replay.
- Los dos historicos de ARS 29.900 son intocables. Falta preparar migracion compatible con nuevos importes de ARS 49.999; **no** modificar ni repetir las operaciones historicas para cumplir una nueva restriccion.
- **Clasificacion:** pagos históricos y el pago Sandbox 49.999 **YA EJECUTADOS**; controles de webhook en QA **APROBADOS COMO PRUEBAS AUTOMATICAS**; conciliacion final del pago 49.999 **POR VERIFICAR MEDIANTE LECTURA, SIN REPETIR PAGO**. Evitar etiquetar "Mercado Pago entero no probado" o reclamar otra compra sin evidencia concreta de un bloqueo.
- El cobro de poliza de caucion corresponde al socio, no a Mercado Pago de VERLO. No confundir con cobro del contrato digital.

## Identik — alcance y costos de pruebas

- QA #280 solo leyo documentos y enlaces existentes; los trabajos opcionales de envio, conciliacion y archivado quedaron SKIPPED. No se autorizaron nuevos sobres de firma ni nuevos envios en esta tanda.
- La documentacion publica de Identik describe firma electronica vendida por documento en packs y biometria opcional por firma verificada, pero la facturacion de sandbox y contratos empresariales depende del acuerdo concreto; **no declarar que el sandbox es gratis ni que genera cargos sin factura/condiciones contractuales**.
- Antes de volver a crear/distribuir un documento o activar biometria, revisar credito y condiciones reales; pruebas de lectura y automatizadas no sustituyen esa comprobacion.

## Cierre de conciliacion de pagos — lectura Supabase 16/11/2026

**Verificacion de solo lectura, sin nuevos cobros, ni SQL de escritura.** Se consulto directamente `temporary_payment_attempts` agregado por `amount_ars,status,provider`, unido por `reservation_id` a `temporary_reservations` para comparar su estado. Proyectos separados: produccion `bmgrpcqrdvwculrisasi`; QA `anptswspguyotnasoacq`. No se extrajeron datos de identidad.

| Entorno | Importe | Proveedor | Pagos `approved` | Reservas vinculadas |
|---|---:|---|---:|---|
| Produccion | ARS 29.900 | mercadopago | **2** | **1 `fee_paid` + 1 `confirmed`** |
| QA | ARS 49.999 | mercadopago | **1** | **1 `confirmed`** |

**Conclusion limitada:** queda acreditada la existencia de un pago Sandbox de ARS 49.999 aprobado en QA cuya reserva esta `confirmed` y los dos pagos reales historicos de ARS 29.900, sin repetir transacciones. El estado presente `confirmed` no demuestra por si solo la secuencia historica de todos los webhooks; la seguridad de transiciones, reintentos e idempotencia se cubre por pruebas automatizadas aprobadas en [Actions #280](https://github.com/rentverlo-dotcom/verlo/actions/runs/43954940970). No declarar un nuevo cobro de produccion de ARS 49.999.

**Implicacion obligatoria para release:** la migracion del CHECK de montos debe admitir registros historicos de ARS 29.900 y nuevas operaciones a ARS 49.999 sin alterar ningun pago aprobado. Toda propuesta SQL de escritura debe presentarse al propietario; el agente no la ejecuta.

## Auditoria independiente de pagos tradicionales — 16/11/2026

**Solo lectura en Supabase, proyectos separados. No hubo nuevas operaciones de Mercado Pago ni modificaciones SQL.** Esta seccion NO se refiere a Temporarios ni a cauciones.

- En **produccion** (`bmgrpcqrdvwculrisasi`), `public.lead_payments` presenta **0 registros** al momento de la consulta. Esto no descarta cobros contabilizados en otros circuitos/tablas.
- En **QA** (`anptswspguyotnasoacq`), `public.lead_payments` contiene **125 registros**, todos `qa-synthetic`, `approved`, importe **ARS 119.000**. No representan transacciones reales ni ingresos.
- **124** registros tienen `consumed_at` y `consumed_rental_id`; **1** registro permanece `approved` sin consumo. La consulta al contrato asociado muestra `status='generated'`; fue creado el 16/11/2026 a las 11:22:02 UTC. Por sí solo no indica un defecto comercial: requiere evaluar si corresponde a una ejecución sintética incompleta.
- Las comprobaciones de webhook de Mercado Pago, bloqueo de cobro e idempotencia continúan **APROBADAS EN PRUEBAS AUTOMATICAS** según [Actions #280](https://github.com/rentverlo-dotcom/verlo/actions/runs/43954940970). Este resultado no certifica una transacción real tradicional en Mercado Pago.
- **Regla:** no volver a generar pagos ni alterar el registro sin reproducir una falla concreta. Mantener separado del cierre verificado de ARS 49.999 de Temporarios.

## Verificacion de identidad de firmantes VERLO → Identik — 16/11/2026

**Auditoria estatica de codigo del recorrido comercial en `app/api/identik/my-signing/route.ts` y `lib/identik/electronic-v2.ts`, sin enviar nada a Identik ni modificar DB.**

- `POST /api/identik/my-signing` valida token Supabase Auth y email confirmado, recupera `lead_contracts.owner_lead_id` y `tenant_lead_id`, y carga `lead_intake.id,email,full_name` para esos IDs.
- Encuentra `owner` y `tenant` mediante igualdad con sus respectivos IDs y exige que el solicitante tenga un correo de uno de los participantes, con comprobacion adicional de readiness del contrato.
- Inserta `identik_electronic_documents.owner_email = owner.email.trim().toLowerCase()` y `tenant_email = tenant.email.trim().toLowerCase()`.
- El arreglo `recipients` pasado a `makeIdentikElectronicClient().createDocument()` utiliza exactamente las mismas expresiones `owner.email.trim().toLowerCase()` y `tenant.email.trim().toLowerCase()`, respectivamente, con orden 1 propietario y 2 inquilino. El transporte envía ese payload por `POST /document/create` a Identik sin reemplazar correos.
- **Resultado: correspondencia de emails entre participantes VERLO, registro local Identik y solicitud HTTP a Identik CERTIFICADA POR INSPECCION DEL CODIGO ACTUAL.** No supone que se haya observado un envío real nuevo. Los documentos QA 32 y 33 históricos tienen destinatarios Gmail reales frente a leads `@example.com`, por lo que no sirven para certificar descarga autenticada de ambos participantes. No tocar estos registros ni desactivar la comprobacion de identidad para hacer pasar la prueba.
- **Falta únicamente, cuando se certifique un contrato real con los proveedores disponibles, observar el resultado de su entrega/descarga con identidades coincidentes**. No crear ni distribuir documentos nuevos solo para repetir esta correspondencia ya comprobada en código. La identidad biométrica Namirial continúa bloqueada por credenciales externas.

## Seguridad legacy: cierre aislado de escrituras no autenticadas — 16/11/2026

**Estado: validado en rama aislada, NO desplegado aun en la rama QA oficial ni en main.** Rama `security/legacy-property-api-closure`, ultimo SHA `bb94eccbe916ea7e9076065a4c404d48b90b74af`.

- `app/api/likes/create/route.ts` y `app/api/property-like/route.ts` anteriormente aceptaban `tenant_id` y otros IDs suministrados por el cliente y realizaban inserciones con clave de servicio sin comprobar la identidad. En la rama aislada sus handlers POST devuelven **HTTP 410**, `LEGACY_ENDPOINT_DISABLED`, `Cache-Control: no-store`, sin acceso a Supabase ni escritura.
- `tests/qa/legacy-property-api-closure.spec.ts` comprueba que ambas rutas estan desactivadas, sin referencia a service role, `insert`, `update` o `delete`; además protege que `app/api/property-action/route.ts` mantenga `auth.getUser(token)` y que el dashboard vigente continue usando `lead_matches`.
- [GitHub Actions de validacion aislada #43969091004](https://github.com/rentverlo-dotcom/verlo/actions/runs/43969091004) — **SUCCESS** en `bb94ecc`; instalación reproducible `npm ci` con Node 20 y pruebas específicas Playwright ejecutadas correctamente. No se volvieron a ejecutar los E2E comerciales, no hubo cobros ni firmas.
- **Pendiente de integracion deliberada:** incorporar solo estos cambios acotados en `qa/verlo-e2e` despues de revisar el impacto. La aprobacion de esta rama no equivale a un cambio en produccion. No crear nuevos merges indiscriminados.
- `GET /api/guardadas` conserva una identidad simulada y la pagina `/guardadas` aun lo consume: **pendiente de correccion autenticada separada**, no bloquear la pantalla hasta resolver su origen de sesion. Se han verificado referencias de `/api/property-action` desde el `MatchDeck` viejo; dicho endpoint exige token autentico; no se toco.
- **Depuraciones pospuestas:** `react-tinder-card`, `@react-spring/web`, pantallas swipe y migracion de Next/Node/lockfiles. Ninguna eliminacion de tablas, filas, views, auth, datos o claves; cero SQL de escritura. Alcance MVP congelado.

## Guardadas: correccion aislada de acceso por usuario — 16/11/2026

**Alcance:** solo rama aislada `security/legacy-property-api-closure`; NO integrado a `qa/verlo-e2e` ni `main`, NO probado por usuarios reales. SHA `e2c2a246d55b3aef4a5d4d226ec5c427ee3baa9e`.

- Se inspeccionaron sin modificar las columnas reales de `public.property_likes`, `properties` y `property_media` en Supabase produccion. `property_likes.tenant_id` tiene tipo `uuid`; `property_media` contiene `url,position,type`. La vista antigua esperaba `properties.cover_url`, columna que NO existe en `properties`.
- `GET /api/guardadas`: se elimino el identificador hardcodeado `00000000-0000-0000-0000-000000000001`; exige `Authorization: Bearer` y confirma el JWT con `auth.getUser()`; aplica `.eq('tenant_id', data.user.id)` antes de leer usando el cliente privilegiado; devuelve HTTP 401 para solicitudes no autenticadas, sin divulgar errores internos. La portada sale de `property_media` (primera foto ordenada por posicion), manteniendo la forma anterior de respuesta.
- `app/guardadas/page.tsx` obtiene la sesion local mediante el cliente Supabase existente y envia el Bearer de la sesion al endpoint; maneja ausencia de sesion, errores y lista vacia. No se modificaron matching actual, lead_matches, contratos ni pagos.
- `tests/qa/legacy-property-api-closure.spec.ts` ahora incluye aserciones de seguridad de `guardadas`, autenticacion, filtro por usuario y reemplazo de columna inexistente. **Aserciones estaticas**: no constituyen una descarga efectiva de las guardadas de dos usuarios distintos.
- [Actions #43971435716](https://github.com/rentverlo-dotcom/verlo/actions/runs/43971435716) fallo por un chequeo global `npx tsc --noEmit` sobre un `tsconfig.json` historico minimo (sin JSX/esModuleInterop). El chequeo de seguridad no se ejecuto en ese intento. Este es un **bloqueo de configuracion TypeScript global**, no prueba de un fallo en las nuevas rutas. No se modifico `tsconfig.json`.
- [Actions #43971612245](https://github.com/rentverlo-dotcom/verlo/actions/runs/43971612245) **SUCCESS**, tras separar la verificacion global TypeScript de las pruebas acotadas: `npm ci` Node 20 y pruebas de endpoints legacy + `guardadas` aprobadas en el SHA aislado `e2c2a24`.
- **Pendiente previo a integracion y release:** comprobar compilacion de produccion bajo la version de Node/Next definitiva y, cuando haya un entorno con login de prueba, probar autenticacion y aislamiento de dos sesiones. No declarar certificacion completa de guardadas basandose solo en lectura estatica.
- No se escribieron filas ni esquema en Supabase, no se alteraron clientes, y no se borraron registros `property_likes` historicos. Garante fuera de alcance hasta pos-lanzamiento.

## Limpieza de dependencias swipe legacy — 16/11/2026

**Estado: validada en rama aislada; NO incorporada aun a `qa/verlo-e2e` ni a `main`.** Rama `security/legacy-dependency-cleanup`, SHA final `d6707e3a5b87f34ff759691154f3577a3edb33cf`.

- Sin imports de runtime en `app/`, `components/`, `lib/` u `owner/`: `react-tinder-card` y `@react-spring/web` solamente figuraban como dependencias antiguas. Se quitaron de `package.json` y de los lockfiles `package-lock.json` y `pnpm-lock.yaml`. No se tocaron componentes o rutas del matching, ni codigo de negocio, ni React ni Next.
- El lockfile pnpm tenia una **inconsistencia preexistente**: faltaba `web-push` (ya en `package.json`). La primera prueba fue roja por esta discrepancia; se regenero y sincronizo el lockfile en rama aislada por CI, preservando su dependencia. No se retiro `web-push`.
- [Actions #43972699803](https://github.com/rentverlo-dotcom/verlo/actions/runs/43972699803) **SUCCESS**: ausencia de imports legacy en fuentes, `npm ci` limpio Node 20, regeneracion pnpm con `--lockfile-only --no-frozen-lockfile`, luego instalación `pnpm --frozen-lockfile --ignore-scripts`, y pruebas Playwright especificas de seguridad legacy + guardadas. El push final de la normalizacion de pnpm queda como `d6707e3` y fue precedido por la validacion del archivo generado en esa ejecucion.
- Los intentos #43972513395 y #43972542297 fallaron antes de poder validar pnpm por el lockfile desactualizado; **no representan un error funcional de VERLO**, y su causa queda cerrada en el archivo regenerado.
- **Limitaciones:** esta tanda no prueba build con Next.js 15, ni TypeScript global (tsconfig original incompleto), ni completa regresion comercial. No ejecutar nuevas pruebas de pagos/Identik por esta limpieza. El retiro de pantallas y tablas swipe antiguas es independiente y queda fuera del corte minimo de lanzamiento.
- **Sin cambios en producción, Supabase, main o QA funcional**; solamente ramas de seguridad aisladas y documentación de evidencia en QA. Evitar integrar estas ramas sin la prueba final de build y la lista de archivos de release.

## Framework seguro Next.js 15 — validacion aislada 16/11/2026

**Resultado: ACTUALIZACION DE NEXT.JS PREPARADA Y COMPILADA EN RAMA AISLADA, NO INTEGRADA A QA COMERCIAL NI A MAIN.** Rama `security/next15-patched-upgrade`, SHA final con paquetes fijados y lockfiles `c01c8c914f0ecb849e90e4449e02d3a427e1930e`. `qa/verlo-e2e` y `main` mantienen sus versiones anteriores; este apartado NO certifica una promocion a produccion.

- **Versiones exactas:** Next.js `15.5.29` (parche de seguridad de 03/11/2026), React y React DOM `19.3.1`, tipos React y React DOM `19.3.0`, entorno de prueba Node `24`.
- Las librerias legacy de swipe `react-tinder-card` y `@react-spring/web` continuan excluidas. Se fijaron las nuevas versiones en `package.json`; `package-lock.json` y `pnpm-lock.yaml` se regeneraron y validaron; `tsconfig.json` normalizado por Next durante el build, manteniendo `tests` fuera del chequeo TypeScript del **build de aplicacion** (se ejecutan por separado con Playwright).
- **Cambios acotados de compatibilidad:** `params` asincronos en `app/alquileres/[zona]/page.tsx`, `app/temporarios/[localidad]/page.tsx`, `app/api/enums/[name]/route.ts`, `app/api/matches/[id]/approve-guarantee/route.ts`, `app/api/temporarios/media/view/[id]/route.ts`; `searchParams` asincronos en `app/mockup-lab/page.tsx`; boundary React Suspense en `app/success/page.tsx`, `app/tenant/validacion/[token]/page.tsx`, `app/temporarios/success/inquilino/page.tsx` y `app/temporarios/success/propietario/page.tsx`; tipado explicito para listas de usuarios Supabase en dos endpoints QA PowerMarket. Sin modificaciones intencionales de logica de matching, precios, pagos ni firmas.
- [Actions #43975876881](https://github.com/rentverlo-dotcom/verlo/actions/runs/43975876881) **SUCCESS**: instalacion temporal de Next/React, build completo y pruebas aisladas de seguridad. Los previos diagnosticos fallaron por `npm ci` antiguo con Node24, nuevas firmas asincronas de rutas, tipado, exigencia de Suspense y variables faltantes en el entorno CI, sin demostrar defectos comerciales.
- [Actions #43976150025](https://github.com/rentverlo-dotcom/verlo/actions/runs/43976150025) **SUCCESS** en SHA `e63aa44`: regeneracion del lock npm, `npm ci` limpio, regeneracion pnpm, instalacion `pnpm --frozen-lockfile`, comprobacion de versiones exactas, build de produccion Next 15 y pruebas Playwright acotadas, todas aprobadas. Tras esas verificaciones, el mismo job **escribio los lockfiles y tsconfig probados** mediante commit bot `c01c8c9` en la rama aislada. El SHA exacto de certificacion del run es `e63aa44`; los archivos generados y certificados quedaron guardados en `c01c8c9` sin volver a ejecutar el workflow sobre ese SHA.
- Durante el build aislado se usaron URL/keys Supabase de prueba, claves R2 ficticias y VAPID efimeras generadas por CI. No se consultaron clientes reales, no hubo acceso a cuentas R2, Push, Mercado Pago, Identik o Namirial; no se expusieron secretos reales.
- **NO certificar aun:** despliegue Vercel con estas nuevas versiones, regresion E2E de flujos comerciales bajo Next15, comportamiento real de auth/email/push, ni fusion selectiva QA→main. El hecho de que el build y las pruebas especificas pasen NO equivale a release aprobada.
- **Deuda de pruebas documentada:** `tests/seo-regression.spec.ts` tenia error TS de sintaxis, y `tests/qa/zeptomail-transport.spec.ts` presenta tipado `ProcessEnv` al incluir tests en el tsconfig de la aplicacion. Estos archivos NO fueron editados; se excluyen del typecheck del build de aplicacion y se ejecutan por su runner correspondiente cuando procede. No fingir que estos tests estan certificados por el build.
- **Nuevo riesgo de seguridad encontrado durante la migracion:** `app/api/matches/[id]/approve-guarantee/route.ts` contiene un POST legacy que actualiza `match_guarantee_reviews` utilizando service role sin comprobacion de actor visible en el handler. Requiere clasificacion de usos y cierre/seguridad especifica antes de promover release. La adaptacion de `params` fue solamente de tipo, NO corrige esa autorizacion.
- **Siguiente paso:** revisar diffs y el estado del Preview de la rama aislada; validar seguridad de endpoints legacy y hacer una regresion comercial acotada, sin repetir cobros ni firmas externas. No pasar las ramas aisladas enteras a `main` sin seleccionar los archivos de release. No modificar Supabase sin la revision previa y ejecucion por el propietario.

## Cierre aislado de aprobaciones de garantia legacy — 16/11/2026

**Estado: correccion de seguridad probada en rama aislada, NO integrada en `qa/verlo-e2e` ni `main`, NO promocionada a produccion.** Rama `security/legacy-guarantee-api-closure`; SHA de certificacion `996e042adf8f5d9a3cc823147be4b3e76172a52c`.

- Inspeccion de referencias del repositorio: `match_guarantee_reviews` aparece como escritura en **dos rutas antiguas**, `app/api/matches/approve/route.ts` y `app/api/matches/[id]/approve-guarantee/route.ts`. La primera tambien alteraba `matches` mediante `transition_match_status` y usaba un envio historico de WhatsApp. Ambas aceptaban solicitudes POST sin verificacion de identidad, y empleaban `SUPABASE_SERVICE_ROLE_KEY` para aprobar. No se encontraron llamadas internas a esas URLs en la busqueda de codigo. Esto NO prueba ausencia de clientes externos o links previamente emitidos.
- Se reemplazaron **solo los POST de esas dos rutas** por respuestas `410 LEGACY_ENDPOINT_DISABLED` con `Cache-Control: no-store`, sin inicializar clientes Supabase ni realizar escrituras. No se eliminaron tablas, filas ni policies; la rama aislada hereda la migracion Next 15 ya certificada.
- El flujo actual separado del socio usa `app/api/powermarket/applications/route.ts` con Supabase `auth.getUser`, validacion de usuario activo en `caucion_partner_users` y decision atomica `caucion_record_partner_decision`. Ninguna ruta de PowerMarket, firma de contratos o pagos fue modificada por esta tanda.
- `tests/qa/legacy-guarantee-closure.spec.ts` fija aserciones de codigo: ambos endpoints sin escrituras y con 410; la ruta vigente mantiene autenticacion y decision atomica. Se corrieron tambien `tests/qa/legacy-property-api-closure.spec.ts`.
- [GitHub Actions #43979926490](https://github.com/rentverlo-dotcom/verlo/actions/runs/43979926490): **SUCCESS** en `996e042`, con `npm ci` sobre Next15/React19/Node24 y pruebas acotadas de seguridad aprobadas. Sin envio de notificaciones, nuevos pagos ni firmas a proveedores.
- **Pendiente antes del release:** integrar selectivamente estos cambios, comprobar que los endpoints 410 no sean utilizados por navegacion real, validar Preview del paquete definitivo y respetar la evidencia E2E comercial existente. No se autoriza considerar esto probado end-to-end con PowerMarket por el solo hecho de aprobar estas aserciones estaticas.
- **Datos y ambientes:** ningun SQL de escritura ni alteracion en Supabase, `main` o `qa/verlo-e2e` funcional. La unica modificacion en QA es esta evidencia documental.

## Integracion controlada: PR draft #28 y divergencia QA — 16/11/2026

**Estado: PR abierto como DRAFT, SIN MERGE NI CAMBIO DE LA RAMA QA FUNCIONAL O PRODUCCION.** [PR #28](https://github.com/rentverlo-dotcom/verlo/pull/28): `security/legacy-guarantee-api-closure` → `qa/verlo-e2e`. Su estado inicial: `mergeable=false`; no aprobar hasta revisar divergencia.

- Comparacion exacta al momento del registro: rama de seguridad **48 commits por delante y 5 por detras** de `qa/verlo-e2e` (divergieron). El diff muestra **28 archivos**, incluyendo **5 workflows de diagnostico/seguridad** que no deberian promocionarse ciegamente a `main`; incluye tambien `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `tsconfig.json`, handlers deshabilitados y cambios de compatibilidad Next15/React19.
- QA actual vs `main`: **397 commits adelante y 0 atras**. Hay cambios comerciales requeridos en Identik/mercadopago/PowerMarket/Temporarios, pero tambien rutas y workflows exclusivos de QA. **Prohibido fusionar sin separar** o se arriesga a promover infraestructura de prueba.
- PR #28 es solamente una superficie de revision; **NO se ha incorporado** a QA comercial ni a `main`. No autorizar merge automatico o deploy productivo por el estado de Actions verdes de una rama aislada.
- Dependencias cerradas: Next15 `15.5.29`, React19 `19.3.1`, Node24, lockfiles; CI #43976150025 SUCCESS; API garantías antiguas HTTP410 y CI #43979926490 SUCCESS. Todo esto se obtuvo en rama aislada.
- **Pendientes internos verificables:** reconciliar los cinco commits nuevos QA sin sobrescribirlos; revisar si rutas bloqueadas tienen consumidores externos; validar Preview final y `/guardadas` con dos sesiones reales; probar un conjunto minimo de rutas comerciales en Next15; preparar release selectivo de los cambios de QA sin incluir endpoints `/api/qa/*` ni workflows de prueba.
- **Pendientes externos** (no dar por certificados por los tests actuales): credenciales y validacion real Namirial; resolucion/aprobacion/certificado de PowerMarket; primer correo de ZeptoMail realmente recibido; operativa final Identik produccion y eventuales verificaciones Mercado Pago segun preflight.
- **Criterio para seguir:** cierre de riesgos de seguridad y paquete de release, sin nuevas funcionalidades, sin nuevas pruebas pagas externas, sin tocar Supabase sin SQL y revision previa por el propietario.

## Integracion selectiva de seguridad y Next15 — 16/11/2026 (PR #29)

**Estado: rama de release aislada + PR draft, SIN MERGE A QA NI MAIN, SIN CAMBIOS EN SUPABASE.** Se reemplazo el PR #28 (cerrado sin fusionar) por [PR #29](https://github.com/rentverlo-dotcom/verlo/pull/29).

- Rama creada desde `qa/verlo-e2e` en commit `393e2b19d883b04a10e86026265f12b984c64531`: `release/qa-safe-integration-2026-11-16`. El commit selectivo `ad09532bc9493a0fbeed7cefb1b6de768061c871` incorpora **23 archivos** exactos desde la rama `security/legacy-guarantee-api-closure` sin merge de historias: handlers legacy bloqueados, `/guardadas` protegido por JWT/filtro de actor, compatibilidad Next15, `package.json`, ambos lockfiles y `tsconfig.json`, dos specs Playwright.
- Se excluyeron **cinco workflows de diagnostico** de las ramas aisladas y se preservaron **todos los archivos de QA que no forman parte del paquete**, incluido este registro; no se borraron datos ni archivos comerciales existentes. Se agrego un solo workflow temporal de certificacion `.github/workflows/qa-safe-release-gate.yml` en commit `9eb733a2e6c91a61c87fc82cf6d1fdbfa7fbc383` para revisar este paquete en la nueva rama. No debe promocionarse automaticamente a `main`.
- PR #28 `security/legacy-guarantee-api-closure → qa/verlo-e2e`: **CERRADO, NO MERGEADO** por divergencia (48 commits adelante y 6 atras de QA al verificar). **No usar PR #28** para integrar. PR #29 `release/qa-safe-integration-2026-11-16 → qa/verlo-e2e`: **DRAFT, ABIERTO, NO MERGEADO**.
- [Actions #43984890186](https://github.com/rentverlo-dotcom/verlo/actions/runs/43984890186): **SUCCESS** en commit `9eb733a` de release selectivo: versiones fijadas, `npm ci`, `pnpm --frozen-lockfile`, generacion efimera de VAPID para compilacion offline, **`next build` de produccion exitoso** y tests Playwright especificos sobre endpoints legacy y preservacion de PowerMarket, todos aprobados. Esto no certifica sesiones reales, entrega email, pagos ni firmas.
- Vercel Preview del commit `9eb733a`: al consultar su estado figuraba **pending**, no afirmar despliegue aprobado hasta comprobarlo. PR #29 permanecia **draft y sin merge**.
- Compromisos pendientes: revisar y aprobar compilacion build Next15 en QA base actual, tests de endpoints 410, Preview Vercel y regresion acotada con login (especialmente aislamiento `/guardadas` para dos sesiones). Solo luego plantear fusion a QA, nunca a `main` sin autorizacion y preflight de datos.
- **Mantener alcance congelado:** no sumar features, no repetir pagos/firmas de terceros, preservar la base productiva y no ejecutar SQL de escritura sin que el propietario lo vea previamente.

## Aislamiento automatizado de guardadas — 17/11/2026

**Estado: prueba ejecutada y APROBADA en rama de release aislada, NO integrada en QA ni main.** [Actions #43993031911](https://github.com/rentverlo-dotcom/verlo/actions/runs/43993031911), SHA `3cbe0bc`, **SUCCESS**: build Next15/React19 con Node24 y **9 tests aprobados**, incluidos dos tests nuevos de aislamiento de guardadas. Sin credenciales reales ni cambios Supabase.

- Se creo `tests/qa/guardadas-session-isolation.spec.ts` en la rama `release/qa-safe-integration-2026-11-16` (`c3d24cc`). El test **transpila y ejecuta el GET real** de `app/api/guardadas/route.ts` en un contexto aislado con reemplazo en memoria de los adaptadores Supabase Auth y de lectura en base. Usa dos identidades UUID ficticias y tokens de prueba, no sesiones reales ni cuentas persistidas.
- Comprueba que una solicitud anonima recibe HTTP 401 sin consultar el cliente privilegiado; que un token invalido recibe HTTP 401 sin consultas; que token A solo obtiene la propiedad A, token B solo la B, las consultas llevan `.eq('tenant_id', identidad_validada)`, y se retorna `Cache-Control: no-store`.
- **Alcance real:** se certifico el flujo de autorizacion y filtro a nivel handler mediante un test dinamico aislado, mas fuerte que aserciones estaticas. **NO es un E2E con Supabase QA real ni prueba entrega/validacion criptografica de JWT por servidor de Supabase**: el adaptador `auth.getUser` esta simulado. No declarar acceso real certificado ni prometer que dos usuarios reales fueron creados/probados.
- La restriccion del propietario se respeto: **cero escritura sobre Supabase QA o produccion**, cero creacion de usuarios, cero datos de guardadas adicionales y ningun envio de proveedores. Para una prueba real de Auth+DB se necesitan cuentas de prueba ya provisionadas en QA, sin crear datos sin revision/permiso explicitos.
- Siguiente puerta: verificar Preview del ultimo SHA del PR #29 y decidir si la prueba automatizada a nivel handler cubre el corte MVP o se habilita una prueba independiente de integracion con credenciales QA ya existentes. Mantener PR #29 draft, sin merge a `main`.

## Verificacion final de consumidores legacy — 17/11/2026

**Estado:** control nuevo aprobado en rama aislada `release/qa-safe-integration-2026-11-16`, commit `b1b434320a4952661d4802bd8adf79fd3057f17d`; **sin fusion a QA ni main ni cambios de Supabase**.

- [GitHub Actions #43994592714](https://github.com/rentverlo-dotcom/verlo/actions/runs/43994592714): **SUCCESS** con **10/10 tests** aprobados, instalacion reproducible npm y pnpm, build de produccion Next15 y suite acotada de seguridad.
- Se agrego un test que recorre los archivos versionados bajo `app/`, `components/`, `lib/` y `scripts/` para detectar consumidores internos de las URLs legacy `/api/matches/approve` y `approve-guarantee`, excluyendo los dos handlers obsoletos. **No se encontraron consumidores de esas rutas en codigo de aplicacion versionado**. Esto no certifica ausencia de consumidores externos que puedan conservar URLs anteriores.
- Las pruebas anteriores de `/guardadas` con dos identidades simuladas y bloqueo de llamadas anonimas siguen verdes. **No hubo autenticacion en vivo en Supabase QA** ni se crearon o alteraron cuentas/likes.
- Preview Vercel READY previamente confirmado en `3cbe0bc` (build aislado; no prod). El ultimo commit `b1b4343` tiene Actions SUCCESS, y Vercel se debe comprobar por commit antes de integracion.
- Se mantiene PR #29 **DRAFT**, sin fusion. Siguiente control: comprobar Preview del SHA de test y decidir la integracion QA selectiva siguiendo las barreras de release. No promover a `main` solo por este estado verde.

## Prelaunch: inventario de exclusiones de QA — 17/11/2026

**Accion completada:** documento de corte selectivo [`docs/release/2026-11-17-prelaunch-scope-gate.md`](https://github.com/rentverlo-dotcom/verlo/blob/qa/verlo-e2e/docs/release/2026-11-17-prelaunch-scope-gate.md) agregado en QA, commit `68dc47e`.

- Comparacion `main...qa/verlo-e2e`: **402 commits adelante de main** (sin atras), **147 archivos** de diff. **23 endpoints de pruebas `app/api/qa/*`** y dos workflows de QA presentes. **No fusionar QA integra a produccion.**
- Integracion aislada PR #29 no se fusiono; el workflow de diagnostico de release tampoco se incorpora automaticamente a main.
- La certificacion automatizada más reciente de seguridad: [Actions #43994592714](https://github.com/rentverlo-dotcom/verlo/actions/runs/43994592714) **10/10 passed**, Next15 build SUCCESS. Vercel READY confirmado para versiones anteriores de la rama, **no afirmar Ready del ultimo commit sin inspeccion explicita**.
- Proxima accion: construir paquete comercial de release selectivo, excluyendo utilidades QA por defecto; solo despues verificar migraciones necesarias con SQL mostrado al propietario, y completar proveedores reales.
- Solo evidencia/documentacion cambiada en QA; `main` y Supabase no tocados.

## PowerMarket: preparación de tres casos con contratos — 17/11/2026

- Verificado **solo lectura** en Supabase `VERLO-QA` (ref `anptswspguyotnasoacq`): solicitud DEMO `af0ac065-89d3-4630-8f60-053f5ae13766`, inquilino `1a87a179-9059-441e-bd55-bd5b9d70fee3`, ingreso $2.800.000, alquiler $800.000, expensas $120.000, estado `submitted`, **sin `lead_contracts` y sin `caucion_contract_reviews`**. No se cambió ningún dato.
- Inspeccionados esquemas y restricciones reales de `lead_intake`, `lead_matches`, `lead_contracts`, `caucion_applications`, `caucion_contract_reviews`. Cada contrato requiere `lead_match_id`, tenant y owner relacionados. El trigger `caucion_push_application_trigger` genera eventos/entregas QA al insertar solicitudes.
- SQL **SOLO PROPUESTO Y NO EJECUTADO**: [`docs/qa/powermarket-three-scenarios-draft-2026-11-17.sql`](https://github.com/rentverlo-dotcom/verlo/blob/qa/verlo-e2e/docs/qa/powermarket-three-scenarios-draft-2026-11-17.sql) (commit `220abf5`), crea 2 nuevas solicitudes sintéticas y 3 contratos textuales de QA ligados a matches, conserva la DEMO existente, protege contra dobles inserciones y valida el entorno mediante referencia DEMO. Se ofrece **al propietario para revisión y ejecución manual en Supabase QA**, NUNCA sobre producción. No crear datos de forma automática.
- **IMPORTANTE:** ningún PDF fue publicado ni se puede declarar acceso a contratos probado. Los PDFs requieren subida al bucket privado `tenant-documents` y publicación mediante `caucion_publish_contract_review` usando el flujo `/api/powermarket/contract-reviews/publish`; solo permitido cuando la solicitud pase a `under_review`, `prequalified` o `alternative_offered` de forma legítima. El SQL propuesto no cambia decisiones ni simula aprobación de PowerMarket. Aún falta probar la apertura real por el operador autorizado.
- En la UI, el PDF vigente se obtiene con URL firmada de 60 segundos; puede generarse una nueva. Las versiones `superseded` se bloquean por diseño y su conservación/consulta histórica debe acordarse expresamente si PowerMarket exige ver todas las versiones.
- Se mantiene alcance congelado; no hubo merge a `main`, acciones de proveedores, escrituras Supabase ni impacto en producción.

## PowerMarket: publisher de tres PDFs privados — 17/11/2026

**Estado: solución QA implementada, publicación NO ejecutada y SQL pendiente de ejecutar por el propietario; nada publicado aún.** Commits `5b0a8d5`, `7931312`, `f036144`, `c1e6a7c`, `d345f24`.

- Lectura Supabase VERLO-QA `anptswspguyotnasoacq`: las 3 solicitudes son `submitted`, con 1 contrato `generated` cada una, contenido breve de 407 bytes, 0 `caucion_contract_reviews`; bucket `tenant-documents` existe y es privado. No se consultó/escribió producción.
- **SQL de revisión obligatoria:** [`docs/qa/powermarket-demo-enable-review-2026-11-17.sql`](https://github.com/rentverlo-dotcom/verlo/blob/qa/verlo-e2e/docs/qa/powermarket-demo-enable-review-2026-11-17.sql). Cambia solamente las 3 solicitudes DEMO `submitted` a `under_review` y reemplaza el texto mínimo por documentos contractuales de demostración con varias cláusulas, debidamente identificados como NO FIRMADOS y SIN VALIDEZ COMERCIAL. Exige 3 IDs/e-mails/source exactos, contratos generados y 0 reviews; dentro de transacción con rollback por inconsistencias. **NO EJECUTADO POR EL ASISTENTE.** Efectos secundarios QA esperados: eventos y entregas push de cambio de estado.
- **Publicador QA implementado:** [`app/api/qa/powermarket/demo-pdfs/route.ts`](https://github.com/rentverlo-dotcom/verlo/blob/qa/verlo-e2e/app/api/qa/powermarket/demo-pdfs/route.ts). Requiere ambiente preview/QA exacto + token GitHub OIDC firmado, atado a nombre workflow, rama y SHA desplegado; rechaza cualquier UUID o cuenta fuera de las 3 DEMO. Verifica los 3 contratos antes de escribir, genera PDFs con el generador VERLO, sube a bucket privado sin overwrite, publica via RPC transaccional `caucion_publish_contract_review`, vuelve a descargar y compara hash SHA256 del archivo y registro por caso; tolera reintentos tras interrupciones para el mismo contenido. No simula aprobaciones, documentos de ingresos, pagos ni pólizas.
- Workflow manual bajo demanda [`.github/workflows/powermarket-demo-pdf-qa.yml`](https://github.com/rentverlo-dotcom/verlo/blob/qa/verlo-e2e/.github/workflows/powermarket-demo-pdf-qa.yml) valida QA commit exacto antes de emitir OIDC y ejecutar la publicación. **No ejecutar hasta SQL confirmado**, evita clientes y cron/productivo.
- `middleware.ts` permite la ruta exclusivamente en preview QA (commit `d345f24`); funciones previas se preservan. Validar Vercel READY del SHA final antes del workflow. Mientras tanto, el dashboard mostrará "Todavía no hay contratos vinculados" correctamente.
- **Prueba pendiente de cierre:** verificar 3 revisiones publicadas y 3 PDFs privados SHA verificados por Actions; luego abrir con el operador autorizado o probar descarga con sesión partner, sin afirmar que ya fue validada. Esta preparación no equivale a E2E completado.
- No se tocó `main`, no hubo SQL de escritura ni se ejecutó ninguna operación con proveedores. El alcance comercial sigue congelado.

## PowerMarket: TRES PDFs publicados y verificados — 17/11/2026

**RESULTADO APROBADO EN VERLO-QA**, no en producción. El operador ejecutó SQL exclusivamente en Supabase QA para completar los tres contratos demo y poner sus solicitudes en `under_review`. Después corrigió el `search_path` de las tres funciones `caucion_publish_contract_review`, `caucion_decide_contract_review`, `caucion_confirm_partner_operation` a `public, extensions, pg_temp` (pgcrypto.d igest reside en schema extensions). El asistente validó los valores mediante consultas solo lectura; no ejecutó SQL de escritura.

- [GitHub Actions #44095262499](https://github.com/rentverlo-dotcom/verlo/actions/runs/44095262499), segundo intento de job `publish-and-verify`: **SUCCESS**; exigió correspondencia QA Preview exacta y token GitHub OIDC, publicó tres PDFs privados con el generador VERLO, volvió a descargarlos y validó SHA256 de bytes y de registros.
- La **primera ejecución del mismo workflow** falló por `PUBLICATION_FAILED` en la primera solicitud (un archivo se había subido al bucket antes del fallo RPC). Se confirmó que el handler soportaba reintento del mismo contenido sin overwrite. La corrección fue en Supabase QA, no en producción.
- Verificación SQL **solo lectura tras la ejecución aprobada**: tres registros de `caucion_contract_reviews`, todos `version=1`, `status=pending`, con claves privadas `powermarket/contracts/{application}/{contract}/v1.pdf`. Identificadores de revisión: demo inicial `f51b5bf2-1b8f-4c03-8a89-9b006be2c8e9`; ingresos bajos `1142632c-d061-40b8-bc5f-92c5de053a7d`; monotributista `7adfd4d1-bd9b-41a8-85b3-9d560ea052c2`. No hubo cambio de estado a aprobado, cobro ni emisión de póliza.
- **Pendiente de prueba**: que el usuario partner con sesión real pueda cargar las 3 fichas, pulsar `Consultar contratos pendientes` y abrir sus PDF desde la ruta privada firmada. No afirmar prueba UI/sesión final completada hasta observar esa evidencia.
- `qa/verlo-e2e` fue la única rama funcional modificada para el publisher. `main` y Supabase producción permanecen sin cambios.

## Poder contractual de PowerMarket removido: gate de caucion — 17/11/2026

**Usuario confirmó alcance:** en contratos con caución PowerMarket solamente evalúa la caución, NO aprueba contenido contractual ni exige revisión contractual para firma/póliza; el PDF queda disponible para consulta. En contratos sin caución se conserva flujo habitual.

**Cambios implementados solo en `qa/verlo-e2e`**:
- `lib/powermarket/signing-approval.ts` commit `d5165c7`: deja de consultar `caucion_contract_reviews`; acepta cauciones `prequalified` o `alternative_offered` vigentes y sin ambigüedad; bloquea estados pendientes, rechazados y vencidos; sin caución retorna `no_caucion`.
- `app/api/powermarket/policies/route.ts` commit `456fde1`: crear/avanzar póliza requiere caución aprobada, contrato asociado al mismo inquilino y cotización vigente; elimina exigencia `approval.reviewId`.
- `app/api/powermarket/policy-certificate/route.ts` commit `e1fb38e`: no exige revisión aprobada del PDF; conserva guardas de operador, estado `payment_confirmed`, relación caución/contrato y bucket privado.
- `app/api/powermarket/contract-reviews/route.ts` commit `cfccb43`: GET de consulta intacto; PATCH que aprobaba/sugería cambios pasa a `410 CONTRACT_REVIEW_DECISIONS_DISABLED`. Botones ya eliminados de UI PowerMarket en `461ac4d`.
- `tests/qa/powermarket-no-contract-authorization.spec.ts` `e4d6b45` y gate Actions [#44137707281](https://github.com/rentverlo-dotcom/verlo/actions/runs/44137707281) **SUCCESS** (sin servicios externos ni mutaciones de DB). CI commit `84a6f10`.

**BLOQUEO PENDIENTE DE SQL QA:** la función real `public.caucion_confirm_partner_operation(uuid,uuid)` (verificada por lectura `pg_get_functiondef` en Supabase VERLO-QA) todavía consulta `caucion_contract_reviews` y exige `v_review.status='approved'`, de modo que la confirmación de operación de caución permanecerá bloqueada mientras no se reemplace esta función de forma atómica por una versión sin veto contractual. **EL ASISTENTE NO EJECUTÓ SQL DE ESCRITURA.** El SQL exacto debe mostrarse al propietario para que lo aplique en VERLO-QA, verificar con `pg_get_functiondef` luego de aplicarlo, y solo posteriormente migrar de modo controlado a producción. **NO declarar circuito E2E de pago/caución confirmado hasta entonces.**

**Compatibilidad:** no se alteraron los PDFs existentes ni el generador de contratos. La función `checkPowerMarketSigningApproval` solo tenía como consumidores de código identificados las rutas de pólizas/certificado; la certificación directa del endpoint del proveedor de firma no se ha realizado en esta tanda. No se tocó `main` ni Supabase producción.

## Cierre operativo
- **Cierre funcional QA confirmado en Actions #280**. No repetir la suite sintetica por defecto.
- Prioridad siguiente: certificacion real y controlada de entrega Email + Push, auditoria de dependencia Next/Node y plan de migraciones sin tocar datos productivos.
- La lectura de enlaces de Identik ya tiene evidencia real de dos URLs; no volver a exigirle el mismo caso salvo cambio relevante o regresion final.
- Antes de liberar: revision de compatibilidad de Supabase (sin overwrite), actualizacion segura de Next.js/Node si sigue pendiente, prueba de permisos de descarga por ambos actores, notificaciones y pagos reales controlados, y E2E Namirial.
- No hay merge autorizado a `main` ni aprobacion para activar biometria sin Namirial.

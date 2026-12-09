# Paid media — VERLO CONTROL

Fuente de verdad: Supabase y consultas GET de Meta Insights. No se crean eventos al abrir el panel.
Período cerrado de 7/30/90 días, Argentina UTC-3. Los costos son indicadores de período con atribución exacta por campaña; no equivalen a CAC de cohorte madura. No se infiere reparto de campañas mixtas.
- Captación: lead_intake.created_at; rol tenant/owner; meta_campaign_id.
- Ficha de propietario: lead_matches.owner_completed_at, deduplicado por propietario; no acredita publicación pública.
- Match: lead_matches.created_at; aceptación bilateral: ready_to_connect_at; decisión posvisita: tenant_post_visit_decided_at / owner_post_visit_decided_at (no acredita asistencia física).
- Contrato vendido: lead_payments.status=approved + approved_at, deduplicado por contrato; monto por provider_payment_id, ARS. Contrato firmado: signatura_contract_signings.status=completed.
- Identidad: signatura_tenant_identity_bindings.verification_status=verified. Costos mínimos estimados: $460000/300 créditos, verificaciones registradas + 2 o 3 firmantes observados.
- Caución: caucion_applications.submitted_at, caucion_quotes.created_at, caucion_policies.payment_confirmed_at e issued_at. Confirmación no equivale a emisión ni a comisión cobrada.
- Prima neta y comisión: 50% de prima neta según acuerdo informado. No usar prima cotizada como neta. ROI no disponible sin prima neta, liquidación, fees MP, créditos efectivamente facturados y exclusión de pruebas.
- CAPI Lead existente queda intacto. Purchase no se emite todavía: validar atribución/consentimiento y contexto original del comprador, deduplicación y pago real; no transmitir datos de identidad, garantías, pólizas ni información financiera sensible. No cambiar campañas.
- PostHog ya registra verlo_traditional_payment_approved, verlo_temporary_fee_approved y verlo_caucion_partner_payment_confirmed. El panel no duplica esos eventos.

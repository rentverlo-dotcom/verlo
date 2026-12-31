import { type ClosingMatchRow, DIRECT_MATCH_SELECT, closingOpened, closingStarted } from "@/lib/direct-contact/flow"
import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  supabaseAdmin,
} from "@/lib/supabase/admin"
import { checkPowerMarketSigningApproval } from "@/lib/powermarket/signing-approval"
import { CONTRACT_FEE_ARS, getVerloContractPricing } from "@/lib/payments/caucion-contract-discount"

export const runtime =
  "nodejs"

export const dynamic =
  "force-dynamic"

const VERLO_FEE_ARS = CONTRACT_FEE_ARS

function clean(
  value: unknown
) {
  return String(
    value || ""
  ).trim()
}

export async function POST(
  request: NextRequest
) {
  try {
    const accessToken =
      process.env
        .MERCADOPAGO_ACCESS_TOKEN

    if (
      !accessToken
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Mercado Pago no está configurado.",
        },
        {
          status: 500,
        }
      )
    }

    const body =
      await request
        .json()
        .catch(
          () => ({})
        )

    const token =
      clean(
        body?.token
      )

    if (
      !token
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Falta el acceso al contrato.",
        },
        {
          status: 400,
        }
      )
    }

    const {
      data:
        closingToken,

      error:
        closingTokenError,
    } =
      await supabaseAdmin
        .from(
          "lead_contract_access_tokens"
        )
        .select(`
          contract_id,
          lead_id,
          role,
          expires_at,
          revoked_at
        `)
        .eq(
          "token",
          token
        )
        .maybeSingle()

    if (
      closingTokenError ||
      !closingToken
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Acceso inválido.",
        },
        {
          status: 404,
        }
      )
    }

    if (
      closingToken.role !==
      "tenant"
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "El propietario no paga en Verlo.",
        },
        {
          status: 403,
        }
      )
    }

    if (
      closingToken
        .revoked_at
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Este acceso ya no está activo.",
        },
        {
          status: 403,
        }
      )
    }

    if (
      closingToken
        .expires_at &&
      new Date(
        closingToken
          .expires_at
      ).getTime() <
        Date.now()
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Este acceso venció.",
        },
        {
          status: 403,
        }
      )
    }

    const {
      data:
        contract,

      error:
        contractError,
    } =
      await supabaseAdmin
        .from(
          "lead_contracts"
        )
        .select(`
          id,
          lead_match_id,
          tenant_lead_id,
          status,
          content
        `)
        .eq(
          "id",
          closingToken
            .contract_id
        )
        .maybeSingle()

    if (
      contractError ||
      !contract
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Contrato no encontrado.",
        },
        {
          status: 404,
        }
      )
    }

    if (
      contract
        .tenant_lead_id !==
      closingToken
        .lead_id
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Este acceso no corresponde al inquilino del contrato.",
        },
        {
          status: 403,
        }
      )
    }

    if (
      !contract.content ||
      (
        contract.status !==
          "generated" &&
        contract.status !==
          "agreed"
      )
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "El contrato todavía no está listo para pagar.",
        },
        {
          status: 409,
        }
      )
    }

    const {
      data:
        match,

      error:
        matchError,
    } =
      await supabaseAdmin
        .from(
          "lead_matches"
        )
        .select<string, ClosingMatchRow>(`
          id${DIRECT_MATCH_SELECT},
          tenant_lead_id,
          tenant_paid_at,
          tenant_post_visit_decision,
          owner_post_visit_decision
        `)
        .eq(
          "id",
          contract
            .lead_match_id
        )
        .maybeSingle()

    if (
      matchError ||
      !match
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Match no encontrado.",
        },
        {
          status: 404,
        }
      )
    }

    if (
      match
        .tenant_lead_id !==
      contract
        .tenant_lead_id
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "El contrato y el match no corresponden.",
        },
        {
          status: 409,
        }
      )
    }

    if (
      match
        .tenant_paid_at
    ) {
      return NextResponse.json({
        ok: true,
        already_paid:
          true,
      })
    }

    if (
      !closingStarted(match)
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Las dos partes deben confirmar después de la visita antes del pago.",
        },
        {
          status: 409,
        }
      )
    }

    // PowerMarket FIRST: never create or reopen Mercado Pago checkout for a
    // caucion contract until this exact version is explicitly approved.
    const partnerApproval = await checkPowerMarketSigningApproval(supabaseAdmin, {
      contractId: contract.id,
      tenantLeadId: contract.tenant_lead_id,
      contractContent: contract.content,
    })
    if (!partnerApproval.allowed) return NextResponse.json({
      ok: false, error: "Estamos esperando la aprobación de PowerMarket. No tenés que pagar todavía. Te avisaremos por email y notificaciones cuando esté habilitado el pago con tu bonificación del 50 %.",
      reason: partnerApproval.reason,
    }, { status: 409 })

    // Verify the exact contract/tenant relationship before calculating a discount.
    // A DB lookup failure stops checkout rather than potentially overcharging.
    const pricing = await getVerloContractPricing(supabaseAdmin, contract.id, contract.tenant_lead_id, partnerApproval.reason === "operation_approved")

    // =========================================================
    // SALDO A FAVOR
    //
    // Un pago aprobado y todavía no consumido pertenece al
    // inquilino, no al intento de contrato. Si existe, lo
    // aplicamos a este match y NO volvemos a cobrar.
    // =========================================================

    const {
      data:
        availableCredit,

      error:
        availableCreditError,
    } =
      await supabaseAdmin
        .from(
          "lead_payments"
        )
        .select(`
          id,
          approved_at,
          amount,
          currency
        `)
        .eq(
          "tenant_lead_id",
          contract
            .tenant_lead_id
        )
        .eq(
          "status",
          "approved"
        )
        .is(
          "consumed_at",
          null
        )
        .order(
          "approved_at",
          {
            ascending:
              true,
            nullsFirst:
              false,
          }
        )
        .limit(
          1
        )
        .maybeSingle()

    if (
      availableCreditError
    ) {
      throw availableCreditError
    }

    if (
      availableCredit
    ) {
      const creditAmount =
        Number(
          availableCredit
            .amount
        )

      if (
        creditAmount ===
          VERLO_FEE_ARS &&
        availableCredit
          .currency ===
          "ARS"
      ) {
        const paidAt =
          availableCredit
            .approved_at ||
          new Date()
            .toISOString()

        const {
          error:
            applyCreditError,
        } =
          await supabaseAdmin
            .from(
              "lead_matches"
            )
            .update({
              tenant_paid_at:
                paidAt,
            })
            .eq(
              "id",
              match.id
            )
            .eq(
              "tenant_lead_id",
              contract
                .tenant_lead_id
            )

        if (
          applyCreditError
        ) {
          throw applyCreditError
        }

        return NextResponse.json({
          ok: true,
          already_paid:
            true,
          credit_applied:
            true,
          credit_payment_id:
            availableCredit.id,
          amount:
            VERLO_FEE_ARS,
          currency:
            "ARS",
        })
      }
    }

    const {
      data:
        tenant,

      error:
        tenantError,
    } =
      await supabaseAdmin
        .from(
          "lead_intake"
        )
        .select(
          "email, full_name"
        )
        .eq(
          "id",
          contract
            .tenant_lead_id
        )
        .maybeSingle()

    if (
      tenantError
    ) {
      throw tenantError
    }

    // Reopen an existing pending Checkout Pro preference instead of making
    // another billable checkout attempt if the user taps Pay again.
    // A missing URL is NOT evidence that the previous attempt was unpaid.
    const { data: pendingAttempts, error: pendingError } = await supabaseAdmin
      .from("lead_payments")
      .select("id,provider_preference_id,raw_payload,created_at")
      .eq("lead_contract_id", contract.id)
      .eq("tenant_lead_id", contract.tenant_lead_id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(10)
    if (pendingError) throw pendingError
    if (pendingAttempts?.length) {
      const existing = pendingAttempts.find(item => item.provider_preference_id &&
        (item.raw_payload?.init_point || item.raw_payload?.sandbox_init_point))
      if (existing) {
        // Never reuse an old full-price preference after a newly granted discount.
        const oldAmount = Number(existing.raw_payload?.items?.[0]?.unit_price ?? 0)
        if (oldAmount !== pricing.amount) {
          // The old checkout was created before PowerMarket's approval.
          // Change that SAME preference to the authorized discounted amount;
          // never create a second preference/payment attempt.
          const changed = await fetch(
            "https://api.mercadopago.com/checkout/preferences/" +
              encodeURIComponent(existing.provider_preference_id), {
              method:"PUT",
              headers:{Authorization:`Bearer ${accessToken}`,"Content-Type":"application/json"},
              body:JSON.stringify({
                items:[{
                  id:"verlo-contract-fee",
                  title:"Verlo · Gestión de contrato",
                  quantity:1,currency_id:"ARS",unit_price:pricing.amount,
                }],
              }),
              cache:"no-store",
            },
          )
          const newPreference=await changed.json().catch(()=>null)
          if(!changed.ok || newPreference?.id !== existing.provider_preference_id ||
             Number(newPreference?.items?.[0]?.unit_price) !== pricing.amount)
            return NextResponse.json({
              ok:false,
              error:"No pudimos actualizar de forma segura el importe de Mercado Pago. No vuelvas a pagar desde el enlace anterior.",
              reason:"stale_payment_preference",
            },{status:409})
          const {data:priceUpdated,error:updateError}=await supabaseAdmin
            .from("lead_payments")
            .update({amount:pricing.amount,raw_payload:newPreference,
              updated_at:new Date().toISOString()})
            .eq("id",existing.id).eq("status","pending")
            .eq("lead_contract_id",contract.id)
            .select("id").maybeSingle()
          if(updateError||!priceUpdated)
            return NextResponse.json({
              ok:false,error:"El nuevo importe de la operación necesita una verificación. No repitas el pago.",
            },{status:409})
          existing.raw_payload=newPreference
        }
        const sandbox = accessToken.startsWith("TEST-")
        const initPoint = sandbox
          ? (existing.raw_payload.sandbox_init_point || existing.raw_payload.init_point)
          : existing.raw_payload.init_point
        if (initPoint) {
          return NextResponse.json({
            ok: true, already_paid: false, reused_pending: true,
            amount: pricing.amount, currency: "ARS",
            payment_id: existing.id,
            preference_id: existing.provider_preference_id,
            init_point: initPoint, sandbox,
          })
        }
      }
      return NextResponse.json({
        ok: false,
        error: "Ya existe un intento de pago en proceso. Revisá su estado antes de iniciar otro cobro.",
      }, { status: 409 })
    }

    const {
      data:
        paymentRow,

      error:
        paymentInsertError,
    } =
      await supabaseAdmin
        .from(
          "lead_payments"
        )
        .insert({
          lead_contract_id:
            contract.id,

          lead_match_id:
            match.id,

          tenant_lead_id:
            contract
              .tenant_lead_id,

          provider:
            "mercadopago",

          amount:
            pricing.amount,

          currency:
            "ARS",

          status:
            "pending",
        })
        .select(
          "id"
        )
        .single()

    if (
      paymentInsertError ||
      !paymentRow
    ) {
      throw (
        paymentInsertError ||
        new Error(
          "No se pudo crear el intento de pago."
        )
      )
    }

    const siteUrl =
      (
        process.env
          .SITE_URL ||
        process.env
          .NEXT_PUBLIC_BASE_URL ||
        "https://verlo.lat"
      ).replace(
        /\/$/,
        ""
      )

    const returnBase =
      `${siteUrl}/cierre/${encodeURIComponent(
        token
      )}`

    const preferenceResponse =
      await fetch(
        "https://api.mercadopago.com/checkout/preferences",
        {
          method:
            "POST",

          headers: {
            Authorization:
              `Bearer ${accessToken}`,

            "Content-Type":
              "application/json",

            "X-Idempotency-Key":
              paymentRow.id,
          },

          body:
            JSON.stringify({
              items: [
                {
                  id:
                    "verlo-contract-fee",

                  title:
                    "Verlo · Gestión de contrato",

                  description:
                    "Pago único del inquilino por el proceso de cierre y contrato en Verlo.",

                  quantity:
                    1,

                  unit_price:
                    pricing.amount,

                  currency_id:
                    "ARS",
                },
              ],

              payer:
                tenant?.email
                  ? {
                      email:
                        tenant.email,
                    }
                  : undefined,

              external_reference:
                paymentRow.id,

              metadata: {
                discount_code: pricing.discount_percent === 50 ? "powermarket_caucion_50" : "none",
                caucion_policy_id: pricing.caucion_policy_id || "",
                original_amount_ars: pricing.original_amount,
                verlo_payment_id:
                  paymentRow.id,

                lead_contract_id:
                  contract.id,

                lead_match_id:
                  match.id,

                tenant_lead_id:
                  contract
                    .tenant_lead_id,
              },

              back_urls: {
                success:
                  `${returnBase}?payment=approved`,

                pending:
                  `${returnBase}?payment=pending`,

                failure:
                  `${returnBase}?payment=failure`,
              },

              auto_return:
                "approved",

              // Checkout Pro must notify our verified server-to-server endpoint.
              // The browser return alone is never payment confirmation.
              notification_url: `${siteUrl}/api/webhooks/mercadopago`,

              statement_descriptor:
                "VERLO",
            }),

          cache:
            "no-store",
        }
      )

    const preference =
      await preferenceResponse
        .json()
        .catch(
          () => null
        )

    if (
      !preferenceResponse.ok ||
      !preference?.id
    ) {
      await supabaseAdmin
        .from(
          "lead_payments"
        )
        .update({
          status:
            "preference_error",

          raw_payload:
            preference,

          updated_at:
            new Date()
              .toISOString(),
        })
        .eq(
          "id",
          paymentRow.id
        )

      return NextResponse.json(
        {
          ok: false,
          error:
            preference
              ?.message ||
            "Mercado Pago no pudo iniciar el pago.",
        },
        {
          status: 502,
        }
      )
    }

    const {
      error:
        preferenceSaveError,
    } =
      await supabaseAdmin
        .from(
          "lead_payments"
        )
        .update({
          provider_preference_id:
            preference.id,

          raw_payload:
            preference,

          updated_at:
            new Date()
              .toISOString(),
        })
        .eq(
          "id",
          paymentRow.id
        )

    if (
      preferenceSaveError
    ) {
      throw preferenceSaveError
    }

    const sandbox =
      accessToken
        .startsWith(
          "TEST-"
        )

    const initPoint =
      sandbox
        ? (
            preference
              .sandbox_init_point ||
            preference
              .init_point
          )
        : preference
            .init_point

    if (
      !initPoint
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Mercado Pago no devolvió una URL de pago.",
        },
        {
          status: 502,
        }
      )
    }

    return NextResponse.json({
      ok: true,

      already_paid:
        false,

      amount:
        pricing.amount,

      currency:
        "ARS",

      amount_before_discount: pricing.original_amount,
      discount_ars: pricing.discount_ars,
      discount_percent: pricing.discount_percent,

      payment_id:
        paymentRow.id,

      preference_id:
        preference.id,

      init_point:
        initPoint,

      sandbox,
    })
  } catch (
    error
  ) {
    console.error(
      "mercadopago create payment error:",
      error
    )

    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof
          Error
            ? error.message
            : "No se pudo iniciar el pago.",
      },
      {
        status: 500,
      }
    )
  }
}

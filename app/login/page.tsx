"use client"

import {
  useEffect,
  useState,
} from "react"

import {
  useRouter,
} from "next/navigation"

import {
  supabase,
} from "@/lib/supabase/client"

import VerloBrand from "@/components/VerloBrand"
import { isPowerMarketPartnerEmail, isPowerMarketPartnerIdentity } from "@/lib/powermarket/login-destination"
import { commercialLoginDestination, requestedCommercialLogin } from "@/lib/admin/commercial-login-destination"

const POST_LOGIN_NEXT_KEY =
  "verlo_post_login_next"

function storedLoginNext() {
  try { return window.localStorage.getItem(POST_LOGIN_NEXT_KEY) } catch { return null }
}
function clearLoginNext() {
  try { window.localStorage.removeItem(POST_LOGIN_NEXT_KEY) } catch { /* optional browser storage */ }
}
function saveLoginNext(next: string) {
  try { window.localStorage.setItem(POST_LOGIN_NEXT_KEY, next) } catch { /* optional browser storage */ }
}

function safeNext(
  value: string | null
) {
  if (!value) {
    return "/mi-verlo"
  }

  if (
    !value.startsWith("/") ||
    value.startsWith("//")
  ) {
    return "/mi-verlo"
  }

  return value
}

const styles = `
  .login-page {
    --pink: #f2a8a9;
    --pink-dark: #c37986;
    --black: #050002;
    --soft: #f2ebec;
    --cream: #efefea;
    --blue: #74bedc;
    --yellow: #e7c776;

    min-height: 100vh;

    display: grid;
    place-items: center;

    padding:
      110px 20px 60px;

    background:
      radial-gradient(
        circle at 15% 18%,
        rgba(242, 168, 169, 0.5),
        transparent 28%
      ),
      radial-gradient(
        circle at 82% 26%,
        rgba(231, 199, 118, 0.26),
        transparent 24%
      ),
      radial-gradient(
        circle at 80% 84%,
        rgba(116, 190, 220, 0.2),
        transparent 28%
      ),
      var(--soft);

    color:
      var(--black);

    font-family:
      Inter,
      system-ui,
      -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      sans-serif;
  }

  .login-page * {
    box-sizing:
      border-box;
  }

  .login-card {
    width:
      min(
        100%,
        560px
      );

    border-radius:
      42px;

    padding:
      42px;

    background:
      rgba(
        255,
        255,
        255,
        0.74
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    box-shadow:
      0 28px 80px
      rgba(
        5,
        0,
        2,
        0.08
      );

    backdrop-filter:
      blur(18px);
  }

  .eyebrow {
    width:
      fit-content;

    display:
      inline-flex;

    align-items:
      center;

    gap:
      8px;

    margin-top:
      34px;

    padding:
      8px 12px;

    border-radius:
      999px;

    background:
      rgba(
        255,
        255,
        255,
        0.7
      );

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.08
      );

    color:
      rgba(
        5,
        0,
        2,
        0.64
      );

    font-size:
      13px;

    font-weight:
      900;
  }

  .dot {
    width:
      8px;

    height:
      8px;

    border-radius:
      999px;

    background:
      var(--pink-dark);

    box-shadow:
      0 0 0 5px
      rgba(
        195,
        121,
        134,
        0.14
      );
  }

  .login-title {
    margin:
      24px 0 0;

    font-size:
      clamp(
        52px,
        7vw,
        82px
      );

    line-height:
      0.9;

    letter-spacing:
      -0.085em;

    font-weight:
      950;
  }

  .login-title em {
    font-family:
      Georgia,
      "Times New Roman",
      serif;

    font-style:
      italic;

    font-weight:
      400;
  }

  .login-copy {
    margin:
      18px 0 0;

    color:
      rgba(
        5,
        0,
        2,
        0.64
      );

    line-height:
      1.5;

    font-size:
      17px;
  }

  .form {
    margin-top:
      32px;

    display:
      grid;

    gap:
      18px;
  }

  .field {
    display:
      grid;

    gap:
      8px;
  }

  .field label {
    padding-left:
      4px;

    font-size:
      13px;

    font-weight:
      950;

    color:
      rgba(
        5,
        0,
        2,
        0.72
      );
  }

  .input {
    width:
      100%;

    min-height:
      58px;

    padding:
      0 18px;

    border:
      1px solid
      rgba(
        5,
        0,
        2,
        0.12
      );

    border-radius:
      20px;

    background:
      rgba(
        255,
        255,
        255,
        0.88
      );

    color:
      var(--black);

    font-family:
      inherit;

    font-size:
      16px;

    outline:
      none;
  }

  .input:focus {
    border-color:
      var(--pink-dark);

    box-shadow:
      0 0 0 5px
      rgba(
        195,
        121,
        134,
        0.12
      );

    background:
      white;
  }

  .submit {
    min-height:
      58px;

    padding:
      0 24px;

    border-radius:
      999px;

    border:
      1px solid
      var(--black);

    background:
      var(--black);

    color:
      white;

    font-family:
      inherit;

    font-size:
      16px;

    font-weight:
      950;

    cursor:
      pointer;

    box-shadow:
      0 18px 45px
      rgba(
        5,
        0,
        2,
        0.18
      );
  }

  .submit:disabled {
    opacity:
      0.55;

    cursor:
      default;
  }

  .error,
  .info {
    margin:
      0;

    padding:
      14px 16px;

    border-radius:
      18px;

    font-size:
      14px;

    font-weight:
      800;

    line-height:
      1.45;
  }

  .error {
    background:
      rgba(
        195,
        121,
        134,
        0.14
      );

    color:
      #7f2435;
  }

  .info {
    background:
      rgba(
        116,
        190,
        220,
        0.16
      );

    color:
      #255a6d;
  }

  .help {
    margin:
      4px 0 0;

    color:
      rgba(
        5,
        0,
        2,
        0.46
      );

    font-size:
      13px;

    line-height:
      1.45;
  }

  @media (
    max-width: 560px
  ) {
    .login-page {
      padding:
        82px 16px 40px;
    }

    .login-card {
      padding:
        28px;

      border-radius:
        32px;
    }
  }
`

export default function LoginPage() {
  const router =
    useRouter()

  const [
    email,
    setEmail,
  ] =
    useState("")

  const [
    loading,
    setLoading,
  ] =
    useState(false)

  const [
    error,
    setError,
  ] =
    useState<string | null>(
      null
    )

  const [
    info,
    setInfo,
  ] =
    useState<string | null>(
      null
    )

  useEffect(
    () => {
      function getNext() {
        const params =
          new URLSearchParams(
            window.location.search
          )

        return safeNext(
          params.get(
            "next"
          ) ||
            storedLoginNext()
        )
      }

      let cancelled = false
      let checking = false
      async function redirectIfLoggedIn() {
        if (cancelled || checking) return
        checking = true
        try {
          const { data } = await supabase.auth.getSession()
          if (!data.session || cancelled) return
          const verified = await supabase.auth.getUser()
          if (cancelled || verified.error || !verified.data.user) return
          const next = isPowerMarketPartnerIdentity(verified.data.user) ? "/powermarket" : getNext()
          clearLoginNext()
          router.replace(requestedCommercialLogin(next)
            ? commercialLoginDestination(verified.data.user, next) ?? "/mi-verlo"
            : next)
        } catch {
          // A cached session is not proof of a valid login. Keep the form usable.
        } finally {
          checking = false
        }
      }

      void redirectIfLoggedIn()

      const { data: { subscription } } = supabase.auth.onAuthStateChange(
        (_event, session) => {
          // Defer auth calls outside the SDK's auth-state callback lock.
          if (session) window.setTimeout(() => { void redirectIfLoggedIn() }, 0)
        }
      )

      return () => {
        cancelled = true
        subscription.unsubscribe()
      }
    },
    [
      router,
    ]
  )

  async function sendMagicLink(
    event:
      React.FormEvent
  ) {
    event.preventDefault()

    setLoading(
      true
    )

    setError(
      null
    )

    setInfo(
      null
    )

    try {
      const params =
        new URLSearchParams(
          window.location.search
        )

      const next =
        safeNext(
          params.get(
            "next"
          )
        )

      saveLoginNext(next)

      const partnerAccess = isPowerMarketPartnerEmail(email)
      const response = await fetch(partnerAccess ? "/api/powermarket/access" : "/api/auth/request-registered-access", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({email: email.trim().toLowerCase()}),
      })

      const payload = await response.json().catch(() => ({}))

      if (!response.ok || (partnerAccess ? payload.sent !== true : payload.ok !== true)) {
        const failure = new Error(payload.error || "No pudimos enviar el acceso") as Error & {status?: number}
        failure.status = response.status
        throw failure
      }

      setInfo(
        partnerAccess
          ? "Enviamos un acceso nuevo al panel PowerMarket. Abrí únicamente el último correo recibido."
          : "Solicitamos el envío a tu email. Abrí únicamente el último correo recibido. Si no aparece, revisá Spam y esperá unos minutos antes de solicitar otro."
      )
    } catch (
      error
    ) {
      console.error(
        "login error:",
        error
      )

      const authError = error as { status?: number; code?: string; message?: string } | null
      const limited = authError?.status === 429 ||
        authError?.code === "over_email_send_rate_limit" ||
        authError?.code === "over_request_rate_limit"
      setError(
        limited
          ? "Alcanzamos el límite temporal de correos. No solicites más enlaces por ahora."
          : "No pudimos enviar el acceso. Revisá tu email o intentá nuevamente más tarde."
      )
    } finally {
      setLoading(
        false
      )
    }
  }

  return (
    <>
      <style>
        {styles}
      </style>

      <main className="login-page">
        <section className="login-card">
          <VerloBrand
            width={104}
          />

          <div className="eyebrow">
            <span className="dot" />

            Acceso seguro
          </div>

          <h1 className="login-title">
            Entrá a{" "}
            <em>
              Mi Verlo.
            </em>
          </h1>

          <p className="login-copy">
            Ingresá con tu email. Si ya cargaste una búsqueda o propiedad, usá esa misma dirección. Si es tu primera vez, confirmá tu email para crear un acceso básico y empezar.
          </p>

          <form
            className="form"
            onSubmit={
              sendMagicLink
            }
          >
            <div className="field">
              <label
                htmlFor="email"
              >
                Email
              </label>

              <input
                id="email"
                className="input"
                type="email"
                autoComplete="email"
                placeholder="tu@email.com"
                value={
                  email
                }
                onChange={
                  event =>
                    setEmail(
                      event
                        .target
                        .value
                    )
                }
                required
              />
            </div>

            {error && (
              <p className="error">
                {error}
              </p>
            )}

            {info && (
              <p className="info">
                {info}
              </p>
            )}

            <button
              className="submit"
              type="submit"
              disabled={
                loading
              }
            >
              {loading
                ? "ENVIANDO ACCESO..."
                : "ENVIAR ENLACE DE ACCESO"}
            </button>

            <p className="help">
              No necesitás contraseña. Solicitar el acceso no crea una búsqueda, publicación ni contrato.
            </p>

            <div
              style={{
                marginTop: "8px",
                paddingTop: "18px",
                borderTop: "1px solid rgba(5,0,2,.08)",
                textAlign: "center",
              }}
            >
              <p
                style={{
                  margin: 0,
                  fontSize: "14px",
                  lineHeight: 1.5,
                  fontWeight: 800,
                  color: "rgba(5,0,2,.58)",
                }}
              >
                ¿Todavía no cargaste una búsqueda o una propiedad?
              </p>

              <a
                href="/#sumate"
                style={{
                  display: "inline-flex",
                  marginTop: "12px",
                  fontWeight: 950,
                  color: "#050002",
                  textDecoration: "underline",
                }}
              >
                Empezar en Verlo
              </a>
            </div>
          </form>
        </section>
      </main>
    </>
  )
}

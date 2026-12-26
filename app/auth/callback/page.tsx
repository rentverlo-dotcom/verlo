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
import { isPowerMarketPartnerIdentity } from "@/lib/powermarket/login-destination"
import { commercialLoginDestination } from "@/lib/admin/commercial-login-destination"

const styles = `
  .auth-root {
    --pink: #f2a8a9;
    --black: #050002;
    --soft: #f2ebec;

    min-height: 100vh;
    background: var(--soft);
    color: var(--black);

    font-family:
      Inter,
      system-ui,
      -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      sans-serif;

    display: grid;
    place-items: center;
    padding: 24px;
  }

  .auth-card {
    width: min(680px, 100%);
    border-radius: 42px;
    padding: 44px;

    background:
      rgba(255, 255, 255, 0.76);

    border:
      1px solid
      rgba(5, 0, 2, 0.08);

    box-shadow:
      0 28px 80px
      rgba(5, 0, 2, 0.08);

    text-align: center;
  }

  .auth-card h1 {
    margin: 28px 0 0;

    font-size:
      clamp(42px, 6vw, 76px);

    line-height: 0.95;
    letter-spacing: -0.075em;
    font-weight: 950;
  }

  .auth-card p {
    margin:
      20px auto 0;

    max-width:
      520px;

    font-size:
      18px;

    line-height:
      1.5;

    color:
      rgba(5, 0, 2, 0.68);
  }

  .auth-button {
    margin-top: 30px;

    min-height: 58px;

    padding:
      0 26px;

    border-radius:
      999px;

    border:
      1px solid
      rgba(5, 0, 2, 0.12);

    background:
      var(--black);

    color:
      white;

    font-size:
      16px;

    font-weight:
      950;

    cursor:
      pointer;

    text-decoration:
      none;

    display:
      inline-flex;

    align-items:
      center;

    justify-content:
      center;

    box-shadow:
      0 18px 45px
      rgba(5, 0, 2, 0.18);
  }
`

type Status =
  | "loading"
  | "linking"
  | "ok"
  | "error"

async function wait(
  milliseconds: number
) {
  return new Promise(
    resolve =>
      setTimeout(
        resolve,
        milliseconds
      )
  )
}

// Only permit returning to the existing authorized partner panel.
function verifiedLoginDestination() {
  const key = "verlo_post_login_next"
  try {
    window.localStorage.removeItem(key)
    return "/mi-verlo"
  } catch {
    // Private/in-app browsers may disable storage. The default destination
    // must never depend on writing or reading a client-side preference.
    return "/mi-verlo"
  }
}

export default function AuthCallbackPage() {
  const router =
    useRouter()

  const [
    status,
    setStatus,
  ] =
    useState<Status>(
      "loading"
    )

  const [
    message,
    setMessage,
  ] =
    useState(
      "Estamos confirmando tu acceso."
    )

  useEffect(
    () => {
      let cancelled =
        false

      // A Supabase magic link can return an implicit token pair in the
      // fragment or a PKCE code in the query. Safari and in-app browsers can
      // finish the server-side /verify redirect before auth-js has persisted
      // the session. Recover the returned session explicitly and verify it.
      async function getSessionWithRetry() {
        const search = new URLSearchParams(window.location.search)
        const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""))

        const accessToken = fragment.get("access_token")
        const refreshToken = fragment.get("refresh_token")
        const code = search.get("code")

        // getSession waits for the SDK's initialization. Reuse a session
        // it already recovered instead of replaying a one-time refresh token.
        const existing = await supabase.auth.getSession()
        if (!existing.data.session) {
          if (accessToken && refreshToken) {
            const { error } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            })
            if (error) console.error("auth callback session recovery:", error.code || error.message)
          } else if (code) {
            const { error } = await supabase.auth.exchangeCodeForSession(code)
            if (error) console.error("auth callback code exchange:", error.code || error.message)
          }
        }

        for (let attempt = 0; attempt < 25; attempt += 1) {
          if (cancelled) return null

          const { data, error } = await supabase.auth.getSession()
          if (data.session) {
            // Confirm that the token belongs to a real, active Auth user.
            const verified = await supabase.auth.getUser()
            if (!verified.error && verified.data.user && verified.data.user.id === data.session.user.id) {
              if (window.location.hash || window.location.search) {
                window.history.replaceState(null, "", "/auth/callback")
              }
              return { ...data.session, user: verified.data.user }
            }
          }
          if (error) console.error("auth callback getSession error:", error.message)
          await wait(400)
        }
        return null
      }

      async function finishLogin() {
        try {
          const session =
            await getSessionWithRetry()

          if (
            cancelled
          ) {
            return
          }

          if (
            !session
          ) {
            setStatus(
              "error"
            )

            setMessage(
              "No pudimos conservar tu sesión o el enlace ya no es válido. Pedí un enlace nuevo y abrí únicamente el último correo recibido."
            )

            return
          }

          // Maxi is a dedicated, verified PowerMarket operator. A magic link
          // opened in another browser must never send him to Mi VERLO.
          // Authorization is still enforced by the PowerMarket APIs.
          const user = session.user
          if (Boolean(user.email_confirmed_at && !user.is_anonymous && ["juanoddone29@gmail.com","juanmanueloddone74@gmail.com","aedevincenzi@gmail.com"].includes(user.email?.trim().toLowerCase() || ""))) {
            try { window.localStorage.removeItem("verlo_post_login_next") } catch {}
            router.replace("/control")
            return
          }
          if (isPowerMarketPartnerIdentity(session.user)) {
            try { window.localStorage.removeItem("verlo_post_login_next") } catch {}
            router.replace("/powermarket")
            return
          }

          // The explicitly requested commercial destination is honored only
          // for Juan and Alejandro after the Auth user has been verified.
          // All normal lead/rental and PowerMarket paths remain unchanged.
          let commercialNext: string | null = null
          try {
            commercialNext = commercialLoginDestination(session.user, window.localStorage.getItem("verlo_post_login_next"))
          } catch { /* storage unavailable: preserve normal destination */ }
          if (commercialNext) {
            try { window.localStorage.removeItem("verlo_post_login_next") } catch {}
            router.replace(commercialNext)
            return
          }

          const source =
            String(
              session
                .user
                .user_metadata
                ?.source ||
                ""
            )

          // =====================================================
          // 1. NUEVO FLUJO GENERAL VERLO
          // =====================================================

          if (
            source ===
            "lead_activation"
          ) {
            setStatus(
              "linking"
            )

            setMessage(
              "Tu acceso está confirmado. Estamos preparando Mi Verlo."
            )

            const response =
              await fetch(
                "/api/auth/complete-lead-profile",
                {
                  method:
                    "POST",

                  headers: {
                    Authorization:
                      `Bearer ${session.access_token}`,
                  },
                }
              )

            const result =
              await response
                .json()
                .catch(
                  () => ({})
                )

            // A historical metadata source can remain on an account that
            // no longer has a lead; let Mi VERLO resolve guarantor access.
            if (response.status === 404) {
              if (!cancelled) router.replace(verifiedLoginDestination())
              return
            }

            if (
              !response.ok ||
              !result?.ok
            ) {
              console.error(
                "complete lead profile error:",
                result
              )

              setStatus(
                "error"
              )

              setMessage(
                result?.error ||
                  "No pudimos terminar de preparar tu cuenta."
              )

              return
            }

            if (
              cancelled
            ) {
              return
            }

            setStatus(
              "ok"
            )

            setMessage(
              "Tu cuenta quedó lista."
            )

            await wait(
              700
            )

            if (
              cancelled
            ) {
              return
            }

            router.replace(
              verifiedLoginDestination()
            )

            return
          }

          // =====================================================
          // 2. FLUJO EXISTENTE POST-CONTRATO
          // NO LO ROMPEMOS
          // =====================================================

          if (
            source ===
            "rental_activation"
          ) {
            setStatus(
              "linking"
            )

            setMessage(
              "Tu acceso está confirmado. Estamos preparando Mi alquiler."
            )

            const response =
              await fetch(
                "/api/auth/complete-rental-profile",
                {
                  method:
                    "POST",

                  headers: {
                    Authorization:
                      `Bearer ${session.access_token}`,
                  },
                }
              )

            const result =
              await response
                .json()
                .catch(
                  () => ({})
                )

            if (
              !response.ok ||
              !result?.ok
            ) {
              console.error(
                "complete rental profile error:",
                result
              )

              setStatus(
                "error"
              )

              setMessage(
                result?.error ||
                  "No pudimos terminar de preparar tu cuenta."
              )

              return
            }

            if (
              cancelled
            ) {
              return
            }

            setStatus(
              "ok"
            )

            setMessage(
              "Tu cuenta quedó lista. Ya podés administrar tu alquiler desde Verlo."
            )

            await wait(
              700
            )

            if (
              cancelled
            ) {
              return
            }

            router.replace(
              "/mi-alquiler"
            )

            return
          }

          // =====================================================
          // 3. LOGIN VIEJO / SESIÓN NORMAL
          // =====================================================

          setStatus(
            "ok"
          )

          setMessage(
            "Tu acceso quedó confirmado."
          )

          await wait(
            500
          )

          if (
            cancelled
          ) {
            return
          }

          router.replace(
            verifiedLoginDestination()
          )
        } catch (
          error
        ) {
          console.error(
            "auth callback error:",
            error
          )

          if (
            cancelled
          ) {
            return
          }

          setStatus(
            "error"
          )

          setMessage(
            "Hubo un problema al completar el acceso. Probá reingresar desde el mismo navegador o contactá a soporte."
          )
        }
      }

      finishLogin()

      return () => {
        cancelled =
          true
      }
    },
    [
      router,
    ]
  )

  return (
    <main className="auth-root">
      <style>
        {styles}
      </style>

      <section className="auth-card">
        <VerloBrand
          width={132}
        />

        <h1>
          {status ===
          "error"
            ? "No pudimos confirmar"
            : status ===
                "ok"
              ? "Cuenta lista"
              : status ===
                  "linking"
                ? "Preparando tu espacio"
                : "Entrando a Verlo"}
        </h1>

        <p>
          {message}
        </p>

        {status ===
          "ok" && (
          <a
            className="auth-button"
            href="/mi-verlo"
          >
            Ir a Mi Verlo
          </a>
        )}

        {status ===
          "error" && (
          <a
            className="auth-button"
            href="/login?next=%2Fmi-verlo"
          >
            Solicitar un nuevo enlace
          </a>
        )}
      </section>
    </main>
  )
}

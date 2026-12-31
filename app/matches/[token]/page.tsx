"use client"

import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"

import {
  useEffect,
  useState,
} from "react"

import {
  useParams,
  useRouter,
} from "next/navigation"

import VerloBrand from "@/components/VerloBrand"
import { supabase } from "@/lib/supabase/client"
import PushSubscribeByTokenButton from "@/components/PushSubscribeByTokenButton"
import { identifyPostHog, trackPostHog } from "@/lib/posthog-client"

type MediaItem = {
  id: string
  type: "photo" | "video"
  url: string | null
  key: string
  content_type: string | null
  filename: string | null
}

type MatchItem = {
  id: string
  score: number

  reasons: Record<
    string,
    unknown
  >

  tenant_interested: boolean
  tenant_verified: boolean
  owner_interested: boolean
  ready_to_connect: boolean

  tenant_post_visit_decision:
    | "yes"
    | "no"
    | null

  tenant_post_visit_decided_at:
    | string
    | null

  owner_post_visit_decision:
    | "yes"
    | "no"
    | null

  owner_post_visit_decided_at:
    | string
    | null

  tenant_closing_url:
    | string
    | null

  property: {
    neighborhood:
      | string
      | null

    property_type:
      | string
      | null

    rooms:
      | string
      | null

    price:
      | number
      | null

    availability:
      | string
      | null

    expenses:
      | number
      | null

    floor_unit:
      | string
      | null

    requirements:
      unknown

    visit_conditions:
      | string
      | null

    notes:
      | string
      | null

    accepted_income_proof_types:
      string[]

    min_income_ratio:
      | number
      | null

    accepted_guarantee_types:
      string[]
  }

  media: MediaItem[]
}

type MatchesData = {
  tenant: {
    id: string

    full_name:
      | string
      | null

    desired_property_type:
      | string
      | null

    desired_rooms:
      | string
      | null

    budget_max:
      | number
      | null

    move_timing:
      | string
      | null

    neighborhoods:
      string[]
  }

  count: number
  matches: MatchItem[]
}

function money(
  value:
    | number
    | null
) {
  if (!value) {
    return null
  }

  return new Intl.NumberFormat(
    "es-AR",
    {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0,
    }
  ).format(value)
}

function humanize(
  value:
    | string
    | null
) {
  if (!value) {
    return null
  }

  const dictionary:
    Record<
      string,
      string
    > = {
      apartment:
        "Departamento",

      house:
        "Casa",

      ph:
        "PH",

      studio:
        "Monoambiente",

      property_guarantee:
        "Garantía propietaria",

      surety_insurance:
        "Seguro de caución",

      salary_guarantors:
        "Garantes con recibo",

      salary_receipt:
        "Recibo de sueldo",

      monotributo:
        "Monotributo",

      self_employed:
        "Autónomo",

      other_formal:
        "Otros ingresos formales",

      any:
        "Cualquiera",
    }

  return (
    dictionary[value] ||
    value
      .replace(/_/g, " ")
      .replace(/-/g, " ")
  )
}

export default function MatchesPage() {
  if (DIRECT_CONTACT_ENABLED) return <DirectContactRedirect />
  return <LegacyMatchesPage />
}
function DirectContactRedirect() {
  useEffect(()=>{window.location.replace("/mi-verlo")},[])
  return <p>Ingresá a Mi VERLO para ver tus coincidencias. <a href="/mi-verlo">Continuar</a></p>
}
function LegacyMatchesPage() {
  const params =
    useParams<{
      token: string
    }>()

  const router =
    useRouter()

  const token =
    String(
      params?.token ||
        ""
    )

  const [
    data,
    setData,
  ] =
    useState<
      MatchesData | null
    >(null)

  const [
    loading,
    setLoading,
  ] =
    useState(true)

  const [
    error,
    setError,
  ] =
    useState("")

  const [
    notice,
    setNotice,
  ] =
    useState("")

  const [
    selected,
    setSelected,
  ] =
    useState<
      string[]
    >([])

  const [
    submitting,
    setSubmitting,
  ] =
    useState(false)

  async function loadMatches(
    showLoading =
      false
  ) {
    if (!token) {
      return null
    }

    if (showLoading) {
      setLoading(true)
    }

    try {
      const response =
        await fetch(
          `/api/tenant-matches-view?token=${encodeURIComponent(
            token
          )}`,
          {
            cache:
              "no-store",
          }
        )

      const json =
        await response.json()

      if (
        response.status === 403 ||
        response.status === 404
      ) {
        router.replace(
          "/mi-verlo"
        )

        return null
      }

      if (
        !response.ok ||
        !json?.ok
      ) {
        throw new Error(
          json?.error ||
            "No pudimos cargar tus propiedades."
        )
      }

      setData(json)
      if (json?.tenant?.id) identifyPostHog(String(json.tenant.id), { role: "tenant" })
      trackPostHog("customer_private_page_opened", {
        role: "tenant",
        lead_id: json?.tenant?.id || null,
        area: "matches",
      })
      trackPostHog("tenant_matches_opened", {
        tenant_lead_id: json?.tenant?.id || null,
        match_count: Array.isArray(json?.matches) ? json.matches.length : 0,
      })
      setError("")

      return json as MatchesData
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No pudimos cargar tus propiedades."
      )

      return null
    } finally {
      if (showLoading) {
        setLoading(false)
      }
    }
  }

  useEffect(() => {
    if (!token) {
      return
    }

    async function trackOpen() {
      try {
        const response =
          await fetch(
            "/api/match-link-open",
            {
              method:
                "POST",

              headers: {
                "Content-Type":
                  "application/json",
              },

              body:
                JSON.stringify({
                  token,
                  role:
                    "tenant",
                }),
            }
          )

        if (
          !response.ok
        ) {
          const text =
            await response
              .text()
              .catch(
                () => ""
              )

          console.error(
            "tenant match link open tracking failed:",
            response.status,
            text
          )
        }
      } catch (err) {
        console.error(
          "tenant match link open tracking error:",
          err
        )
      }
    }

    trackOpen()
  }, [token])

  useEffect(() => {
    async function initialLoad() {
      const loadedData =
        await loadMatches(
          true
        )

      if (
        loadedData
      ) {
        loadedData.matches.forEach(
          (
            match
          ) => {
            trackPostHog(
              "match_viewed",
              {
                match_id:
                  match.id,

                tenant_lead_id:
                  loadedData.tenant.id,

                score:
                  match.score,
              }
            )
          }
        )
      }
    }

    if (token) {
      initialLoad()
    }
  }, [token])

  function toggleMatch(
    matchId: string
  ) {
    const match =
      data?.matches.find(
        (
          item
        ) =>
          item.id ===
          matchId
      )

    if (
      !match ||
      match
        .tenant_interested ||
      match
        .ready_to_connect
    ) {
      return
    }

    setSelected(
      (
        current
      ) =>
        current.includes(
          matchId
        )
          ? current.filter(
              (
                id
              ) =>
                id !==
                matchId
            )
          : [
              ...current,
              matchId,
            ]
    )
  }

  // Me interesa begins Signatura identity validation, never the legacy document upload.
  async function openSignaturaValidation() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      router.push("/login?next=%2Fmi-verlo")
      return
    }
    const headers = { Authorization: "Bearer " + session.access_token }
    const statusRes = await fetch("/api/signatura/identity-status", { headers, cache: "no-store" })
    const status = await statusRes.json().catch(() => ({}))
    if (!statusRes.ok || !status.ok) throw new Error("No pudimos consultar la validación de Signatura.")
    if (status.status === "verified") {
      router.push("/mi-verlo")
      return
    }
    let signingUrl: unknown = null
    if (status.status === "not_started") {
      const res = await fetch("/api/signatura/identity-start", {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ acknowledged: true }), cache: "no-store",
      })
      const response = await res.json().catch(() => ({}))
      if (!res.ok || !response.ok) throw new Error("Signatura no pudo iniciar la validación. Revisá Mi VERLO antes de repetirla.")
      signingUrl = response.signing_url
      if (response.status === "verified") { router.push("/mi-verlo"); return }
    }
    if (!signingUrl) {
      const res = await fetch("/api/signatura/my-signing-url", { headers, cache: "no-store" })
      const response = await res.json().catch(() => ({}))
      if (!res.ok || !response.ok) throw new Error("Tu validación está pendiente. Continuá desde Mi VERLO.")
      signingUrl = response.signing_url
    }
    const target = new URL(String(signingUrl))
    if (target.protocol !== "https:" || (target.hostname !== "signatura.co" && !target.hostname.endsWith(".signatura.co")) || target.username || target.password)
      throw new Error("Signatura devolvió un enlace no autorizado.")
    window.location.assign(target.toString())
  }

  async function continueFlow() {
    if (
      selected.length ===
      0
    ) {
      setError(
        "Elegí al menos una propiedad."
      )

      return
    }

    setSubmitting(true)
    setError("")
    setNotice("")

    try {
      const results:
        any[] =
        []

      for (
        const matchId of
          selected
      ) {
        const response =
          await fetch(
            "/api/match-interest",
            {
              method:
                "POST",

              headers: {
                "Content-Type":
                  "application/json",
              },

              body:
                JSON.stringify({
                  token,
                  match_id:
                    matchId,
                }),
            }
          )

        const json =
          await response
            .json()
            .catch(
              () => null
            )

        if (
          !response.ok ||
          !json?.ok
        ) {
          throw new Error(
            json?.error ||
              "No pudimos registrar tu interés."
          )
        }

        trackPostHog(
          "tenant_interest_sent",
          {
            match_id:
              matchId,

            tenant_lead_id:
              data?.tenant.id ||
              null,
          }
        )

        results.push(
          json
        )
      }

      setSelected([])

      await loadMatches()

      const readyResult =
        results.find(
          (
            result
          ) =>
            result
              ?.ready_to_connect &&
            result
              ?.tenant_closing_url
        )

      if (
        readyResult
          ?.tenant_closing_url
      ) {
        router.push(
          readyResult
            .tenant_closing_url
        )

        return
      }

      const verificationResult =
        results.find(
          (result) => result?.verification_url
        )

      if (
        verificationResult
          ?.verification_url
      ) {
        const verificationUrl = new URL(
          verificationResult.verification_url,
          window.location.origin
        )

        verificationUrl.searchParams.set(
          "matches",
          results
            .filter((result) => result?.verification_url)
            .map((result) => result.match_id)
            .join(",")
        )

        // The old /tenant/validacion page accepts self-uploaded photos.
        // Interest explicitly starts a provider-controlled biometric flow.
        await openSignaturaValidation()

        return
      }

      const reusedVerification =
        results.some(
          (result) =>
            result
              ?.verification_reused ===
            true
        )

      if (
        reusedVerification
      ) {
        setNotice(
          "Interés enviado. Tu validación ya está lista y el propietario fue avisado."
        )
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No pudimos registrar tu interés."
      )
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <>
        <main className="centered">
          <VerloBrand />

          <p>
            Cargando tus
            matches...
          </p>
        </main>

        <Styles />
      </>
    )
  }

  if (
    error &&
    !data
  ) {
    return (
      <>
        <main className="centered">
          <VerloBrand />

          <h1>
            No pudimos
            abrir tus
            matches.
          </h1>

          <p>
            {error}
          </p>
        </main>

        <Styles />
      </>
    )
  }

  if (!data) {
    return null
  }

  return (
    <>
      <main className="page">
        <header
          style={{
            position:
              "sticky",
            top: 0,
            zIndex: 50,
            height:
              "76px",
            background:
              "rgba(242,235,236,0.82)",
            backdropFilter:
              "blur(18px)",
            WebkitBackdropFilter:
              "blur(18px)",
            borderBottom:
              "1px solid rgba(5,0,2,0.08)",
            display:
              "flex",
            alignItems:
              "center",
          }}
        >
          <div
            style={{
              width:
                "min(1160px, calc(100% - 40px))",
              margin:
                "0 auto",
              display:
                "flex",
              alignItems:
                "center",
            }}
          >
            <VerloBrand />
          </div>
        </header>

        <div style={{ maxWidth: 1160, margin: "18px auto 0", padding: "0 20px" }}>
          <div style={{
            display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center",
            justifyContent: "space-between", padding: "16px 20px",
            borderRadius: 16, background: "#ffffff", border: "1px solid rgba(5,0,2,0.12)"
          }}>
            <div>
              <strong>Recibí las novedades en tu dispositivo</strong>
              <p style={{ margin: "4px 0 0", fontSize: 14 }}>
                Activá las notificaciones para enterarte cuando haya novedades en tus coincidencias.
              </p>
            </div>
            <PushSubscribeByTokenButton token={token} role="tenant" />
          </div>
        </div>

        <section className="intro">
          <span className="eyebrow">
            PROPIEDADES
            COMPATIBLES
          </span>

          <h1>
            Encontramos
            opciones
            <br />

            <em>
              para vos.
            </em>
          </h1>

          <p>
            Miralas y
            elegí todas
            las que te
            interesen.
          </p>
        </section>

        {data.matches
          .length ===
        0 ? (
          <section className="empty">
            <h2>
              Tu búsqueda
              ya está en marcha.
            </h2>

            <p>
              Estamos cruzando
              tu búsqueda con
              propiedades compatibles.
              Algunos propietarios
              todavía están completando
              la información de sus
              publicaciones. Te vamos
              a avisar apenas haya una
              lista para mostrarte.
            </p>
          </section>
        ) : (
          <>
            <section className="grid">
              {data.matches.map(
                (
                  match
                ) => (
                  <PropertyCard
                    key={
                      match.id
                    }
                    match={
                      match
                    }
                    selected={
                      selected.includes(
                        match.id
                      )
                    }
                    onToggle={() =>
                      toggleMatch(
                        match.id
                      )
                    }
                    onOpenOperation={() => {
                      if (
                        match
                          .tenant_closing_url
                      ) {
                        router.push(
                          match
                            .tenant_closing_url
                        )
                      }
                    }}
                    onContinueValidation={() =>
                      void openSignaturaValidation().catch((error) => setError(error instanceof Error ? error.message : "No pudimos abrir Signatura."))
                    }
                  />
                )
              )}
            </section>

            <section className="bottom">
              <div>
                <strong>
                  {
                    selected.length
                  }{" "}
                  seleccionada
                  {selected.length ===
                  1
                    ? ""
                    : "s"}
                </strong>

                <span>
                  Podés elegir
                  una o varias.
                </span>
              </div>

              <button
                type="button"
                onClick={
                  continueFlow
                }
                disabled={
                  selected.length ===
                    0 ||
                  submitting
                }
              >
                {submitting
                  ? "GUARDANDO..."
                  : "ME INTERESA"}
              </button>
            </section>

            {notice && (
              <div className="notice">
                {notice}
              </div>
            )}

            {error && (
              <div className="error">
                {error}
              </div>
            )}
          </>
        )}
      </main>

      <Styles />
    </>
  )
}

function PropertyCard({
  match,
  selected,
  onToggle,
  onOpenOperation,
  onContinueValidation,
}: {
  match:
    MatchItem

  selected:
    boolean

  onToggle:
    () => void

  onOpenOperation:
    () => void

  onContinueValidation:
    () => void
}) {
  const [
    mediaIndex,
    setMediaIndex,
  ] =
    useState(0)

  const media =
    match.media[
      mediaIndex
    ]

  return (
    <article
      className={
        selected
          ? "card selected"
          : "card"
      }
    >
      <div className="media">
        {media?.url ? (
          media.type ===
          "video" ? (
            <video
              src={
                media.url
              }
              controls
              playsInline
            />
          ) : (
            <img
              src={
                media.url
              }
              alt="Propiedad"
            />
          )
        ) : (
          <div className="placeholder">
            Sin imagen
          </div>
        )}

        <span className="score">
          MATCH{" "}
          {
            match.score
          }
          %
        </span>
      </div>

      {match.media
        .length >
        1 && (
        <div className="thumbs">
          {match.media.map(
            (
              item,
              index
            ) => (
              <button
                key={
                  item.id
                }
                type="button"
                className={
                  index ===
                  mediaIndex
                    ? "thumb active"
                    : "thumb"
                }
                onClick={() =>
                  setMediaIndex(
                    index
                  )
                }
              >
                {item.url &&
                  (item.type ===
                  "video" ? (
                    <video
                      src={
                        item.url
                      }
                      muted
                    />
                  ) : (
                    <img
                      src={
                        item.url
                      }
                      alt=""
                    />
                  ))}
              </button>
            )
          )}
        </div>
      )}

      <div className="content">
        <div className="location">
          {
            match
              .property
              .neighborhood
          }
        </div>

        <h2>
          {humanize(
            match
              .property
              .property_type
          ) ||
            "Propiedad"}

          {match
            .property
            .rooms
            ? ` · ${match.property.rooms}`
            : ""}
        </h2>

        {match
          .property
          .price && (
          <strong className="price">
            {money(
              match
                .property
                .price
            )}

            <small>
              {" "}
              / mes
            </small>
          </strong>
        )}

        <div className="facts">
          {match
            .property
            .expenses !==
            null && (
            <span>
              Expensas:{" "}
              {money(
                match
                  .property
                  .expenses
              )}
            </span>
          )}

          {match
            .property
            .availability && (
            <span>
              Disponible:{" "}
              {
                match
                  .property
                  .availability
              }
            </span>
          )}
        </div>

        {match
          .property
          .requirements && (
          <p>
            {String(
              match
                .property
                .requirements
            )}
          </p>
        )}

        {match
          .ready_to_connect &&
        match
          .tenant_closing_url ? (
          <>
            <div className="operation-status">
              <strong>
                Doble OK
              </strong>

              <span>
                {match
                  .tenant_post_visit_decision ===
                "yes"
                  ? match
                      .owner_post_visit_decision ===
                    "yes"
                    ? "Los dos confirmaron después de la visita."
                    : "Vos querés avanzar. Falta la decisión del propietario."
                  : match
                      .tenant_post_visit_decision ===
                    "no"
                    ? "Marcaste que por ahora no querés avanzar. Podés cambiar tu decisión."
                    : "Los dos quieren avanzar. Entrá para continuar."}
              </span>
            </div>

            <button
              type="button"
              className="operation-button"
              onClick={
                onOpenOperation
              }
            >
              VER OPERACIÓN
            </button>
          </>
        ) : match
            .tenant_interested ? (
          <div className="operation-status">
            <strong>
              {match.tenant_verified
                ? "Perfil presentado"
                : "Expresaste interés"}
            </strong>

            <span>
              {match.tenant_verified
                ? "Le avisamos al propietario. Tu documentación está cargada y ya puede revisar tu perfil."
                : "Tu interés está guardado. Completá la validación biométrica mediante Signatura para presentar tu perfil al propietario."}
            </span>

            {!match.tenant_verified && (
              <button
                type="button"
                className="operation-button"
                onClick={onContinueValidation}
              >
                COMPLETAR VALIDACIÓN
              </button>
            )}
          </div>
        ) : (
          <>
            {match
              .owner_interested && (
              <div className="owner-interest">
                <strong>
                  El propietario
                  quiere avanzar
                </strong>

                <span>
                  Si esta propiedad
                  te interesa, podés
                  dar tu OK ahora.
                </span>
              </div>
            )}

            <button
              type="button"
              className="select"
              onClick={
                onToggle
              }
            >
              {selected
                ? "✓ ME INTERESA"
                : "ME INTERESA"}
            </button>
          </>
        )}
      </div>
    </article>
  )
}

function Styles() {
  return (
    <style jsx global>{`
      * {
        box-sizing:
          border-box;
      }

      body {
        margin: 0;
        background:
          #f8f6f1;
        color:
          #161616;
        font-family:
          Arial,
          sans-serif;
      }

      .page {
        max-width:
          1180px;
        margin:
          0 auto;
        padding:
          30px
          24px
          80px;
      }

      .intro {
        margin-bottom:
          42px;
      }

      .eyebrow {
        font-size:
          12px;
        font-weight:
          800;
        letter-spacing:
          0.12em;
      }

      .intro h1 {
        font-size:
          clamp(
            46px,
            7vw,
            86px
          );
        line-height:
          0.95;
        letter-spacing:
          -0.055em;
        margin:
          14px
          0
          20px;
      }

      .intro h1 em {
        font-weight:
          inherit;
      }

      .intro p {
        font-size:
          18px;
        max-width:
          480px;
        line-height:
          1.5;
      }

      .grid {
        display:
          grid;
        grid-template-columns:
          repeat(
            2,
            minmax(
              0,
              1fr
            )
          );
        gap:
          28px;
      }

      .card {
        background:
          white;
        border:
          2px solid
          transparent;
        border-radius:
          24px;
        overflow:
          hidden;
        transition:
          0.2s ease;
      }

      .card.selected {
        border-color:
          #161616;
        transform:
          translateY(
            -2px
          );
      }

      .media {
        position:
          relative;
        aspect-ratio:
          4 / 3;
        background:
          #ddd;
      }

      .media img,
      .media video {
        width:
          100%;
        height:
          100%;
        object-fit:
          cover;
      }

      .score {
        position:
          absolute;
        top:
          16px;
        right:
          16px;
        background:
          white;
        border-radius:
          999px;
        padding:
          9px
          12px;
        font-size:
          12px;
        font-weight:
          900;
      }

      .placeholder {
        height:
          100%;
        display:
          grid;
        place-items:
          center;
      }

      .thumbs {
        display:
          flex;
        gap:
          8px;
        padding:
          10px
          14px
          0;
        overflow-x:
          auto;
      }

      .thumb {
        width:
          58px;
        height:
          44px;
        padding:
          0;
        border:
          2px solid
          transparent;
        border-radius:
          8px;
        overflow:
          hidden;
        cursor:
          pointer;
        background:
          #eee;
        flex:
          0 0 auto;
      }

      .thumb.active {
        border-color:
          #161616;
      }

      .thumb img,
      .thumb video {
        width:
          100%;
        height:
          100%;
        object-fit:
          cover;
      }

      .content {
        padding:
          24px;
      }

      .location {
        font-size:
          12px;
        font-weight:
          800;
        text-transform:
          uppercase;
        letter-spacing:
          0.08em;
      }

      .content h2 {
        font-size:
          28px;
        margin:
          8px
          0
          14px;
        letter-spacing:
          -0.03em;
      }

      .price {
        display:
          block;
        font-size:
          24px;
        margin-bottom:
          18px;
      }

      .price small {
        font-size:
          13px;
        font-weight:
          500;
      }

      .facts {
        display:
          flex;
        flex-direction:
          column;
        gap:
          6px;
        font-size:
          14px;
        margin-bottom:
          18px;
      }

      .content p {
        font-size:
          14px;
        line-height:
          1.5;
      }

      .select {
        width:
          100%;
        margin-top:
          18px;
        min-height:
          52px;
        border-radius:
          999px;
        border:
          1px solid
          #161616;
        background:
          white;
        font-weight:
          900;
        cursor:
          pointer;
      }

      .selected
      .select {
        background:
          #161616;
        color:
          white;
      }

      .operation-status,
      .owner-interest {
        margin-top:
          18px;
        padding:
          14px;
        border-radius:
          16px;
        background:
          #f2ebec;
      }

      .owner-interest {
        background:
          #e7c776;
      }

      .operation-status strong,
      .operation-status span,
      .owner-interest strong,
      .owner-interest span {
        display:
          block;
      }

      .operation-status span,
      .owner-interest span {
        margin-top:
          5px;
        font-size:
          12px;
        line-height:
          1.45;
      }

      .operation-button {
        width: 100%;
        margin-top: 12px;
        min-height: 58px;
        border: 2px solid #050002;
        border-radius: 18px;
        background: #f2a8a9;
        color: #050002;
        font-weight: 900;
        cursor: pointer;
        box-shadow: 0 5px 0 #050002, 0 12px 22px rgba(5,0,2,.15);
        transition: transform .16s ease, box-shadow .16s ease;
      }
      .operation-button:hover:not(:disabled) {
        background: #c37986;
      }
      .operation-button:active:not(:disabled) {
        transform: translateY(3px);
        box-shadow: 0 2px 0 #050002;
      }

      .bottom {
        position:
          sticky;
        bottom:
          18px;
        margin-top:
          34px;
        background:
          #161616;
        color:
          white;
        border-radius:
          20px;
        padding:
          18px
          22px;
        display:
          flex;
        justify-content:
          space-between;
        align-items:
          center;
        gap:
          20px;
      }

      .bottom div {
        display:
          flex;
        flex-direction:
          column;
        gap:
          3px;
      }

      .bottom span {
        font-size:
          12px;
        opacity:
          0.72;
      }

      .bottom button {
        border:
          0;
        border-radius:
          999px;
        padding:
          15px
          24px;
        background:
          white;
        color:
          #161616;
        font-weight:
          900;
        cursor:
          pointer;
      }

      .bottom button:disabled {
        opacity:
          0.4;
        cursor:
          default;
      }

      .notice {
        margin-top:
          16px;
        padding:
          14px;
        background:
          #eef6ec;
        border-radius:
          12px;
        line-height:
          1.45;
      }

      .error {
        margin-top:
          16px;
        padding:
          14px;
        background:
          #ffe3e3;
        border-radius:
          12px;
      }

      .empty {
        background:
          white;
        border-radius:
          24px;
        padding:
          40px;
      }

      .centered {
        min-height:
          100vh;
        display:
          grid;
        place-content:
          center;
        text-align:
          center;
        gap:
          20px;
        padding:
          24px;
      }

      @media (
        max-width:
          760px
      ) {
        .page {
          padding:
            22px
            16px
            70px;
        }

        header {
          margin-bottom:
            44px;
        }

        .grid {
          grid-template-columns:
            1fr;
        }

        .intro h1 {
          font-size:
            52px;
        }

        .bottom {
          bottom:
            10px;
          padding:
            14px;
        }

        .bottom button {
          padding:
            13px
            18px;
        }
      }
    `}</style>
  )
}

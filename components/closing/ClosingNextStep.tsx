"use client"

import { useCallback, useEffect, useRef, useState } from "react"

type Guidance = {
  key: string
  title: string
  message: string
  actor: "tenant" | "owner" | "guarantor" | "both" | "none"
  action: string | null
  showPopup: boolean
}

export default function ClosingNextStep({
  token, refreshKey, viewerRole, onAction, hideAction = false,
}: {
  token: string
  refreshKey: string
  viewerRole: "tenant" | "owner"
  onAction: (action: string) => void
  hideAction?: boolean
}) {
  const [guidance, setGuidance] = useState<Guidance | null>(null)
  const [modal, setModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const currentKeyRef = useRef("")
  const requestedRef = useRef(0)

  const refresh = useCallback(async () => {
    if (!token) return
    const requestId = ++requestedRef.current
    try {
      const res = await fetch("/api/closing-guidance?token=" + encodeURIComponent(token), {
        cache: "no-store",
      })
      const result = await res.json().catch(() => ({}))
      if (requestedRef.current !== requestId || !res.ok || !result.ok) return
      const next = result.guidance as Guidance
      if (!next || typeof next.key !== "string") return
      if (currentKeyRef.current !== next.key) {
        currentKeyRef.current = next.key
        setGuidance(next)
        setAcknowledged(Boolean(result.acknowledged))
        setModal(Boolean(next.showPopup && !result.acknowledged))
      } else {
        setGuidance(next)
        if (result.acknowledged) {
          setAcknowledged(true)
          setModal(false)
        }
      }
    } catch {
      // The normal closing page must remain usable if guidance is unavailable.
    }
  }, [token])

  useEffect(() => { void refresh() }, [refresh, refreshKey])
  useEffect(() => {
    const update = () => { if (document.visibilityState === "visible") void refresh() }
    document.addEventListener("visibilitychange", update)
    window.addEventListener("focus", update)
    return () => {
      document.removeEventListener("visibilitychange", update)
      window.removeEventListener("focus", update)
    }
  }, [refresh])

  async function dismiss() {
    if (!guidance || saving) return
    setSaving(true)
    try {
      const response = await fetch("/api/closing-guidance", {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({token, eventKey: guidance.key}),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || !result.ok) {
        await refresh()
        return
      }
      setAcknowledged(true)
      setModal(false)
    } catch {
      // Do not pretend this event was acknowledged if persistence fails.
    } finally {
      setSaving(false)
    }
  }

  if (!guidance) return null
  const nextActionIsMine = guidance.actor === "both" ||
    (guidance.actor === viewerRole && guidance.action !== null)
  return <>
    <section className="verlo-next-step no-print" aria-label="Tu próxima acción">
      <div className="verlo-next-step-icon" aria-hidden="true">✓</div>
      <div className="verlo-next-step-content">
        <span className="verlo-next-step-kicker">TU OPERACIÓN · PRÓXIMO PASO</span>
        <strong>{guidance.title}</strong>
        <p>{guidance.message}</p>
        {guidance.action && nextActionIsMine && !hideAction && (
          <button type="button" className="verlo-next-step-link"
            onClick={() => onAction(guidance.action!)}>{guidance.action}</button>
        )}
      </div>
    </section>

    {modal && !acknowledged && (
      <div className="verlo-next-step-overlay no-print">
        <div className="verlo-next-step-dialog" role="dialog" aria-modal="true"
          aria-labelledby="closing-milestone-title" aria-describedby="closing-milestone-description">
          <div className="verlo-next-step-brand"><span>VERLO</span><span aria-hidden="true">✓</span></div>
          <h2 id="closing-milestone-title">{guidance.title}</h2>
          <p id="closing-milestone-description">{guidance.message}</p>
          <button autoFocus type="button" className="verlo-next-step-confirm" disabled={saving}
            onClick={() => {void dismiss()}}>{saving ? "GUARDANDO..." : "ENTENDIDO"}</button>
          <small>Este mensaje se muestra una sola vez por etapa de esta operación.</small>
        </div>
      </div>
    )}
    <style jsx>{`
      .verlo-next-step{display:flex;gap:14px;padding:18px 20px;background:#fff;border:1px solid #eadfe3;border-radius:20px}
      .verlo-next-step-icon{width:32px;height:32px;flex-shrink:0;border-radius:50%;display:grid;place-items:center;background:#f8e1e7;color:#050002;font-weight:900}
      .verlo-next-step-content{min-width:0;display:flex;flex-direction:column;gap:6px}
      .verlo-next-step-kicker{color:#876b75;font-size:10px;font-weight:800;letter-spacing:.09em}
      .verlo-next-step-content strong{font-size:18px;line-height:1.3;color:#050002}
      .verlo-next-step-content p{font-size:13px;line-height:1.55;color:#594f52;margin:0}
      .verlo-next-step-link{align-self:flex-start;min-height:48px;padding:11px 18px;border:2px solid #050002;border-radius:14px;background:#F2A8A9;color:#050002;box-shadow:0 5px 0 #050002;font-size:13px;font-weight:900;text-decoration:none;cursor:pointer;text-align:center}.verlo-next-step-link:active{transform:translateY(3px);box-shadow:0 2px 0 #050002}
      .verlo-next-step-overlay{position:fixed;inset:0;z-index:1000;background:rgba(5,0,2,.48);display:flex;align-items:center;justify-content:center;padding:18px}
      .verlo-next-step-dialog{width:min(440px,100%);max-height:90vh;overflow:auto;background:#fff;border:2px solid #050002;border-radius:22px;padding:26px;box-shadow:0 12px 0 #050002}
      .verlo-next-step-brand{display:flex;justify-content:space-between;color:#050002;font-size:13px;font-weight:900;letter-spacing:.15em}
      .verlo-next-step-brand span:last-child{display:grid;place-items:center;border-radius:50%;width:32px;height:32px;background:#f8e1e7;font-size:16px}
      .verlo-next-step-dialog h2{font-size:25px;line-height:1.25;color:#050002;margin:18px 0 10px}
      .verlo-next-step-dialog p{font-size:15px;line-height:1.6;color:#443a3e;margin:0 0 25px}
      .verlo-next-step-confirm{display:block;width:100%;border:2px solid #050002;background:#F2A8A9;color:#050002;border-radius:13px;padding:15px;font-weight:900;font-size:14px;box-shadow:0 5px 0 #050002;cursor:pointer}
      .verlo-next-step-confirm:disabled{opacity:.65;cursor:wait}
      .verlo-next-step-dialog small{display:block;margin-top:18px;color:#766b6f;font-size:11px;text-align:center;line-height:1.5}
      @media(max-width:640px){.verlo-next-step{padding:16px}.verlo-next-step-dialog{padding:20px}.verlo-next-step-dialog h2{font-size:22px}}
      @media(prefers-reduced-motion:reduce){.verlo-next-step-confirm{transition:none}}
    `}</style>
  </>
}

import { NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { createR2UploadUrl } from "@/lib/r2"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_BYTES = 3_500_000

export async function POST(request: Request) {
  try {
    const url = new URL(request.url)
    const leadId = url.searchParams.get("lead_id") || ""
    const key = url.searchParams.get("key") || ""
    const type = request.headers.get("content-type") || ""

    if (!/^[0-9a-f-]{36}$/i.test(leadId) ||
        !key.includes(`/owner-media/${leadId}/`) ||
        !/^(image|video)\//.test(type)) {
      return NextResponse.json({ ok: false, error: "Archivo o propiedad no válido" }, { status: 400 })
    }

    const size = Number(request.headers.get("content-length") || 0)
    if (size > MAX_BYTES) {
      return NextResponse.json({ ok: false, error: "Archivo demasiado grande para la carga alternativa" }, { status: 413 })
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json({ ok: false, error: "Servicio no configurado" }, { status: 503 })
    }
    const db = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: lead, error } = await db.from("lead_intake")
      .select("id").eq("id", leadId).eq("role", "owner")
      .eq("intent", "owner_new_listing").maybeSingle()
    if (error || !lead) {
      return NextResponse.json({ ok: false, error: "Propiedad no encontrada" }, { status: 404 })
    }

    const blob = await request.arrayBuffer()
    if (!blob.byteLength || blob.byteLength > MAX_BYTES) {
      return NextResponse.json({ ok: false, error: "Archivo vacío o demasiado grande" }, { status: 413 })
    }

    const signedUrl = await createR2UploadUrl({ key, expiresSeconds: 300 })
    const upstream = await fetch(signedUrl, {
      method: "PUT",
      headers: { "Content-Type": type },
      body: blob,
      cache: "no-store",
    })
    if (!upstream.ok) {
      console.error("owner upload fallback R2 error", upstream.status)
      return NextResponse.json({ ok: false, error: "No pudimos guardar el archivo" }, { status: 502 })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("owner upload fallback failed", error)
    return NextResponse.json({ ok: false, error: "No se pudo completar la carga alternativa" }, { status: 502 })
  }
}

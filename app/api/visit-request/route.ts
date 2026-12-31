import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/server'

export async function POST(req: Request) {
  if (DIRECT_CONTACT_ENABLED) return new Response(JSON.stringify({ok:false,error:"Continuá desde Mi VERLO."}),{status:410,headers:{"Content-Type":"application/json"}})
  const { property_id, tenant_id } = await req.json()

  if (!property_id || !tenant_id) {
    return NextResponse.json({ error: 'invalid payload' }, { status: 400 })
  }

  const { error } = await supabaseAdmin
    .from('property_visit_requests')
    .insert({
      property_id,
      tenant_id,
    })

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}

import { DIRECT_CONTACT_ENABLED } from "@/lib/direct-contact/flow"
import { redirect } from 'next/navigation'
import { createClient } from "@supabase/supabase-js"
import { reportWindow } from "@/lib/admin/commercial-funnel"
import { getCommercialData } from "@/lib/admin/commercial-control"
import { getLaunchData, launchWindow, type LaunchPeriod } from "@/lib/admin/launch-control"

export const dynamic = "force-dynamic"

type SearchParams = Promise<{ token?: string; days?: string; tab?: string; period?: string }>

type LeadSummary = {
  total_leads: number
  owners: number
  tenants: number
  renewals: number
  hot_leads: number
  leads_7d: number
  leads_30d: number
}

async function getSupabaseData() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    return {
      summary: null,
      byDay: [],
      byZone: [],
      byCampaign: [],
      recent: [],
      byRole: [],
      byRoleNeighborhood: [],
      tenantDemandRooms: [],
      matchesByNeighborhood: [],
    }
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  const [
    summaryRes,
    byDayRes,
    byZoneRes,
    byCampaignRes,
    recentRes,
    byRoleRes,
    byRoleNeighborhoodRes,
    tenantDemandRoomsRes,
    matchesByNeighborhoodRes,
  ] = await Promise.all([
    supabase.from("investor_lead_summary").select("*").single(),
    supabase.from("investor_leads_by_day").select("*").limit(14),
    supabase.from("investor_leads_by_zone").select("*").limit(10),
    supabase.from("investor_leads_by_campaign").select("*").limit(10),
    supabase.from("investor_recent_leads").select("*").limit(20),
    supabase.from("investor_leads_by_role").select("*").limit(20),
    supabase
      .from("investor_leads_by_role_neighborhood")
      .select("*")
      .limit(80),
    supabase
      .from("investor_tenant_demand_by_neighborhood_rooms")
      .select("*")
      .limit(80),
    supabase
      .from("investor_matches_by_neighborhood")
      .select("*")
      .limit(40),
  ])

  return {
    summary: summaryRes.data as LeadSummary | null,
    byDay: byDayRes.data || [],
    byZone: byZoneRes.data || [],
    byCampaign: byCampaignRes.data || [],
    recent: recentRes.data || [],
    byRole: byRoleRes.data || [],
    byRoleNeighborhood: byRoleNeighborhoodRes.data || [],
    tenantDemandRooms: tenantDemandRoomsRes.data || [],
    matchesByNeighborhood: matchesByNeighborhoodRes.data || [],
  }
}

async function getMetaData(window: ReturnType<typeof reportWindow>, level: "campaign"|"ad" = "campaign") {
  const adAccountId = process.env.META_AD_ACCOUNT_ID?.trim()
  const token = process.env.META_MARKETING_ACCESS_TOKEN?.trim()
  const graphVersion = process.env.META_GRAPH_VERSION || "v21.0"
  const unavailable={ok:false,spend:0,impressions:0,clicks:0,metaLeads:0,rows:[] as any[]}
  if (!adAccountId || !token || !/^(act_)?[0-9]+$/.test(adAccountId) || !/^v[0-9]+\.[0-9]+$/.test(graphVersion)) return unavailable
  const account=adAccountId.startsWith("act_")?adAccountId:"act_"+adAccountId
  const params=new URLSearchParams({
    level,time_range:JSON.stringify({since:window.since,until:window.until}),
    fields:(level==="ad"?"ad_id,ad_name,adset_id,adset_name,":"")+"campaign_id,campaign_name,spend,impressions,clicks,ctr,cpc,cpm,actions,cost_per_action_type",
    limit:"100"
  })
  const rows:any[]=[]
  try {
    for(let page=0;page<10;page++){
      const res=await fetch("https://graph.facebook.com/"+graphVersion+"/"+account+"/insights?"+params,{
        headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(8500),redirect:"error"
      })
      const json=await res.json()
      if(!res.ok||json.error||!Array.isArray(json.data))return unavailable
      rows.push(...json.data)
      if(!json.paging?.next) {
        const sum=(field:string)=>rows.reduce((n,r)=>n+Number(r[field]||0),0)
        const metaLeads=rows.reduce((n,r)=>n+Number(r.actions?.find((a:any)=>a.action_type==="lead")?.value||0),0)
        return {ok:true,spend:sum("spend"),impressions:sum("impressions"),clicks:sum("clicks"),metaLeads,rows}
      }
      const after=json.paging?.cursors?.after
      if(typeof after!=="string"||!after)return unavailable
      params.set("after",after)
    }
    return unavailable
  }catch{return unavailable}
}

async function getActiveMetaAds() {
  const accountId=process.env.META_AD_ACCOUNT_ID?.trim()
  const token=process.env.META_MARKETING_ACCESS_TOKEN?.trim()
  const version=process.env.META_GRAPH_VERSION||"v21.0"
  if(!accountId||!token||!/^(act_)?[0-9]+$/.test(accountId)||!/^v[0-9]+\.[0-9]+$/.test(version))return null
  const account=accountId.startsWith("act_")?accountId:"act_"+accountId
  const params=new URLSearchParams({fields:"id,name,effective_status,campaign_id,adset_id",limit:"100"})
  const rows:{id:string;name:string;effective_status:string;campaign_id:string;adset_id:string}[]=[]
  try{
    for(let page=0;page<20;page++){
      const res=await fetch("https://graph.facebook.com/"+version+"/"+account+"/ads?"+params,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(8500),redirect:"error"})
      const data=await res.json()
      if(!res.ok||data.error||!Array.isArray(data.data))return null
      rows.push(...data.data)
      if(!data.paging?.next)return rows.filter(r=>r.effective_status==="ACTIVE")
      const after=data.paging?.cursors?.after
      if(typeof after!=="string"||!after)return null
      params.set("after",after)
    }
  }catch{}
  return null
}

function money(value: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(value)
}

export default async function ControlPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const params = await searchParams
  if (!params.token) redirect('/control/seguimiento')

  // Mantenemos compatibilidad con el token actual para no tocar Vercel ahora.
  const requiredToken =
    process.env.CONTROL_DASHBOARD_TOKEN ||
    process.env.INVESTOR_DASHBOARD_TOKEN

  if (!requiredToken || params.token !== requiredToken) {
    return (
      <main style={page}>
        <section style={locked}>
          <div>
            <p style={eyebrow}>VERLO CONTROL</p>
            <h1 style={{ marginBottom: 8 }}>Acceso privado</h1>
            <p style={{ color: "rgba(5,0,2,.58)" }}>
              Falta el token de acceso.
            </p>
            <a style={homeLink} href="/control/seguimiento">Ingresar al seguimiento comercial</a>
          </div>
        </section>
      </main>
    )
  }

  if (params.tab === "mvp") return <LaunchPanel params={params}/>

  const requestedDays=Number(params.days)
  const days=[7,30,90].includes(requestedDays)?requestedDays:30
  const window=reportWindow(days)
  const [supabaseData, metaData] = await Promise.all([
    getSupabaseData(),
    getMetaData(window),
  ])
  const commercial=await getCommercialData(window,metaData.rows,metaData.ok)

  const summary = supabaseData.summary

  const totalLeads = summary?.total_leads || 0
  const owners = summary?.owners || 0
  const tenants = summary?.tenants || 0

  const cpl =
    metaData.metaLeads > 0 && metaData.ok
      ? metaData.spend / metaData.metaLeads
      : null

  const demandSupplyRatio =
    owners > 0
      ? tenants / owners
      : 0

  return (
    <main style={page}>
      <section style={shell}>
        <header style={header}>
          <div>
            <p style={eyebrow}>VERLO CONTROL</p>

            <h1 style={title}>
              El negocio,
              <br />
              en tiempo real.
            </h1>

            <p style={subtitle}>
              Adquisición, oferta, demanda, matching y comportamiento
              de usuarios en un solo lugar.
            </p>
          </div>

          <div style={headerRight}>
            <span style={liveBadge}>
              <span style={liveDot} />
              Datos reales
            </span>

            <a href="/" style={homeLink}>
              Volver
            </a>
          </div>
        </header>

        <nav aria-label="Paneles de control" style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:24}}>
          <span style={{...homeLink,background:"#050002"}}>General</span>
          <a style={{...homeLink,background:"#f2a8a9",color:"#050002"}} href={"/control?"+new URLSearchParams({token:params.token||"",tab:"mvp",period:"all",...(params.days?{days:params.days}:{})})}>MVP · Lanzamiento</a>
          <a style={{...homeLink,background:"#fffaf8",color:"#050002",border:"1px solid rgba(5,0,2,.12)"}} href="/control/seguimiento">Seguimiento comercial</a>
          <a style={homeLink} href="/control/seguimiento#liquidaciones-powermarket">Liquidaciones PowerMarket</a>
        </nav>
        <section style={sectionBlock}>
          <SectionHeader
            kicker="NEGOCIO"
            title="Pulso general"
          />

          <section style={grid4}>
            <Metric
              label="Leads totales"
              value={totalLeads}
            />

            <Metric
              label="Inquilinos"
              value={tenants}
            />

            <Metric
              label="Propietarios"
              value={owners}
            />

            <Metric
              label="Tenants por owner"
              value={
                owners > 0
                  ? demandSupplyRatio.toLocaleString("es-AR", {
                      maximumFractionDigits: 1,
                    })
                  : "—"
              }
            />
          </section>

          <section style={grid4}>
            <Metric
              label="Leads últimos 7 días"
              value={summary?.leads_7d || 0}
            />

            <Metric
              label="Leads últimos 30 días"
              value={summary?.leads_30d || 0}
            />

            <Metric
              label="Renovaciones"
              value={summary?.renewals || 0}
            />

            <Metric
              label="Hot leads"
              value={summary?.hot_leads || 0}
            />
          </section>
        </section>

        <section style={sectionBlock}>
          <SectionHeader
            kicker="ADQUISICIÓN"
            title="Meta Ads"
          />

          <section style={grid4}>
            <Metric
              label={`Gasto Meta · ${days} días`}
              value={
                metaData.ok
                  ? money(metaData.spend)
                  : "Sin conectar"
              }
            />

            <Metric
              label="CPL Meta atribuido"
              value={
                metaData.ok && cpl !== null
                  ? money(cpl)
                  : "—"
              }
            />

            <Metric
              label={`Clicks · ${days} días`}
              value={metaData.clicks}
            />

            <Metric
              label={`Impresiones · ${days} días`}
              value={metaData.impressions}
            />
          </section>

          <Panel title={`Campañas Meta · últimos ${days} días`}>
            <Table
              rows={metaData.rows}
              columns={[
                ["campaign_name", "Campaña"],
                ["spend", "Gasto"],
                ["impressions", "Impresiones"],
                ["clicks", "Clicks"],
                ["ctr", "CTR"],
                ["cpc", "CPC"],
                ["cpm", "CPM"],
              ]}
            />
          </Panel>
        </section>

        <section style={sectionBlock}>
          <SectionHeader kicker="PAID MEDIA" title="Embudo comercial y rentabilidad" />
          <p style={subtitle}>Período cerrado: {window.since} al {window.until} · hora Argentina. Los hitos de contratos y pagos corresponden al flujo tradicional; los leads y el gasto Meta son generales.</p>
          <form method="get" style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap",marginBottom:16}}>
            <input type="hidden" name="token" value={params.token} />
            <label htmlFor="control-days">Período</label>
            <select id="control-days" name="days" defaultValue={days}>
              <option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option>
            </select>
            <button type="submit">Consultar</button>
          </form>
          {!commercial ? <p>Datos comerciales no disponibles. No se muestran ceros ni estimaciones falsas.</p> : <>
            <section style={grid4}>
              <Metric label="Inquilinos registrados" value={commercial.tenantLeads} />
              <Metric label="Propietarios registrados" value={commercial.ownerLeads} />
              <Metric label="Leads vinculados a campaña Meta" value={metaData.ok?commercial.paidLeads:"—"} />
              <Metric label="Identidades verificadas" value={commercial.verifiedIdentities} />
            </section>
            <Panel title="Embudo por hitos registrados">
              <Table rows={[
                {step:"Inquilinos",total:commercial.tenantLeads,attributed:commercial.tenantCostCount,cost:commercial.cplTenant},
                {step:"Propietarios captados",total:commercial.ownerLeads,attributed:commercial.ownerCostCount,cost:commercial.cplOwner},
                {step:"Propietarios con ficha completada",total:commercial.allOwnerCompletions,attributed:commercial.ownerCompletionCostCount,cost:commercial.costOwnerCompletion},
                {step:"Matches generados",total:commercial.allMatches,attributed:commercial.matches,cost:commercial.costMatch},
                ...(DIRECT_CONTACT_ENABLED?[{step:"Matches consultados",total:commercial.directViewed,attributed:null,cost:null},{step:"Matches con clic de WhatsApp",total:commercial.directWhatsapp,attributed:null,cost:null},{step:"Cierres iniciados",total:commercial.directClosing,attributed:null,cost:null}]:[]),
                {step:"Matches listos para conexión",total:commercial.allAccepted,attributed:commercial.accepted,cost:commercial.costAccepted},
                {step:"Visitas con decisión posterior registrada",total:commercial.allVisits,attributed:commercial.visits,cost:commercial.costVisit},
                {step:"Contratos con pago aprobado",total:commercial.allPaidContracts,attributed:commercial.paidContracts,cost:commercial.costContract},
                {step:"Contratos firmados (Signatura)",total:commercial.signedContracts,attributed:null,cost:null},
                {step:"Póliza con pago confirmado por PM",total:commercial.confirmedPolicies,attributed:commercial.attributedPolicies,cost:commercial.costPolicy},
              ].map(r=>({hito:r.step,total:r.total,atribuidos:metaData.ok?(r.attributed??"—"):"—",costo:r.cost===null?"—":money(r.cost)}))}
              columns={[["hito","Hito"],["total","Total registrado"],["atribuidos","Base del costo"],["costo","Costo publicitario atribuible (estimado)"]]} />
              <p style={subtitle}>Los costos son indicadores de período, no CAC de cohorte madura. Se vinculan por ID de campaña Meta y lead; los costos por rol solo incluyen campañas con un rol observado. Una ficha completada no equivale a una publicación pública y una decisión posvisita no acredita asistencia física. La base del costo solo incluye leads captados en el período; los totales de hitos pueden incluir leads anteriores. La cobertura incompleta puede elevar el costo estimado.</p>
            </Panel>
            <section style={grid4}>
              <Metric label="Solicitudes de caución" value={commercial.applications} />
              <Metric label="Cotizaciones creadas" value={commercial.quotes} />
              <Metric label="Pagos de póliza confirmados por PM" value={commercial.confirmedPolicies} />
              <Metric label="Pólizas emitidas" value={commercial.issuedPolicies} />
            </section>
            <section style={grid4}>
              <Metric label="Cobros aprobados VERLO (ARS)" value={money(commercial.contractRevenue)} />
              <Metric label="Créditos Signatura mínimos estimados" value={commercial.minCredits} />
              <Metric label="Costo Signatura mínimo estimado" value={money(commercial.estimatedMinSignatureCost)} />
              <Metric label="Comisión PM devengada" value="Consultar liquidaciones" />
            </section>
            <section style={grid4}>
              <Metric label="Contratos pagados vinculados a PM confirmado" value={commercial.paidWithPolicy} />
              <Metric label="Cobros contratos vinculados a PM" value={money(commercial.linkedPolicyRevenue)} />
              <Metric label="Otros cobros de contratos" value={money(commercial.otherContractRevenue)} />
              <Metric label="Cobertura atribución exacta Meta" value={metaData.ok&&commercial.attributionCoverage!==null?(commercial.attributionCoverage*100).toFixed(1)+"%":"—"} />
            </section>
            <p style={subtitle}>Signatura: $460.000 / 300 créditos. No incluye intentos fallidos ni firmas pendientes eventualmente cobradas. Comisión PowerMarket: 50% de la prima neta, no del importe de cotización. Las comisiones se consultan en Liquidaciones PowerMarket; no se integran automáticamente al ROI. Los costos de Mercado Pago no se infieren. Los cobros incluyen registros de producción, incluidas pruebas que no estén identificadas como tales.</p>
            <section style={grid4}>
              <Metric label="Prima neta promedio" value="Sin dato" />
              <Metric label="Comisión PM cobrada" value="Consultar liquidaciones" />
              <Metric label="Comisiones Mercado Pago" value="Sin dato" />
              <Metric label="ROI real" value="Pendiente de costos e ingresos completos" />
            </section>
          </>}
        </section>

        <section style={sectionBlock}>
          <SectionHeader
            kicker="CRECIMIENTO"
            title="Entrada de usuarios"
          />

          <section style={grid2}>
            <Panel title="Leads por día">
              <Table
                rows={supabaseData.byDay}
                columns={[
                  ["day", "Día"],
                  ["leads", "Leads"],
                  ["owners", "Owners"],
                  ["tenants", "Tenants"],
                  ["renewals", "Renov."],
                ]}
              />
            </Panel>

            <Panel title="Leads por rol">
              <AutoTable rows={supabaseData.byRole} />
            </Panel>
          </section>

          <section style={grid2}>
            <Panel title="Zonas principales">
              <Table
                rows={supabaseData.byZone}
                columns={[
                  ["zone", "Zona"],
                  ["leads", "Leads"],
                ]}
              />
            </Panel>

            <Panel title="Leads por campaña">
              <Table
                rows={supabaseData.byCampaign}
                columns={[
                  ["campaign", "Campaña"],
                  ["leads", "Leads"],
                  ["owners", "Owners"],
                  ["renewals", "Renov."],
                ]}
              />
            </Panel>
          </section>
        </section>

        <section style={sectionBlock}>
          <SectionHeader
            kicker="MARKETPLACE"
            title="Oferta, demanda y matching"
          />

          <section style={grid2}>
            <Panel title="Owners y tenants por barrio">
              <AutoTable
                rows={supabaseData.byRoleNeighborhood}
              />
            </Panel>

            <Panel title="Matches por barrio">
              <AutoTable
                rows={supabaseData.matchesByNeighborhood}
              />
            </Panel>
          </section>

          <Panel title="Demanda tenant por barrio y ambientes">
            <AutoTable
              rows={supabaseData.tenantDemandRooms}
            />
          </Panel>
        </section>

        <section style={sectionBlock}>
          <SectionHeader
            kicker="DATOS"
            title="Actividad reciente"
          />

          <Panel title="Últimos leads">
            <Table
              rows={supabaseData.recent}
              columns={[
                ["created_at", "Fecha"],
                ["role", "Rol"],
                ["intent", "Intención"],
                ["zone", "Zona"],
                ["lead_quality", "Calidad"],
                ["utm_campaign", "Campaña"],
              ]}
            />
          </Panel>
        </section>

        <footer style={footer}>
          VERLO CONTROL · Supabase + Meta
        </footer>
      </section>
    </main>
  )
}

async function LaunchPanel({params}:{params:{token?:string; period?:string; days?:string}}) {
  const selected: LaunchPeriod = params.period==="yesterday"||params.period==="today"?params.period:"all"
  const window=launchWindow(selected)
  const href=(period?:LaunchPeriod)=>"/control?"+new URLSearchParams({token:params.token||"",...(params.days?{days:params.days}:{}),...(period?{tab:"mvp",period}:{})})
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY
  const [report,meta,adMeta,activeAds]=await Promise.all([
    url&&key?getLaunchData(createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}),window).catch((error:unknown)=>{console.error("MVP control:",error instanceof Error?error.message:"error");return null}):Promise.resolve(null),
    getMetaData(window),getMetaData(window,"ad"),getActiveMetaAds()
  ])
  const adRows=report&&activeAds!==null?activeAds.map(ad=>{
    const matchesAd=(g:{adId:string;campaignId:string;adsetId:string})=>g.adId===ad.id&&(!g.campaignId||g.campaignId===ad.campaign_id)&&(!g.adsetId||g.adsetId===ad.adset_id)
    const matched=report.adAttribution.groups.filter(matchesAd)
    const quotes=report.initialQuoteAttribution?.groups.filter(matchesAd).reduce((n,g)=>n+g.tenant,0)??"Sin dato"
    const applications=report.soloApplicationAttribution?.groups.filter(matchesAd).reduce((n,g)=>n+g.tenant,0)??"Sin dato"
    const owner=matched.reduce((n,g)=>n+g.owner,0),tenant=matched.reduce((n,g)=>n+g.tenant,0)
    const m=adMeta.rows.find(r=>r.ad_id===ad.id),spend=adMeta.ok?Number(m?.spend||0):null
    return {name:ad.name,id:ad.id,adset:m?.adset_name||ad.adset_id,campaign:m?.campaign_name||ad.campaign_id,owner,tenant,quotes,applications,spend:spend===null?"Sin dato":money(spend),metaLeads:adMeta.ok?Number(m?.actions?.find((a:any)=>a.action_type==="lead")?.value||0):"Sin dato",cpl:spend!==null&&owner>0?money(spend/owner):"—"}
  }):null
  const metrics=(items:[string,string|number][])=> <section style={grid4}>{items.map(([label,value])=><Metric key={label} label={label} value={value}/>)}</section>
  const funnel=(items:[string,string|number][])=> <Table rows={items.map(([hito,total])=>({hito,total}))} columns={[["hito","Hito"],["total","Total"]]}/>
  return <main style={page}><section style={shell}>
    <header style={{...header,flexWrap:"wrap"}}>
      <div><p style={eyebrow}>VERLO CONTROL · MVP</p><h1 style={title}>Lanzamiento</h1><p style={subtitle}>Desde el 09/12/2026 · Argentina · datos en vivo</p></div>
      <div style={{display:"flex",flexWrap:"wrap",gap:10}}><a style={homeLink} href="/control/seguimiento">Seguimiento comercial</a><a style={homeLink} href="/control/seguimiento#liquidaciones-powermarket">Liquidaciones PowerMarket</a><a style={homeLink} href={href()}>Volver a control general</a></div>
    </header>
    <nav aria-label="Período MVP" style={{display:"flex",flexWrap:"wrap",gap:10,marginBottom:24}}>
      {([["yesterday","Ayer"],["today","Hoy"],["all","Desde el lanzamiento"]] as [LaunchPeriod,string][]).map(([p,label])=><a key={p} href={href(p)} aria-current={selected===p?"page":undefined} style={{...homeLink,background:selected===p?"#f2a8a9":"#fffaf8",color:"#050002",border:"1px solid rgba(5,0,2,.12)"}}>{label}</a>)}
    </nav>
    <p style={{...subtitle,marginBottom:24}}>Corte: {window.since} al {window.until} · {selected==="yesterday"?"día cerrado":"hasta ahora"}.</p>
    {!report ? <Panel title="Datos del MVP no disponibles"><p>No se pudo consultar una fuente de Supabase. No se muestran ceros ficticios. Reintentá actualizando la página.</p></Panel> : <>
      <section style={sectionBlock}><SectionHeader kicker="ADQUISICIÓN REAL" title="Personas y formularios · tradicionales"/>
        {metrics([["Personas nuevas (primer registro)",report.newPeople],["Nuevos inquilinos",report.newTenants],["Nuevos propietarios",report.newOwners],["Personas con formularios en el período",report.people],["Formularios recibidos",report.forms],["Formularios de inquilinos",report.tenantForms],["Fichas nuevas de propiedad",report.ownerForms],["Fichas con multimedia R2 registrada",report.propertiesWithMedia]])}
        <p style={subtitle}>Personas únicas por email normalizado (sin email, por ID de registro). Se consulta el historial solo para detectar altas repetidas; no se suma al MVP. El primer rol registrado clasifica las altas. Las fichas de propiedad no equivalen a propiedades verificadas ni a personas únicas.</p>
        <Panel title="Altas por día"><Table rows={report.daily} columns={[["date","Fecha"],["newPeople","Nuevos"],["people","Personas"],["forms","Formularios"],["tenant","Forms inquilinos"],["owner","Forms propietarios"]]}/></Panel>
      </section>
      <section style={sectionBlock}><SectionHeader kicker="META ADS · SOLO LECTURA" title="Adquisición y atribución"/>
        {metrics([["Inversión cuenta Meta",meta.ok?money(meta.spend):"Sin dato"],["Leads atribuidos por Meta",meta.ok?meta.metaLeads:"Sin dato"],["CPL Meta",meta.ok&&meta.metaLeads>0?money(meta.spend/meta.metaLeads):"—"],["Gasto / persona nueva (no CAC)",meta.ok&&report.newPeople>0?money(meta.spend/report.newPeople):"—"],["Personas con señal publicitaria",report.paidPeople],["Formularios con señal publicitaria",report.paidForms],["Formularios sin señal publicitaria",report.unknownForms],["Clicks Meta",meta.ok?meta.clicks:"Sin dato"]])}
        <Panel title="Anuncios activos · costo por propietario real">
          {adRows===null?<p>No se pudo verificar la lista de anuncios activos. No se atribuyen resultados por nombre ni se inventan costos.</p>:<Table rows={adRows} columns={[["name","Anuncio"],["id","ID anuncio"],["adset","Conjunto"],["campaign","Campaña"],["spend","Gasto"],["metaLeads","Lead Meta"],["owner","Propietarios únicos"],["tenant","Inquilinos únicos"],["quotes","Cotizaciones caución"],["applications","Solicitudes caución"],["cpl","Costo / propietario"]]}/>}
          <p style={subtitle}>Primer formulario por email y rol del período, con ID exacto del anuncio. No se reasigna a otro anuncio si el primer formulario carece de ID. {report.adAttribution.noId} personas/rol sin ID; {report.adAttribution.conflicts} con IDs contradictorios. {adRows!==null?report.adAttribution.owners+report.adAttribution.tenants-report.adAttribution.noId-report.adAttribution.conflicts-adRows.reduce((n,r)=>n+r.owner+r.tenant,0):"—"} con ID sin correspondencia activa verificada. El costo es gasto por propietario atribuido directamente, no costo de adquisición total ni por evento.</p>
          {report.ledgerCounts?<p style={subtitle}>CAPI Lead desde la instalación del registro: {report.ledgerCounts.sent} recibidos, {report.ledgerCounts.failed} fallidos, {report.ledgerCounts.pending} pendientes, {report.ledgerCounts.skipped} omitidos. Formularios del corte sin registro de entrega (incluye históricos): {Math.max(0,report.forms-(report.ledgerCounts.sent+report.ledgerCounts.failed+report.ledgerCounts.pending+report.ledgerCounts.skipped))}. Recibido no equivale a atribuido por Meta.</p>:<p>Registro de entrega CAPI no disponible.</p>}
        </Panel>
        <Panel title="Campañas · registros reales de VERLO"><Table rows={report.campaigns.map(r=>({...r,nombre:meta.rows.find(m=>String(m.campaign_id)===r.id)?.campaign_name||r.id}))} columns={[["nombre","Campaña"],["id","ID/UTM"],["people","Personas"],["forms","Formularios"],["tenant","Inquilinos (forms)"],["owner","Propietarios (forms)"]]}/></Panel>
        <Panel title="Reporte de Meta · todas las campañas de la cuenta">{meta.ok?<Table rows={meta.rows.map(r=>({...r,leads:r.actions?.find((a:any)=>a.action_type==="lead")?.value??0}))} columns={[["campaign_name","Campaña"],["spend","Gasto ARS"],["leads","Leads Meta"],["clicks","Clicks"],["impressions","Impresiones"]]}/>:<p>Meta no disponible. Los datos de Supabase siguen siendo reales.</p>}</Panel>
        <p style={subtitle}>Sin señal publicitaria no significa orgánico. Meta informa sus conversiones atribuidas, no personas únicas en Supabase. El gasto es de cuenta y puede incluir otras campañas del período; no se modifica ninguna.</p>
      </section>
      <section style={sectionBlock}><SectionHeader kicker="COHORTE MVP · TRADICIONALES" title="Embudo comercial"/>
        <p style={subtitle}>Avances ocurridos en el corte para registros ingresados desde el 9/12 (incluye contrapartes históricas reales). No son tasas de una cohorte del día ni se suman como personas: los hitos de un mismo match pueden repetirse en distintos días.</p>
        {metrics([["Personas de la cohorte al corte",report.cohortPeople],["Perfiles vinculados creados",report.linkedProfiles],["Identidades verificadas",report.verified],["Personas con nuevo match",report.peopleWithMatches],["Personas que abrieron su enlace de coincidencias por primera vez",report.linksOpened]])}
        <Panel title="Avances registrados">{funnel([["Matches generados",report.matches],["Interés inquilino (matches)",report.tenantInterest],["Interés propietario (matches)",report.ownerInterest],["Doble OK / listos para conectar",report.doubleOk],["Decisión posvisita positiva de ambos",report.visits],["Contratos creados",report.contracts],["Contratos con pago aprobado",report.paidContracts],["Contratos firmados",report.signed]])}<p style={subtitle}>Ingreso a Mi VERLO: sin registro de sesiones fiable en esta fuente. Perfil vinculado o enlace abierto no acredita inicio de sesión. Decisión posvisita no acredita asistencia física.</p></Panel>
      </section>
      <section style={sectionBlock}><SectionHeader kicker="TEMPORARIOS · SEPARADO" title="Actividad de temporarios"/>
        {metrics([["Personas con formularios temporarios",report.tempPeople],["Búsquedas nuevas",report.tempDemands],["Propiedades nuevas",report.tempProperties],["Matches generados",report.tempMatches],["Reservas creadas",report.tempReservations],["Reservas confirmadas",report.tempConfirmed],["Contratos creados",report.tempContracts],["Contratos firmados",report.tempSigned]])}
        <p style={subtitle}>Personas por email dentro de temporarios; no se suman a las de tradicionales por posible superposición. Avances vinculados a búsquedas o propiedades captadas desde el lanzamiento. Cobros temporarios: sin fecha de aprobación fiable en el registro consultado.</p>
      </section>
      <section style={sectionBlock}><SectionHeader kicker="POWER MARKET" title="Caución VERLO"/>
        {metrics([["Solicitudes ingresadas",report.applications],["Precalificaciones registradas",report.prequalified],["Cotizaciones",report.quotes],["Operaciones aprobadas",report.operationApproved],["Pólizas con pago confirmado",report.policiesPaid],["Pólizas emitidas",report.policiesIssued]])}
      </section>
      <section style={sectionBlock}><SectionHeader kicker="FACTURACIÓN" title="Cobros y rentabilidad"/>
        {metrics([["Cobros aprobados · contratos tradicionales",money(report.revenue)],["Comisión caución liquidada","Consultar liquidaciones"],["Costos reales Mercado Pago y Signatura","Sin dato"],["ROI real","Sin dato"]])}
        <p style={subtitle}>Cobros brutos en ARS, deduplicados por ID de pago del proveedor. No equivale a facturación fiscal ni ganancia. Las comisiones de caución se consultan en Liquidaciones PowerMarket; este reporte no calcula rentabilidad. Temporarios no están incluidos en este embudo ni en los cobros tradicionales.</p>
      </section>
      <section style={sectionBlock}><SectionHeader kicker="REACTIVACIÓN" title="Notificaciones"/>
        {metrics([["Emails aceptados por proveedor",report.emailAccepted],["Emails registrados fallidos",report.emailFailed],["Push registrados enviados",report.pushSent],["Push registrados fallidos",report.pushFailed],["Leads con nueva suscripción push",report.subscribed]])}
        <p style={subtitle}>Registros de ZeptoMail/outbox y eventos push; aceptación no acredita lectura ni recepción. Fallidos según estado actual de eventos creados en el corte.</p>
      </section>
      <footer style={footer}>VERLO CONTROL · MVP · Excluye emails de pruebas conocidos y dominios example.com / example.invalid. No identifica pruebas con otros correos.</footer>
    </>}
  </section></main>
}

function SectionHeader({
  kicker,
  title,
}: {
  kicker: string
  title: string
}) {
  return (
    <div style={sectionHeader}>
      <p style={sectionKicker}>{kicker}</p>
      <h2 style={sectionTitle}>{title}</h2>
    </div>
  )
}

function Metric({
  label,
  value,
}: {
  label: string
  value: string | number
}) {
  return (
    <div style={metric}>
      <strong style={metricValue}>
        {typeof value === "number"
          ? value.toLocaleString("es-AR")
          : value}
      </strong>

      <span style={metricLabel}>
        {label}
      </span>
    </div>
  )
}

function Panel({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section style={panel}>
      <h3 style={panelTitle}>{title}</h3>
      {children}
    </section>
  )
}

function AutoTable({
  rows,
}: {
  rows: any[]
}) {
  if (!rows.length) {
    return (
      <p style={empty}>
        Sin datos todavía
      </p>
    )
  }

  const columns = Object.keys(rows[0]).map(
    (key) => [key, prettifyColumn(key)] as [string, string]
  )

  return (
    <Table
      rows={rows}
      columns={columns}
    />
  )
}

function prettifyColumn(value: string) {
  const labels: Record<string, string> = {
    role: "Rol",
    neighborhood: "Barrio",
    zone: "Zona",
    rooms: "Ambientes",
    leads: "Leads",
    owners: "Owners",
    tenants: "Tenants",
    matches: "Matches",
    total: "Total",
    count: "Cantidad",
    day: "Día",
  }

  if (labels[value]) {
    return labels[value]
  }

  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function Table({
  rows,
  columns,
}: {
  rows: any[]
  columns: [string, string][]
}) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={table}>
        <thead>
          <tr>
            {columns.map(([key, label]) => (
              <th key={key} style={th}>
                {label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                style={td}
                colSpan={columns.length}
              >
                Sin datos todavía
              </td>
            </tr>
          ) : (
            rows.map((row, index) => (
              <tr key={index}>
                {columns.map(([key]) => (
                  <td
                    key={key}
                    style={td}
                  >
                    {formatCell(row[key])}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

function formatCell(value: any) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) {
    return "—"
  }

  if (typeof value === "number") {
    return value.toLocaleString("es-AR")
  }

  if (
    typeof value === "string" &&
    value.includes("T")
  ) {
    return value.slice(0, 10)
  }

  return String(value)
}

const page: React.CSSProperties = {
  minHeight: "100vh",
  background:
    "radial-gradient(circle at 82% 16%, rgba(242,168,169,.34), transparent 28%), #f2ebec",
  color: "#050002",
  fontFamily: "Inter, system-ui, sans-serif",
}

const shell: React.CSSProperties = {
  width: "min(1220px, calc(100% - 32px))",
  margin: "0 auto",
  padding: "42px 0 72px",
}

const header: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 28,
  alignItems: "flex-start",
  marginBottom: 42,
  padding: 34,
  borderRadius: 36,
  background: "rgba(255,255,255,.76)",
  border: "1px solid rgba(5,0,2,.08)",
  boxShadow: "0 22px 70px rgba(5,0,2,.07)",
}

const headerRight: React.CSSProperties = {
  display: "flex",
  gap: 10,
  alignItems: "center",
  flexWrap: "wrap",
  justifyContent: "flex-end",
}

const eyebrow: React.CSSProperties = {
  margin: 0,
  color: "#c37986",
  fontSize: 12,
  fontWeight: 950,
  letterSpacing: ".14em",
  textTransform: "uppercase",
}

const title: React.CSSProperties = {
  margin: "12px 0 0",
  maxWidth: 880,
  fontSize: "clamp(42px, 5.2vw, 72px)",
  lineHeight: .92,
  letterSpacing: "-.075em",
  fontWeight: 950,
}

const subtitle: React.CSSProperties = {
  margin: "18px 0 0",
  maxWidth: 730,
  color: "rgba(5,0,2,.62)",
  fontSize: 18,
  lineHeight: 1.5,
}

const homeLink: React.CSSProperties = {
  padding: "11px 17px",
  borderRadius: 999,
  background: "#050002",
  color: "#fff",
  textDecoration: "none",
  fontWeight: 900,
  fontSize: 13,
}

const liveBadge: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "11px 15px",
  borderRadius: 999,
  background: "#fffaf8",
  border: "1px solid rgba(5,0,2,.09)",
  fontSize: 12,
  fontWeight: 900,
}

const liveDot: React.CSSProperties = {
  width: 7,
  height: 7,
  borderRadius: "50%",
  background: "#c37986",
}

const sectionBlock: React.CSSProperties = {
  marginBottom: 44,
}

const sectionHeader: React.CSSProperties = {
  marginBottom: 15,
}

const sectionKicker: React.CSSProperties = {
  margin: 0,
  color: "#c37986",
  fontSize: 11,
  fontWeight: 950,
  letterSpacing: ".14em",
}

const sectionTitle: React.CSSProperties = {
  margin: "5px 0 0",
  fontSize: 30,
  lineHeight: 1,
  letterSpacing: "-.055em",
  fontWeight: 950,
}

const grid4: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
  gap: 14,
  marginBottom: 14,
}

const grid2: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))",
  gap: 14,
  marginBottom: 14,
}

const metric: React.CSSProperties = {
  minHeight: 132,
  padding: 24,
  borderRadius: 28,
  background: "rgba(255,255,255,.8)",
  border: "1px solid rgba(5,0,2,.08)",
  boxShadow: "0 18px 50px rgba(5,0,2,.05)",
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
}

const metricValue: React.CSSProperties = {
  display: "block",
  fontSize: 35,
  lineHeight: 1,
  letterSpacing: "-.065em",
  fontWeight: 950,
}

const metricLabel: React.CSSProperties = {
  display: "block",
  marginTop: 10,
  color: "rgba(5,0,2,.56)",
  fontSize: 13,
  lineHeight: 1.3,
  fontWeight: 850,
}

const panel: React.CSSProperties = {
  padding: 23,
  borderRadius: 28,
  background: "rgba(255,255,255,.76)",
  border: "1px solid rgba(5,0,2,.08)",
  boxShadow: "0 18px 50px rgba(5,0,2,.05)",
  marginBottom: 14,
}

const panelTitle: React.CSSProperties = {
  margin: "0 0 17px",
  fontSize: 20,
  letterSpacing: "-.04em",
}

const table: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 13,
}

const th: React.CSSProperties = {
  textAlign: "left",
  padding: "10px 8px",
  borderBottom: "1px solid rgba(5,0,2,.12)",
  color: "rgba(5,0,2,.48)",
  fontWeight: 900,
  whiteSpace: "nowrap",
}

const td: React.CSSProperties = {
  padding: "11px 8px",
  borderBottom: "1px solid rgba(5,0,2,.065)",
  color: "rgba(5,0,2,.72)",
  whiteSpace: "nowrap",
}

const empty: React.CSSProperties = {
  color: "rgba(5,0,2,.5)",
  fontSize: 13,
}

const footer: React.CSSProperties = {
  marginTop: 18,
  textAlign: "center",
  color: "rgba(5,0,2,.38)",
  fontSize: 10,
  fontWeight: 900,
  letterSpacing: ".12em",
}

const locked: React.CSSProperties = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  textAlign: "center",
}



"use client"

import type { ButtonHTMLAttributes } from "react"
import pushStyles from "@/components/PushNotificationCTA.module.css"
import styles from "./PowerMarketButton.module.css"

export type PowerMarketIcon = "clock" | "file" | "shield" | "refresh" | "x" | "arrow" | "check"

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
 label: string
 detail?: string
 icon?: PowerMarketIcon
 loading?: boolean
 busyLabel?: string
 selected?: boolean
 compact?: boolean
 full?: boolean
 danger?: boolean
}

const paths: Record<PowerMarketIcon, string[]> = {
 clock: ["M12 6v6l4 2", "M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20"],
 file: ["M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z", "M14 2v6h6", "M8 13h8", "M8 17h8"],
 shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "m9 12 2 2 4-4"],
 refresh: ["M20 7v5h-5", "M4 17v-5h5", "M5.2 9A7 7 0 0 1 18 7l2 5", "M18.8 15A7 7 0 0 1 6 17l-2-5"],
 x: ["M18 6 6 18", "M6 6l12 12"],
 arrow: ["M5 12h14", "m12 5 7 7-7 7"],
 check: ["m5 12 4.5 4.5L19 7"],
}

export default function PowerMarketButton({
 label, detail, icon="arrow", loading=false, busyLabel="Procesando...",
 selected=false, compact=false, full=false, danger=false, disabled=false,
 type="button", className="", ...rest
}: Props){
 const isDisabled=disabled||loading||selected
 return <button
  {...rest}
  type={type}
  disabled={isDisabled}
  aria-busy={loading}
  aria-pressed={selected?true:undefined}
  className={[
   pushStyles.cta, styles.button, compact?styles.compact:"",
   full?styles.full:"", selected?styles.selected:"",
   danger?styles.danger:"", className,
  ].filter(Boolean).join(" ")}
 >
  <span className={[pushStyles.icon,compact?styles.compactIcon:""].filter(Boolean).join(" ")} aria-hidden="true">
   <svg className={loading?styles.spinner:undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    {loading?<path d="M12 2a10 10 0 1 1-10 10" />:paths[selected?"check":icon].map((d,i)=><path key={i} d={d}/>)}
   </svg>
  </span>
  <span className={pushStyles.copy}>
   <span className={pushStyles.title}>{loading?busyLabel:label}</span>
   {detail&&<span className={pushStyles.description}>{loading?"Procesando tu acción...":detail}</span>}
  </span>
  {!isDisabled&&<span className={pushStyles.arrow} aria-hidden="true">→</span>}
  {selected&&<span className={styles.selectedMark} aria-hidden="true">✓</span>}
 </button>
}

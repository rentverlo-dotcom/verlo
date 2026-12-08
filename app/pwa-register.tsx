'use client'

import { useEffect } from 'react'

// SW registration belongs to the shell. Lead-specific subscription repair
// belongs to the authenticated Mi VERLO widget; localStorage can be stale when
// different people test the platform on one phone and must never rebind a
// subscription silently to the previous person's lead.
export default function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    void navigator.serviceWorker.register('/sw.js').catch((error) => {
      console.error('VERLO service worker registration failed:', error)
    })
  }, [])
  return null
}

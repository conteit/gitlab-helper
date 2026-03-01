import { useState, useEffect, useCallback } from 'react'

// Module-level deferred prompt — captured before any component mounts
let deferredPrompt: Event | null = null
const listeners: Array<() => void> = []

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredPrompt = e
  listeners.forEach((fn) => fn())
})

const DISMISSED_KEY = 'pwa-install-dismissed'

/**
 * React hook for PWA install banner.
 * Returns whether to show the banner, plus install/dismiss handlers.
 * Once dismissed, the banner won't show again for this browser.
 */
export function useInstallPrompt(): {
  showBanner: boolean
  install: () => void
  dismiss: () => void
} {
  const [available, setAvailable] = useState(deferredPrompt !== null)
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(DISMISSED_KEY) === '1' } catch { return false }
  })

  useEffect(() => {
    const update = () => setAvailable(deferredPrompt !== null)
    listeners.push(update)
    return () => {
      const idx = listeners.indexOf(update)
      if (idx >= 0) listeners.splice(idx, 1)
    }
  }, [])

  const install = useCallback(() => {
    if (deferredPrompt) {
      ;(deferredPrompt as any).prompt()
      deferredPrompt = null
      setAvailable(false)
    }
  }, [])

  const dismiss = useCallback(() => {
    setDismissed(true)
    try { localStorage.setItem(DISMISSED_KEY, '1') } catch { /* ok */ }
  }, [])

  return { showBanner: available && !dismissed, install, dismiss }
}

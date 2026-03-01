// Module-level deferred install prompt (BeforeInstallPromptEvent is not in standard TS lib)
let deferredPrompt: Event | null = null

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredPrompt = e
})

/**
 * Imperatively show the install prompt if available.
 * Can only be shown once per session — clears deferredPrompt after calling.
 */
export function maybeShowInstallPrompt(): void {
  if (deferredPrompt !== null) {
    ;(deferredPrompt as any).prompt()
    deferredPrompt = null
  }
}

/**
 * React hook that returns whether the app install prompt is available.
 * Use maybeShowInstallPrompt() to actually trigger the prompt imperatively.
 */
export function useInstallPrompt(): { canInstall: boolean } {
  return { canInstall: deferredPrompt !== null }
}

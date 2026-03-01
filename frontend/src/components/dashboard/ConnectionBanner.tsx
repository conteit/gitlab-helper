interface ConnectionBannerProps {
  connected: boolean
}

/**
 * Shows a reconnection banner when the SSE connection is lost.
 * Returns null when connected — renders nothing.
 */
export function ConnectionBanner({ connected }: ConnectionBannerProps) {
  if (connected) return null

  return (
    <div
      className="w-full bg-amber-100 border border-amber-300 text-amber-800 text-sm text-center py-2 px-4 rounded-md transition-all duration-300"
      role="status"
      aria-live="polite"
    >
      Reconnecting to live updates...
    </div>
  )
}

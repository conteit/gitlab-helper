/**
 * Returns a human-readable relative time string for the given ISO date string.
 * Examples: "5 minutes ago", "yesterday", "2 days ago"
 *
 * Uses Intl.RelativeTimeFormat for locale-aware formatting.
 */
export function relativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime()
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (diff < 60_000) return rtf.format(-Math.round(diff / 1000), 'second')
  if (diff < 3_600_000) return rtf.format(-Math.round(diff / 60_000), 'minute')
  if (diff < 86_400_000) return rtf.format(-Math.round(diff / 3_600_000), 'hour')
  return rtf.format(-Math.round(diff / 86_400_000), 'day')
}

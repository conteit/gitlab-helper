import { useEffect, useState } from 'react'
import { relativeTime } from '../lib/relative-time'

/**
 * Returns a live-updating relative time string that refreshes on an
 * interval appropriate to the age of the timestamp:
 *   < 1 min  → every 10s
 *   < 1 hour → every 30s
 *   else     → every 60s
 */
export function useRelativeTime(isoString: string | null): string | null {
  const [, tick] = useState(0)

  useEffect(() => {
    if (!isoString) return

    function interval(): number {
      const age = Date.now() - new Date(isoString!).getTime()
      if (age < 60_000) return 10_000
      if (age < 3_600_000) return 30_000
      return 60_000
    }

    const id = setInterval(() => tick((n) => n + 1), interval())
    return () => clearInterval(id)
  }, [isoString, tick])

  if (!isoString) return null
  return relativeTime(isoString)
}

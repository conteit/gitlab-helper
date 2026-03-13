import { useEffect, useState } from 'react'
import { relativeTime } from '../lib/relative-time'

/**
 * Returns a live-updating relative time string that refreshes on an
 * interval appropriate to the age of the timestamp:
 *   < 1 min  → every 10s
 *   < 1 hour → every 30s
 *   else     → every 60s
 *
 * The interval is re-evaluated on each tick so it adapts as the timestamp
 * ages (e.g. transitions from 10s to 30s once the action is > 1 minute old).
 */
export function useRelativeTime(isoString: string | null): string | null {
  const [counter, setCounter] = useState(0)

  useEffect(() => {
    if (!isoString) return

    function getInterval(): number {
      const age = Date.now() - new Date(isoString!).getTime()
      if (age < 60_000) return 10_000
      if (age < 3_600_000) return 30_000
      return 60_000
    }

    // Schedule the next tick using the interval appropriate for the current age.
    // Using setTimeout (re-scheduled on each tick) instead of setInterval means
    // the delay is recalculated every time, so it adapts as the timestamp ages.
    // deps include `counter` (not `setCounter`) so each tick schedules the next one.
    const id = setTimeout(() => setCounter((n) => n + 1), getInterval())
    return () => clearTimeout(id)
  }, [isoString, counter])

  if (!isoString) return null
  return relativeTime(isoString)
}

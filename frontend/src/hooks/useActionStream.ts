import { useEffect, useRef, useState } from 'react'

interface StatusUpdateEvent {
  actionId: number
  status: string
  updatedAt: string
}

/**
 * Subscribes to the SSE stream at /api/actions/stream and calls onUpdate
 * whenever a status update event arrives.
 *
 * IMPORTANT: The caller MUST stabilize onUpdate with useCallback to avoid
 * creating a new EventSource on every render. The dependency array here is []
 * (one EventSource per mount), so onUpdate is captured via a ref to avoid
 * stale closure issues without triggering re-subscription.
 */
export function useActionStream(
  onUpdate: (actionId: number, status: string, updatedAt: string) => void,
): { connected: boolean; hasConnected: boolean } {
  const [connected, setConnected] = useState(false)
  const [hasConnected, setHasConnected] = useState(false)

  // Keep onUpdate current via ref so the EventSource message handler never goes stale
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => {
    onUpdateRef.current = onUpdate
  })

  useEffect(() => {
    const eventSource = new EventSource('/api/actions/stream')

    eventSource.onopen = () => {
      setHasConnected(true)
      setConnected(true)
    }

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string) as StatusUpdateEvent
        onUpdateRef.current(data.actionId, data.status, data.updatedAt)
      } catch {
        // Ignore malformed events
      }
    }

    eventSource.onerror = () => {
      // Set disconnected but do NOT close — browser auto-reconnects EventSource
      setConnected(false)
    }

    return () => {
      eventSource.close()
    }
  }, []) // One EventSource per mount — onUpdate captured via ref

  return { connected, hasConnected }
}

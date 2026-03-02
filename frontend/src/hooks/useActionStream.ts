import { useEffect, useRef, useState } from 'react'

interface StatusUpdateEvent {
  actionId: number
  status: string
  updatedAt: string
}

/**
 * Subscribes to the SSE stream at /api/actions/stream and calls onUpdate
 * whenever a status update event arrives. Also handles permissions-changed
 * events by calling the optional onPermissionsChanged callback.
 *
 * IMPORTANT: The caller MUST stabilize onUpdate with useCallback to avoid
 * creating a new EventSource on every render. The dependency array here is []
 * (one EventSource per mount), so onUpdate is captured via a ref to avoid
 * stale closure issues without triggering re-subscription.
 */
export function useActionStream(
  onUpdate: (actionId: number, status: string, updatedAt: string) => void,
  onPermissionsChanged?: () => void,
): { connected: boolean; hasConnected: boolean } {
  const [connected, setConnected] = useState(false)
  const [hasConnected, setHasConnected] = useState(false)

  // Keep onUpdate current via ref so the EventSource message handler never goes stale
  const onUpdateRef = useRef(onUpdate)
  useEffect(() => {
    onUpdateRef.current = onUpdate
  })

  // Keep onPermissionsChanged current via ref
  const onPermissionsChangedRef = useRef(onPermissionsChanged)
  useEffect(() => {
    onPermissionsChangedRef.current = onPermissionsChanged
  })

  useEffect(() => {
    const eventSource = new EventSource('/api/actions/stream')

    eventSource.onopen = () => {
      setHasConnected(true)
      setConnected(true)
    }

    eventSource.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string)
        if (data && typeof data === 'object' && 'type' in data && data.type === 'permissions-changed') {
          onPermissionsChangedRef.current?.()
          return
        }
        const update = data as StatusUpdateEvent
        onUpdateRef.current(update.actionId, update.status, update.updatedAt)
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

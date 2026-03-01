import { useState, useEffect, useRef, useCallback } from 'react'
import { ChevronDown, ChevronRight, Activity, User, Key, Zap, X } from 'lucide-react'
import { relativeTime } from '../../lib/relative-time'
import { cn } from '../../lib/utils'

interface AuditLogItem {
  id: number
  occurred_at: string
  user_id: number | null
  username: string | null
  action: string
  detail: unknown
}

interface AuditLogResponse {
  items: AuditLogItem[]
  nextCursor: number | null
  hasMore: boolean
}

interface UserOption {
  id: number
  username: string
}

const ACTION_TYPES = [
  'action.triggered',
  'action.created',
  'action.updated',
  'action.deleted',
  'user.created',
  'user.updated',
  'user.password_changed',
  'permission.granted',
  'permission.revoked',
  'auth.login',
  'auth.logout',
  'auth.failed',
]

function actionIcon(action: string) {
  if (action.startsWith('action.')) return Zap
  if (action.startsWith('user.') || action.startsWith('auth.')) return User
  if (action.startsWith('permission.')) return Key
  return Activity
}

function ActionBadge({ action }: { action: string }) {
  const colorMap: Record<string, string> = {
    'action.triggered': 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400',
    'action.created': 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    'action.updated': 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
    'action.deleted': 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
    'permission.granted': 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
    'permission.revoked': 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
    'auth.login': 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400',
    'auth.logout': 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
    'auth.failed': 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  }
  const cls =
    colorMap[action] ?? 'bg-secondary text-secondary-foreground'

  return (
    <span className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium', cls)}>
      {action}
    </span>
  )
}

function AuditLogRow({ item }: { item: AuditLogItem }) {
  const [expanded, setExpanded] = useState(false)
  const Icon = actionIcon(item.action)

  // detail may arrive as a pre-parsed object or a JSON string
  let parsedDetail: unknown = null
  let detailText = ''
  if (item.detail != null) {
    if (typeof item.detail === 'string') {
      detailText = item.detail
      try { parsedDetail = JSON.parse(item.detail) } catch { /* plain text */ }
    } else {
      parsedDetail = item.detail
      detailText = JSON.stringify(item.detail)
    }
  }

  return (
    <div className="border-b border-border last:border-0">
      <div className="flex items-start gap-3 px-4 py-3 hover:bg-muted/30 transition-colors">
        {/* Icon */}
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-foreground">
              {item.username ?? 'System'}
            </span>
            <ActionBadge action={item.action} />
          </div>

          {/* Detail line */}
          {detailText && (
            <div className="flex items-start gap-1">
              <p
                className={cn(
                  'text-xs text-muted-foreground',
                  !expanded && 'line-clamp-1',
                )}
              >
                {parsedDetail != null
                  ? expanded
                    ? JSON.stringify(parsedDetail, null, 2)
                    : detailText.split('\n')[0]
                  : detailText}
              </p>
              {(detailText.length > 80 || parsedDetail != null) && (
                <button
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
                  title={expanded ? 'Collapse' : 'Expand detail'}
                >
                  {expanded ? (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}

          {expanded && parsedDetail != null && (
            <pre className="mt-1 overflow-x-auto rounded bg-muted px-3 py-2 text-xs text-foreground">
              {JSON.stringify(parsedDetail, null, 2)}
            </pre>
          )}
        </div>

        {/* Timestamp */}
        <time
          dateTime={item.occurred_at}
          title={new Date(item.occurred_at).toLocaleString()}
          className="shrink-0 text-xs text-muted-foreground"
        >
          {relativeTime(item.occurred_at)}
        </time>
      </div>
    </div>
  )
}

export function AdminAuditLogPage() {
  const [items, setItems] = useState<AuditLogItem[]>([])
  const [nextCursor, setNextCursor] = useState<number | null>(null)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const [initialLoad, setInitialLoad] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [userOptions, setUserOptions] = useState<UserOption[]>([])
  const [filterUserId, setFilterUserId] = useState('')
  const [filterActionType, setFilterActionType] = useState('')
  const [filterDateFrom, setFilterDateFrom] = useState('')
  const [filterDateTo, setFilterDateTo] = useState('')

  const sentinelRef = useRef<HTMLDivElement | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Stable refs for filter state (used in intersection observer callback)
  const stateRef = useRef({ hasMore, loading, nextCursor })
  stateRef.current = { hasMore, loading, nextCursor }

  // Load user options for filter dropdown
  useEffect(() => {
    fetch('/api/admin/users')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as UserOption[]
        setUserOptions(data)
      })
      .catch(() => {
        // filter dropdown is non-critical; ignore errors
      })
  }, [])

  const fetchPage = useCallback(
    async (cursor: number | null, isReset: boolean) => {
      setLoading(true)
      setError(null)

      try {
        const params = new URLSearchParams()
        params.set('limit', '50')
        if (cursor !== null) params.set('cursor', String(cursor))
        if (filterUserId) params.set('user_id', filterUserId)
        if (filterActionType) params.set('action_type', filterActionType)
        if (filterDateFrom) params.set('date_from', filterDateFrom)
        if (filterDateTo) params.set('date_to', filterDateTo)

        const res = await fetch(`/api/admin/audit-log?${params.toString()}`)
        if (!res.ok) throw new Error(`Failed to load audit log: ${res.status}`)

        const data = (await res.json()) as AuditLogResponse

        if (isReset) {
          setItems(data.items)
        } else {
          setItems((prev) => [...prev, ...data.items])
        }
        setNextCursor(data.nextCursor)
        setHasMore(data.hasMore)
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load audit log')
      } finally {
        setLoading(false)
        if (isReset) setInitialLoad(false)
      }
    },
    [filterUserId, filterActionType, filterDateFrom, filterDateTo],
  )

  // Initial and filter-change fetch (debounced)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setItems([])
      setNextCursor(null)
      setHasMore(true)
      setInitialLoad(true)
      void fetchPage(null, true)
    }, 300)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [fetchPage])

  // Infinite scroll via IntersectionObserver
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (entry?.isIntersecting && stateRef.current.hasMore && !stateRef.current.loading) {
          void fetchPage(stateRef.current.nextCursor, false)
        }
      },
      { rootMargin: '200px' },
    )

    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [fetchPage])

  const clearFilters = () => {
    setFilterUserId('')
    setFilterActionType('')
    setFilterDateFrom('')
    setFilterDateTo('')
  }

  const hasFilters = filterUserId || filterActionType || filterDateFrom || filterDateTo

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Audit Log</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Review all user and system activity.
        </p>
      </div>

      {/* Filter bar */}
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/30 p-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">User</label>
          <select
            value={filterUserId}
            onChange={(e) => setFilterUserId(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">All users</option>
            {userOptions.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.username}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">Action type</label>
          <select
            value={filterActionType}
            onChange={(e) => setFilterActionType(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="">All actions</option>
            {ACTION_TYPES.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">From</label>
          <input
            type="date"
            value={filterDateFrom}
            onChange={(e) => setFilterDateFrom(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">To</label>
          <input
            type="date"
            value={filterDateTo}
            onChange={(e) => setFilterDateTo(e.target.value)}
            className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        {hasFilters && (
          <button
            onClick={clearFilters}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-md bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Audit log list */}
      <div className="rounded-lg border border-border bg-background">
        {initialLoad && loading ? (
          <div className="space-y-0 divide-y divide-border">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3 px-4 py-3">
                <div className="mt-0.5 h-6 w-6 shrink-0 animate-pulse rounded-full bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                </div>
                <div className="h-3 w-16 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        ) : items.length === 0 && !loading ? (
          <div className="px-4 py-12 text-center">
            <Activity className="mx-auto mb-2 h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">
              {hasFilters
                ? 'No audit log entries found matching your filters.'
                : 'No audit log entries found.'}
            </p>
          </div>
        ) : (
          <>
            {items.map((item) => (
              <AuditLogRow key={item.id} item={item} />
            ))}

            {/* Loading indicator for next page */}
            {loading && !initialLoad && (
              <div className="flex items-center justify-center gap-2 px-4 py-4 text-sm text-muted-foreground">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-foreground" />
                Loading more...
              </div>
            )}

            {/* End of list message */}
            {!hasMore && items.length > 0 && (
              <div className="px-4 py-4 text-center text-xs text-muted-foreground">
                End of audit log
              </div>
            )}
          </>
        )}
      </div>

      {/* Sentinel for IntersectionObserver */}
      <div ref={sentinelRef} className="h-1" aria-hidden="true" />
    </div>
  )
}

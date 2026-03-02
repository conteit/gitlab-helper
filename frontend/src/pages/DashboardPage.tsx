import { useCallback, useEffect, useState } from 'react'
import { Inbox, X } from 'lucide-react'
import { ActionCard, type DashboardAction } from '../components/dashboard/ActionCard'
import { ActionGroup } from '../components/dashboard/ActionGroup'
import { ConnectionBanner } from '../components/dashboard/ConnectionBanner'
import {
  DashboardControls,
  loadPreferences,
  type GroupMode,
  type SortMode,
} from '../components/dashboard/DashboardControls'
import { useActionStream } from '../hooks/useActionStream'
import { useAppConfig } from '../hooks/useAppConfig'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { useAuth } from '../context/AuthContext'

function sortActions(actions: DashboardAction[], sortBy: SortMode): DashboardAction[] {
  const statusOrder: Record<string, number> = {
    failed: 0,
    canceled: 0,
    running: 1,
    pending: 1,
    preparing: 1,
    created: 1,
    triggered: 1,
    success: 2,
  }

  return [...actions].sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name)
      case 'last_triggered': {
        if (!a.last_triggered_at && !b.last_triggered_at) return 0
        if (!a.last_triggered_at) return 1
        if (!b.last_triggered_at) return -1
        return new Date(b.last_triggered_at).getTime() - new Date(a.last_triggered_at).getTime()
      }
      case 'status': {
        const aOrder = a.last_status ? (statusOrder[a.last_status] ?? 3) : 4
        const bOrder = b.last_status ? (statusOrder[b.last_status] ?? 3) : 4
        return aOrder - bOrder
      }
      default:
        return 0
    }
  })
}

function groupActions(
  actions: DashboardAction[],
  groupBy: GroupMode,
): Array<{ groupId: string; groupName: string; items: DashboardAction[] }> {
  if (groupBy === 'flat') {
    return [{ groupId: '_flat', groupName: '', items: actions }]
  }

  const map = new Map<string, DashboardAction[]>()
  for (const action of actions) {
    const key =
      groupBy === 'project'
        ? (action.gitlab_project_name ?? 'Unknown Project')
        : (action.category ?? 'Uncategorized')
    const group = map.get(key) ?? []
    group.push(action)
    map.set(key, group)
  }

  // Merge single-item groups into "Other"
  const multiGroups: Array<[string, DashboardAction[]]> = []
  const otherItems: DashboardAction[] = []
  for (const [name, items] of map) {
    if (items.length === 1) {
      otherItems.push(...items)
    } else {
      multiGroups.push([name, items])
    }
  }

  const result = multiGroups
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, items]) => ({
      groupId: `${groupBy}-${name}`,
      groupName: name,
      items,
    }))

  if (otherItems.length > 0) {
    result.push({ groupId: `${groupBy}-_other`, groupName: 'Other', items: otherItems })
  }

  return result
}

export function DashboardPage() {
  const prefs = loadPreferences()
  const { user } = useAuth()
  const isAdmin = user?.is_admin ?? false
  const { gitlab_url: gitlabBaseUrl } = useAppConfig()

  const [actions, setActions] = useState<DashboardAction[]>([])
  const [loading, setLoading] = useState(true)
  const { showBanner: showInstallBanner, install: installPwa, dismiss: dismissInstallBanner } = useInstallPrompt()
  const [triggeringIds, setTriggeringIds] = useState<Set<number>>(new Set())
  const [justFailedIds, setJustFailedIds] = useState<Map<number, ReturnType<typeof setTimeout>>>(new Map())
  const [groupBy, setGroupBy] = useState<GroupMode>(prefs.groupBy)
  const [sortBy, setSortBy] = useState<SortMode>(prefs.sortBy)
  const [compact, setCompact] = useState<boolean>(prefs.compact)

  // Fetch initial action list
  useEffect(() => {
    fetch('/api/actions')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<DashboardAction[]>
      })
      .then((data) => setActions(data))
      .catch(() => {
        // On error leave actions empty — user sees empty state
      })
      .finally(() => setLoading(false))
  }, [])

  // SSE status update handler — stabilized with useCallback so useActionStream doesn't re-subscribe
  const handleStatusUpdate = useCallback((actionId: number, status: string, updatedAt: string) => {
    setActions((prev) =>
      prev.map((a) => {
        if (a.id !== actionId) return a
        const update: Partial<typeof a> = { last_status: status, updated_at: updatedAt }
        if (status === 'triggered') update.last_triggered_at = updatedAt
        return { ...a, ...update }
      }),
    )

    if (status === 'failed' || status === 'canceled') {
      setJustFailedIds((prev) => {
        const next = new Map(prev)
        const existing = next.get(actionId)
        if (existing) clearTimeout(existing)
        next.set(
          actionId,
          setTimeout(() => {
            setJustFailedIds((p) => {
              const n = new Map(p)
              n.delete(actionId)
              return n
            })
          }, 500),
        )
        return next
      })
    }
  }, [])

  // Re-fetch action list when an admin changes permissions (SSE permissions-changed event)
  const handlePermissionsChanged = useCallback(() => {
    fetch('/api/actions')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<DashboardAction[]>
      })
      .then((data) => setActions(data))
      .catch(() => {
        // Silently ignore — user still sees their current action list
      })
  }, [])

  const { connected, hasConnected } = useActionStream(handleStatusUpdate, handlePermissionsChanged)

  // Trigger handler
  async function handleTrigger(actionId: number) {
    setTriggeringIds((prev) => new Set(prev).add(actionId))
    try {
      const res = await fetch(`/api/actions/${actionId}/trigger`, { method: 'POST' })
      if (res.ok) {
        setActions((prev) =>
          prev.map((a) =>
            a.id === actionId ? { ...a, last_status: 'triggered' } : a,
          ),
        )
      } else {
        console.error(`Trigger failed for action ${actionId}: HTTP ${res.status}`)
      }
    } catch (err) {
      console.error(`Trigger error for action ${actionId}:`, err)
    } finally {
      setTriggeringIds((prev) => {
        const next = new Set(prev)
        next.delete(actionId)
        return next
      })
    }
  }

  // Loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <p className="text-muted-foreground text-sm">Loading...</p>
      </div>
    )
  }

  // Empty state (admins never see this — they always have access to all actions)
  if (actions.length === 0 && !isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center space-y-4">
        <Inbox className="h-12 w-12 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">
            You don&apos;t have any actions yet.
          </h2>
          <p className="text-sm text-muted-foreground">Ask your admin to grant you access.</p>
        </div>
      </div>
    )
  }

  const groups = groupActions(actions, groupBy)

  return (
    <div className="space-y-4">
      {/* SSE connection banner */}
      {hasConnected && <ConnectionBanner connected={connected} />}

      {/* PWA install banner */}
      {showInstallBanner && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-800">
          <span>Install GitLab Helper for quick access from your home screen.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={installPwa}
              className="rounded-md bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
            >
              Install
            </button>
            <button
              type="button"
              onClick={dismissInstallBanner}
              className="text-blue-400 hover:text-blue-600 transition-colors"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Controls bar */}
      <DashboardControls
        groupBy={groupBy}
        onGroupByChange={setGroupBy}
        sortBy={sortBy}
        onSortByChange={setSortBy}
        compact={compact}
        onCompactChange={setCompact}
      />

      {/* Action grid */}
      {groupBy === 'flat' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortActions(groups[0]?.items ?? [], sortBy).map((action) => (
            <ActionCard
              key={action.id}
              action={action}
              compact={compact}
              gitlabBaseUrl={gitlabBaseUrl}
              onTrigger={handleTrigger}
              isTriggering={triggeringIds.has(action.id)}
              justFailed={justFailedIds.has(action.id)}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((group) => (
            <ActionGroup
              key={group.groupId}
              groupId={group.groupId}
              groupName={group.groupName}
              actionCount={group.items.length}
            >
              {sortActions(group.items, sortBy).map((action) => (
                <ActionCard
                  key={action.id}
                  action={action}
                  compact={compact}
                  gitlabBaseUrl={gitlabBaseUrl}
                  onTrigger={handleTrigger}
                  isTriggering={triggeringIds.has(action.id)}
                  justFailed={justFailedIds.has(action.id)}
                />
              ))}
            </ActionGroup>
          ))}
        </div>
      )}
    </div>
  )
}

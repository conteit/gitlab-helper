import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router'
import { Plus, Pencil, Trash2, Zap, Users, ChevronDown, ChevronUp } from 'lucide-react'
import { relativeTime } from '../../lib/relative-time'
import { cn } from '../../lib/utils'

interface AdminAction {
  id: number
  name: string
  description: string | null
  type: 'scheduled_pipeline' | 'manual_job'
  gitlab_project_id: number
  pipeline_schedule_id: number | null
  gitlab_job_name: string | null
  gitlab_ref: string | null
  active: boolean
  last_triggered_at: string | null
  trigger_count: number
  last_status: string | null
  permission_count?: number
}

interface AdminUser {
  id: number
  username: string
  display_name: string | null
  is_active: number
  is_admin: number
  auth_source: 'local' | 'ldap'
}

interface ActionGrantee {
  user_id: number
  username: string
  display_name: string
  user_is_active: number
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return <span className="text-xs text-muted-foreground">—</span>

  const styles: Record<string, string> = {
    success: 'bg-green-100 text-green-800',
    failed: 'bg-red-100 text-red-800',
    running: 'bg-blue-100 text-blue-800',
    pending: 'bg-yellow-100 text-yellow-800',
    canceled: 'bg-gray-100 text-gray-600',
  }
  const cls = styles[status] ?? 'bg-gray-100 text-gray-600'
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium capitalize ${cls}`}>
      {status}
    </span>
  )
}

function TypeBadge({ type }: { type: 'scheduled_pipeline' | 'manual_job' }) {
  return (
    <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${
      type === 'scheduled_pipeline'
        ? 'bg-purple-100 text-purple-800'
        : 'bg-orange-100 text-orange-800'
    }`}>
      {type === 'scheduled_pipeline' ? 'Schedule' : 'Manual Job'}
    </span>
  )
}

function SkeletonRow() {
  return (
    <tr>
      {[1, 2, 3, 4, 5, 6, 7].map((i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 rounded bg-muted animate-pulse" />
        </td>
      ))}
    </tr>
  )
}

interface ActionPermissionPanelProps {
  actionId: number
  onClose: () => void
  onCountChange: (delta: number) => void
  onCountSet: (count: number) => void
}

function ActionPermissionPanel({ actionId, onClose, onCountChange, onCountSet }: ActionPermissionPanelProps) {
  const [allUsers, setAllUsers] = useState<AdminUser[]>([])
  const [grantedIds, setGrantedIds] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<number | null>(null)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userSearch, setUserSearch] = useState('')

  const onCountSetRef = useRef(onCountSet)
  onCountSetRef.current = onCountSet

  useEffect(() => {
    let cancelled = false
    async function loadData() {
      setLoading(true)
      setError(null)
      try {
        const [usersRes, granteesRes] = await Promise.all([
          fetch('/api/admin/users'),
          fetch(`/api/admin/permissions/action/${actionId}`),
        ])

        if (!usersRes.ok || !granteesRes.ok) {
          throw new Error('Failed to load permissions data')
        }

        const users = (await usersRes.json()) as AdminUser[]
        const grantees = (await granteesRes.json()) as ActionGrantee[]

        if (!cancelled) {
          setAllUsers(users.filter((u) => !u.is_admin))
          const granted = new Set(grantees.map((g) => g.user_id))
          setGrantedIds(granted)
          onCountSetRef.current(granted.size)
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void loadData()
    return () => { cancelled = true }
  }, [actionId])

  const handleToggle = async (userId: number, currentlyGranted: boolean) => {
    setSavingId(userId)
    setError(null)
    try {
      const res = await fetch('/api/admin/permissions', {
        method: currentlyGranted ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, action_id: actionId }),
      })
      if (!res.ok) throw new Error('Failed to update permission')

      setGrantedIds((prev) => {
        const next = new Set(prev)
        if (currentlyGranted) {
          next.delete(userId)
          onCountChange(-1)
        } else {
          next.add(userId)
          onCountChange(+1)
        }
        return next
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSavingId(null)
    }
  }

  const handleBulkGrant = async (grant: boolean) => {
    setBulkSaving(true)
    setError(null)
    try {
      const targetUserIds = allUsers.map((u) => u.id)
      // Sequential per-row operations (acceptable at admin-only volume)
      for (const userId of targetUserIds) {
        const isGranted = grantedIds.has(userId)
        if (grant && !isGranted) {
          await fetch('/api/admin/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: userId, action_id: actionId }),
          })
        } else if (!grant && isGranted) {
          await fetch('/api/admin/permissions', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ user_id: userId, action_id: actionId }),
          })
        }
      }
      const next = grant ? new Set(targetUserIds) : new Set<number>()
      setGrantedIds(next)
      onCountSet(next.size)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update permissions')
    } finally {
      setBulkSaving(false)
    }
  }

  const filteredUsers = userSearch.trim()
    ? allUsers.filter(
        (u) =>
          u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
          (u.display_name?.toLowerCase().includes(userSearch.toLowerCase()) ?? false),
      )
    : allUsers

  return (
    <div className="rounded-lg border border-border bg-muted/30 p-4 min-h-[120px]">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">User Permissions</h3>
        <button
          onClick={() => { setUserSearch(''); onClose() }}
          className="text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          Close
        </button>
      </div>

      {error && (
        <div className="mb-3 rounded-md bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          Loading permissions…
        </div>
      ) : allUsers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No users found</p>
      ) : (
        <>
          <div className="mb-3">
            <input
              type="text"
              placeholder="Search users..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="mb-3 flex gap-2">
            <button
              onClick={() => void handleBulkGrant(true)}
              disabled={bulkSaving}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
            >
              Select All
            </button>
            <button
              onClick={() => void handleBulkGrant(false)}
              disabled={bulkSaving}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
            >
              Deselect All
            </button>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1">
            {/* Pinned "All admin users" row — always visible, never affected by search */}
            <div className="flex items-center gap-3 rounded-md px-3 py-2 text-sm opacity-75 cursor-not-allowed">
              <input
                type="checkbox"
                checked={true}
                disabled={true}
                readOnly
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span className="flex-1 text-foreground">All admin users</span>
              <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-primary/10 text-primary">
                Admin
              </span>
            </div>

            {filteredUsers.length === 0 ? (
              <p className="text-sm text-muted-foreground px-3 py-2">No users match your search</p>
            ) : (
              filteredUsers.map((user) => {
                const granted = grantedIds.has(user.id)
                const saving = savingId === user.id || bulkSaving
                const inactive = user.is_active === 0
                return (
                  <label
                    key={user.id}
                    className={cn(
                      'flex items-center gap-3 rounded-md px-3 py-2 text-sm',
                      inactive && 'opacity-60',
                      saving
                        ? 'cursor-not-allowed opacity-50'
                        : 'cursor-pointer hover:bg-accent/50',
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={granted}
                      disabled={saving}
                      onChange={() => void handleToggle(user.id, granted)}
                      className="h-4 w-4 rounded border-border accent-primary"
                    />
                    <span className="flex-1 text-foreground">
                      {user.username}
                      {user.display_name && (
                        <span className="ml-1 text-muted-foreground">({user.display_name})</span>
                      )}
                      {inactive && (
                        <span className="ml-1.5 text-xs text-muted-foreground italic">(inactive)</span>
                      )}
                    </span>
                  </label>
                )
              })
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function AdminActionsPage() {
  const [actions, setActions] = useState<AdminAction[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedActionId, setExpandedActionId] = useState<number | null>(null)

  const fetchActions = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/actions')
      if (!res.ok) throw new Error(`Failed to load actions: ${res.status}`)
      const data = await res.json() as AdminAction[]
      setActions(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load actions')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchActions()
  }, [fetchActions])

  const handleDelete = async (action: AdminAction) => {
    if (!window.confirm(`Delete action "${action.name}"? This cannot be undone.`)) return
    try {
      const res = await fetch(`/api/admin/actions/${action.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(`Delete failed: ${res.status}`)
      setActions((prev) => prev.filter((a) => a.id !== action.id))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Delete failed')
    }
  }

  const handlePermissionCountChange = (actionId: number, delta: number) => {
    setActions((prev) =>
      prev.map((a) =>
        a.id === actionId
          ? { ...a, permission_count: (a.permission_count ?? 0) + delta }
          : a,
      ),
    )
  }

  const handlePermissionCountSet = useCallback((actionId: number, count: number) => {
    setActions((prev) =>
      prev.map((a) =>
        a.id === actionId ? { ...a, permission_count: count } : a,
      ),
    )
  }, [])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Actions</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Configure GitLab pipeline actions that users can trigger.
          </p>
        </div>
        <Link
          to="/admin/actions/new"
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Action
        </Link>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-border bg-background overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Name</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Type</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Status</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Last Triggered</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Count</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Users</th>
              <th className="px-4 py-3 text-right font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <>
                <SkeletonRow />
                <SkeletonRow />
                <SkeletonRow />
              </>
            ) : actions.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Zap className="h-8 w-8" aria-hidden="true" />
                    <p className="text-sm font-medium">No actions configured yet.</p>
                    <p className="text-xs">Create an action to allow users to trigger GitLab pipelines.</p>
                  </div>
                </td>
              </tr>
            ) : (
              actions.flatMap((action) => {
                const isExpanded = expandedActionId === action.id
                const rows: React.ReactNode[] = [
                  <tr
                    key={`action-${action.id}`}
                    className={cn(
                      'transition-colors',
                      isExpanded ? 'bg-muted/20' : 'hover:bg-muted/20',
                    )}
                  >
                    <td className="px-4 py-3">
                      <div>
                        <span className="font-medium text-foreground">{action.name}</span>
                        {action.description && (
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                            {action.description}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <TypeBadge type={action.type} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={action.last_status} />
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {action.last_triggered_at ? (
                        <span
                          title={new Date(action.last_triggered_at).toLocaleString()}
                          className="cursor-default"
                        >
                          {relativeTime(action.last_triggered_at)}
                        </span>
                      ) : (
                        <span>Never</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {action.trigger_count}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => setExpandedActionId(isExpanded ? null : action.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors"
                        title="Manage user permissions"
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        {action.permission_count !== undefined ? (
                          <span>{action.permission_count}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/admin/actions/${action.id}/edit`}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                          title="Edit action"
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          <span className="sr-only">Edit</span>
                        </Link>
                        <button
                          onClick={() => void handleDelete(action)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                          title="Delete action"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          <span className="sr-only">Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>,
                ]

                if (isExpanded) {
                  rows.push(
                    <tr key={`perm-${action.id}`}>
                      <td colSpan={7} className="px-4 pb-4 pt-2">
                        <ActionPermissionPanel
                          actionId={action.id}
                          onClose={() => setExpandedActionId(null)}
                          onCountChange={(delta) => handlePermissionCountChange(action.id, delta)}
                          onCountSet={(count) => handlePermissionCountSet(action.id, count)}
                        />
                      </td>
                    </tr>,
                  )
                }

                return rows
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

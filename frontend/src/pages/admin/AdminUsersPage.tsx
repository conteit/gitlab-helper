import { useState, useEffect, useCallback } from 'react'
import { Shield, ShieldOff, UserCheck, UserX, Settings2, ChevronDown, ChevronUp, Key } from 'lucide-react'
import { cn } from '../../lib/utils'
import { useAuth } from '../../context/AuthContext'

interface AdminUser {
  id: number
  username: string
  display_name: string | null
  is_admin: boolean
  is_active: boolean
  auth_source: 'local' | 'ldap'
  created_at: string
  permission_count: number
  is_protected: boolean
}

interface Action {
  id: number
  name: string
  type: 'scheduled_pipeline' | 'manual_job'
  is_active: boolean
}

interface UserPermission {
  action_id: number
  action_name: string
  action_type: 'scheduled_pipeline' | 'manual_job'
  action_is_active: boolean
}

function Badge({
  children,
  variant = 'default',
}: {
  children: React.ReactNode
  variant?: 'default' | 'success' | 'danger' | 'muted' | 'admin'
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
        variant === 'default' && 'bg-secondary text-secondary-foreground',
        variant === 'success' && 'bg-green-600 text-white',
        variant === 'danger' && 'bg-red-600 text-white',
        variant === 'muted' && 'bg-muted text-muted-foreground',
        variant === 'admin' && 'bg-primary/10 text-primary',
      )}
    >
      {children}
    </span>
  )
}

function SkeletonRow() {
  return (
    <tr className="border-b border-border">
      {Array.from({ length: 7 }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <div
            className="h-4 rounded bg-muted animate-pulse"
            style={{ width: `${60 + (i * 17) % 40}%` }}
          />
        </td>
      ))}
    </tr>
  )
}

interface PermissionPanelProps {
  user: AdminUser
  onClose: () => void
  onPermissionCountChange: (userId: number, count: number) => void
}

function PermissionPanel({ user, onClose, onPermissionCountChange }: PermissionPanelProps) {
  const [allActions, setAllActions] = useState<Action[]>([])
  const [grantedIds, setGrantedIds] = useState<Set<number>>(new Set())
  const [loadingActions, setLoadingActions] = useState(true)
  const [savingId, setSavingId] = useState<number | null>(null)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [permSearch, setPermSearch] = useState('')

  const loadPermissions = useCallback(async () => {
    setLoadingActions(true)
    setError(null)
    try {
      const [actionsRes, permsRes] = await Promise.all([
        fetch('/api/admin/actions'),
        fetch(`/api/admin/permissions/user/${user.id}`),
      ])

      if (!actionsRes.ok || !permsRes.ok) {
        throw new Error('Failed to load permissions data')
      }

      const actions = (await actionsRes.json()) as Action[]
      const perms = (await permsRes.json()) as UserPermission[]

      setAllActions(actions)
      setGrantedIds(new Set(perms.map((p) => p.action_id)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setLoadingActions(false)
    }
  }, [user.id])

  useEffect(() => {
    void loadPermissions()
  }, [loadPermissions])

  const handleToggle = async (actionId: number, currentlyGranted: boolean) => {
    setSavingId(actionId)
    setError(null)
    try {
      const res = await fetch('/api/admin/permissions', {
        method: currentlyGranted ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.id, action_id: actionId }),
      })
      if (!res.ok) throw new Error('Failed to update permission')

      setGrantedIds((prev) => {
        const next = new Set(prev)
        if (currentlyGranted) {
          next.delete(actionId)
        } else {
          next.add(actionId)
        }
        onPermissionCountChange(user.id, next.size)
        return next
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setSavingId(null)
    }
  }

  const handleBulk = async (grant: boolean) => {
    setBulkSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/permissions/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user.id,
          action_ids: allActions.map((a) => a.id),
          grant,
        }),
      })
      if (!res.ok) throw new Error('Failed to update permissions')

      const next = grant ? new Set(allActions.map((a) => a.id)) : new Set<number>()
      setGrantedIds(next)
      onPermissionCountChange(user.id, next.size)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to save')
    } finally {
      setBulkSaving(false)
    }
  }

  const filteredActions = permSearch.trim()
    ? allActions.filter((a) => a.name.toLowerCase().includes(permSearch.toLowerCase()))
    : allActions

  return (
    <tr>
      <td colSpan={7} className="px-4 pb-4 pt-2">
        <div className="rounded-lg border border-border bg-muted/30 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">
              Permissions for {user.display_name ?? user.username}
            </h3>
            <button
              onClick={() => { setPermSearch(''); onClose() }}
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

          {loadingActions ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-8 animate-pulse rounded bg-muted" />
              ))}
            </div>
          ) : allActions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No actions configured</p>
          ) : (
            <>
              <div className="mb-3">
                <input
                  type="text"
                  placeholder="Search actions..."
                  value={permSearch}
                  onChange={(e) => setPermSearch(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="mb-3 flex gap-2">
                <button
                  onClick={() => void handleBulk(true)}
                  disabled={bulkSaving}
                  className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
                >
                  Select All
                </button>
                <button
                  onClick={() => void handleBulk(false)}
                  disabled={bulkSaving}
                  className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-50 transition-colors"
                >
                  Deselect All
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto space-y-1">
                {filteredActions.length === 0 ? (
                  <p className="text-sm text-muted-foreground px-3 py-2">No actions match your search</p>
                ) : (
                  filteredActions.map((action) => {
                    const granted = grantedIds.has(action.id)
                    const saving = savingId === action.id || bulkSaving
                    return (
                      <label
                        key={action.id}
                        className={cn(
                          'flex items-center gap-3 rounded-md px-3 py-2 text-sm',
                          saving
                            ? 'cursor-not-allowed opacity-50'
                            : 'cursor-pointer hover:bg-accent/50',
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={granted}
                          disabled={saving}
                          onChange={() => void handleToggle(action.id, granted)}
                          className="h-4 w-4 rounded border-border accent-primary"
                        />
                        <span className="flex-1 text-foreground">{action.name}</span>
                        <Badge variant={action.type === 'scheduled_pipeline' ? 'default' : 'muted'}>
                          {action.type === 'scheduled_pipeline' ? 'Schedule' : 'Manual'}
                        </Badge>
                        {!action.is_active && <Badge variant="danger">Inactive</Badge>}
                      </label>
                    )
                  })
                )}
              </div>
            </>
          )}
        </div>
      </td>
    </tr>
  )
}

interface ResetPasswordDialogProps {
  user: AdminUser
  onClose: () => void
}

function ResetPasswordDialog({ user, onClose }: ResetPasswordDialogProps) {
  const [resetPassword, setResetPassword] = useState('')
  const [generatedPassword, setGeneratedPassword] = useState<string | null>(null)
  const [isResetting, setIsResetting] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const handleGenerate = async () => {
    setIsResetting(true)
    setError(null)
    setGeneratedPassword(null)
    setCopied(false)
    try {
      const res = await fetch(`/api/auth/reset-password/${user.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'random' }),
      })
      if (!res.ok) {
        const body = (await res.json()) as { error?: string }
        throw new Error(body.error ?? 'Failed to generate password')
      }
      const { temporary_password } = (await res.json()) as { temporary_password: string }

      try {
        await navigator.clipboard.writeText(temporary_password)
        setCopied(true)
        setSuccessMessage('Password reset. Copied to clipboard!')
        setTimeout(() => onClose(), 2000)
      } catch {
        // Clipboard unavailable — show password for manual copy
        setGeneratedPassword(temporary_password)
        setSuccessMessage('Password reset. Copy it manually below.')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reset password')
    } finally {
      setIsResetting(false)
    }
  }

  const handleManualReset = async () => {
    if (!resetPassword) return
    setIsResetting(true)
    setError(null)
    try {
      const res = await fetch(`/api/auth/reset-password/${user.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'manual', password: resetPassword }),
      })
      if (!res.ok) {
        const body = (await res.json()) as { error?: string }
        throw new Error(body.error ?? 'Failed to reset password')
      }
      setSuccessMessage('Password reset successfully.')
      setTimeout(() => onClose(), 1500)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to reset password')
    } finally {
      setIsResetting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-6 shadow-xl">
        <h2 className="mb-1 text-base font-semibold text-foreground">
          Reset password for {user.display_name ?? user.username}
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          The user will be required to change their password on next login.
        </p>

        {error && (
          <div className="mb-4 rounded-md bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        {successMessage && !generatedPassword && (
          <div className="mb-4 rounded-md bg-green-50 dark:bg-green-900/20 px-3 py-2 text-sm text-green-700 dark:text-green-400">
            {copied && '✓ '}{successMessage}
          </div>
        )}

        {generatedPassword && (
          <div className="mb-4 rounded-md border border-border bg-muted/50 p-3">
            <p className="mb-1 text-xs font-medium text-muted-foreground">
              Clipboard unavailable — copy manually:
            </p>
            <code className="block select-all break-all text-sm font-mono text-foreground">
              {generatedPassword}
            </code>
          </div>
        )}

        <div className="mb-4">
          <label className="mb-1.5 block text-sm font-medium text-foreground">
            Generate a random password
          </label>
          <button
            onClick={() => void handleGenerate()}
            disabled={isResetting}
            className="w-full rounded-md bg-secondary px-3 py-2 text-sm font-medium text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50 transition-colors"
          >
            {isResetting ? 'Generating...' : 'Generate & Copy to Clipboard'}
          </button>
        </div>

        <div className="mb-4">
          <label className="mb-1.5 block text-sm font-medium text-foreground">
            Or set a specific password
          </label>
          <input
            type="text"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            placeholder="Enter new password"
            className="mb-2 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            onClick={() => void handleManualReset()}
            disabled={isResetting || !resetPassword}
            className="w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
          >
            {isResetting ? 'Resetting...' : 'Reset Password'}
          </button>
        </div>

        <div className="flex justify-end">
          <button
            onClick={onClose}
            disabled={isResetting}
            className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

export function AdminUsersPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedUserId, setExpandedUserId] = useState<number | null>(null)
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [resetDialogUserId, setResetDialogUserId] = useState<number | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/admin/users', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load users')
        const data = (await res.json()) as AdminUser[]
        setUsers(data)
      })
      .catch((e: unknown) => {
        if (e instanceof Error && e.name !== 'AbortError') {
          setError(e.message)
        }
      })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [])

  const handleToggle = async (
    userId: number,
    field: 'is_admin' | 'is_active',
    currentValue: boolean,
  ) => {
    const newValue = !currentValue

    if (field === 'is_admin' && currentValue) {
      if (!window.confirm('Remove admin role from this user?')) return
    }
    if (field === 'is_active' && currentValue) {
      if (
        !window.confirm(
          'Deactivate this user? Their active sessions will be invalidated immediately.',
        )
      ) {
        return
      }
    }

    setTogglingId(userId)
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: newValue }),
      })
      if (!res.ok) throw new Error('Failed to update user')
      const updated = (await res.json()) as AdminUser
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, ...updated } : u)))
      // Collapse the permission panel if the user was just promoted to admin
      if (field === 'is_admin' && newValue === true) {
        setExpandedUserId((prev) => (prev === userId ? null : prev))
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to update user')
    } finally {
      setTogglingId(null)
    }
  }

  const handlePermissionCountChange = (userId: number, count: number) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, permission_count: count } : u)))
  }

  const resetDialogUser = resetDialogUserId !== null
    ? users.find((u) => u.id === resetDialogUserId) ?? null
    : null

  return (
    <div>
      {resetDialogUser && (
        <ResetPasswordDialog
          user={resetDialogUser}
          onClose={() => setResetDialogUserId(null)}
        />
      )}

      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Users</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage user accounts, roles, and action permissions.
        </p>
      </div>

      {error && (
        <div className="mb-4 rounded-md bg-red-50 dark:bg-red-900/20 px-4 py-3 text-sm text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-border bg-background">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Username</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">
                Display Name
              </th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Auth</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Role</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Status</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Permissions</th>
              <th className="px-4 py-3 text-right font-medium text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />)
            ) : users.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-8 text-center text-sm text-muted-foreground"
                >
                  No users found
                </td>
              </tr>
            ) : (
              users.flatMap((user) => {
                const isExpanded = expandedUserId === user.id
                const isToggling = togglingId === user.id
                const isSelf = user.id === currentUser?.user_id
                const rows: React.ReactNode[] = [
                  <tr
                    key={`user-${user.id}`}
                    className={cn(
                      'border-b border-border transition-colors',
                      isExpanded ? 'bg-muted/20' : 'hover:bg-muted/30',
                    )}
                  >
                    <td className="px-4 py-3 font-medium text-foreground">
                      {user.username}
                      {isSelf && (
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">(You)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {user.display_name ?? (
                        <span className="italic text-muted-foreground/60">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={user.auth_source === 'ldap' ? 'default' : 'muted'}>
                        {user.auth_source === 'ldap' ? 'LDAP' : 'Local'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={user.is_admin ? 'admin' : 'muted'}>
                        {user.is_admin ? 'Admin' : 'User'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={user.is_active ? 'success' : 'danger'}>
                        {user.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">
                      {user.is_admin ? (
                        <span className="text-xs font-medium text-primary/80">All (admin)</span>
                      ) : (
                        user.permission_count
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {!user.is_admin && (
                        <button
                          onClick={() => setExpandedUserId(isExpanded ? null : user.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors"
                          title="Manage permissions"
                        >
                          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Permissions
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                        )}

                        {user.auth_source === 'local' && !isSelf && (
                          <button
                            onClick={() => setResetDialogUserId(user.id)}
                            title="Reset password"
                            className="rounded-md border border-border px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent transition-colors"
                          >
                            <Key className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {!user.is_protected && (
                          <button
                            onClick={() => void handleToggle(user.id, 'is_admin', user.is_admin)}
                            disabled={isToggling}
                            title={user.is_admin ? 'Remove admin role' : 'Grant admin role'}
                            className={cn(
                              'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50',
                              user.is_admin
                                ? 'border-primary/30 text-primary hover:bg-primary/10'
                                : 'border-border text-muted-foreground hover:bg-accent',
                            )}
                          >
                            {user.is_admin ? (
                              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}

                        {!user.is_protected && (
                          <button
                            onClick={() =>
                              void handleToggle(user.id, 'is_active', user.is_active)
                            }
                            disabled={isToggling}
                            title={user.is_active ? 'Deactivate user' : 'Activate user'}
                            className={cn(
                              'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50',
                              user.is_active
                                ? 'border-green-300 text-green-700 hover:bg-green-50 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-900/20'
                                : 'border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/20',
                            )}
                          >
                            {user.is_active ? (
                              <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>,
                ]

                if (isExpanded) {
                  rows.push(
                    <PermissionPanel
                      key={`perm-${user.id}`}
                      user={user}
                      onClose={() => setExpandedUserId(null)}
                      onPermissionCountChange={handlePermissionCountChange}
                    />,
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

import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router'
import { Plus, Pencil, Trash2, Zap } from 'lucide-react'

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
}

function relativeTime(dateStr: string | null): string {
  if (!dateStr) return 'Never'
  const date = new Date(dateStr)
  const nowMs = Date.now()
  const diffMs = nowMs - date.getTime()
  const diffSec = Math.floor(diffMs / 1000)

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

  if (diffSec < 60) return rtf.format(-diffSec, 'second')
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return rtf.format(-diffMin, 'minute')
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return rtf.format(-diffHr, 'hour')
  const diffDay = Math.floor(diffHr / 24)
  return rtf.format(-diffDay, 'day')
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
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <td key={i} className="px-4 py-3">
          <div className="h-4 rounded bg-muted animate-pulse" />
        </td>
      ))}
    </tr>
  )
}

export function AdminActionsPage() {
  const [actions, setActions] = useState<AdminAction[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
                <td colSpan={6} className="px-4 py-12 text-center">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Zap className="h-8 w-8" aria-hidden="true" />
                    <p className="text-sm font-medium">No actions configured yet.</p>
                    <p className="text-xs">Create an action to allow users to trigger GitLab pipelines.</p>
                  </div>
                </td>
              </tr>
            ) : (
              actions.map((action) => (
                <tr key={action.id} className="hover:bg-muted/20 transition-colors">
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
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

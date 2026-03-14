import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { X, History } from 'lucide-react'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { formatBytes } from '../../lib/format-bytes'
import { TYPE_LABELS } from '../../lib/storage-labels'

interface HealthBarExpandedProps {
  onClose: () => void
  toggleRef: React.RefObject<HTMLButtonElement | null>
}

const STATUS_COLOR: Record<string, string> = {
  green: 'text-emerald-500',
  amber: 'text-amber-500',
  red: 'text-red-500',
  unavailable: 'text-muted-foreground',
  loading: 'text-muted-foreground',
}

/**
 * HealthBarExpanded — overlay panel rendering above the collapsed bar.
 * Admin-only: rendered by HealthBar when isExpanded and user is admin.
 * Closes on Escape or click-outside.
 */
export function HealthBarExpanded({ onClose, toggleRef }: HealthBarExpandedProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  const storage = useInstanceHealthStore((s) => s.storage)
  const sidekiq = useInstanceHealthStore((s) => s.sidekiq)
  const activeCleanup = useInstanceHealthStore((s) => s.activeCleanup)

  // Close on Escape
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  // Close on click-outside — exclude the toggle button so that clicking it while
  // the panel is open doesn't trigger onClose before the button's own click
  // handler fires (which would net-cancel: close then re-open).
  useEffect(() => {
    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node
      if (
        panelRef.current && !panelRef.current.contains(target) &&
        (!toggleRef.current || !toggleRef.current.contains(target))
      ) {
        onClose()
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [onClose, toggleRef])

  // Compute max byType value for proportional bars
  const byTypeEntries = storage?.byType ? Object.entries(storage.byType) : []
  const maxByTypeBytes =
    byTypeEntries.length > 0
      ? Math.max(...byTypeEntries.map(([, v]) => v), 1)
      : 1

  // Elapsed time for active cleanup
  const cleanupElapsedSecs = activeCleanup
    ? Math.floor((Date.now() - activeCleanup.startedAt.getTime()) / 1000)
    : 0
  const cleanupElapsedLabel =
    cleanupElapsedSecs < 60
      ? `${cleanupElapsedSecs}s`
      : `${Math.floor(cleanupElapsedSecs / 60)}m ${cleanupElapsedSecs % 60}s`

  return (
    <div
      ref={panelRef}
      className="absolute bottom-full left-0 right-0 z-30 border-t border-border bg-background shadow-lg transition-all duration-200"
      role="dialog"
      aria-label="Health Bar Details"
    >
      <div className="mx-auto max-w-7xl px-4 py-4">
        {/* Header row */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-foreground">Instance Health</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => { navigate('/admin/monitoring?tab=history'); onClose() }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
              aria-label="View cleanup history"
            >
              <History className="h-3 w-3" />
              History
            </button>
            <button
              onClick={onClose}
              className="rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
              aria-label="Close health details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Responsive grid: 3 cols on lg, 1 on mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

          {/* ── Storage Breakdown ── */}
          <section aria-label="Storage breakdown">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Storage by Type
            </h3>
            {byTypeEntries.length === 0 ? (
              <p className="text-xs text-muted-foreground">No breakdown available</p>
            ) : (
              <ul className="space-y-1.5">
                {byTypeEntries.map(([key, bytes]) => (
                  <li key={key} className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground w-32 truncate shrink-0">
                      {TYPE_LABELS[key] ?? key}
                    </span>
                    <div className="relative h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary/60"
                        style={{ width: `${(bytes / maxByTypeBytes) * 100}%` }}
                      />
                    </div>
                    <span className="text-xs text-foreground w-20 text-right shrink-0">
                      {formatBytes(bytes)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ── Top Projects ── */}
          <section aria-label="Top projects by artifact size">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Top Projects (Artifacts)
            </h3>
            {!storage?.topProjects || storage.topProjects.length === 0 ? (
              <p className="text-xs text-muted-foreground">No data</p>
            ) : (
              <ol className="space-y-1.5">
                {storage.topProjects.map((proj, idx) => (
                  <li
                    key={proj.id}
                    className="flex items-center gap-2 cursor-pointer hover:bg-accent rounded-md px-1 -mx-1 transition-colors"
                    role="link"
                    onClick={() => navigate(`/admin/artifacts?projectId=${proj.id}`)}
                  >
                    <span className="text-xs text-muted-foreground w-4 shrink-0">
                      {idx + 1}.
                    </span>
                    <span className="text-xs text-foreground flex-1 truncate">
                      {proj.name}
                    </span>
                    <span className="text-xs text-foreground shrink-0">
                      {formatBytes(proj.artifactBytes)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          {/* ── Sidekiq + Active Cleanup ── */}
          <section aria-label="Sidekiq and cleanup status">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Sidekiq
            </h3>
            {!sidekiq ? (
              <p className="text-xs text-muted-foreground">No data</p>
            ) : (
              <dl className="space-y-1">
                <div className="flex justify-between">
                  <dt className="text-xs text-muted-foreground">Workers</dt>
                  <dd className={`text-xs font-medium ${STATUS_COLOR[sidekiq.status] ?? ''}`}>
                    {sidekiq.busyWorkers}/{sidekiq.totalConcurrency}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-xs text-muted-foreground">Queue Backlog</dt>
                  <dd className="text-xs font-medium text-foreground">{sidekiq.totalBacklog}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-xs text-muted-foreground">Max Latency</dt>
                  <dd className="text-xs font-medium text-foreground">
                    {sidekiq.maxLatency.toFixed(1)}s
                  </dd>
                </div>
              </dl>
            )}

            {/* Active cleanup status */}
            {activeCleanup && (
              <div className="mt-4 pt-3 border-t border-border">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                  Active Cleanup
                </h3>
                <dl className="space-y-1">
                  <div className="flex justify-between">
                    <dt className="text-xs text-muted-foreground">Project</dt>
                    <dd className="text-xs font-medium text-foreground truncate max-w-[120px]">
                      {activeCleanup.projectName}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-xs text-muted-foreground">Started by</dt>
                    <dd className="text-xs font-medium text-foreground">
                      User #{activeCleanup.startedBy}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-xs text-muted-foreground">Elapsed</dt>
                    <dd className="text-xs font-medium text-foreground">{cleanupElapsedLabel}</dd>
                  </div>
                </dl>
              </div>
            )}
          </section>

        </div>
      </div>
    </div>
  )
}

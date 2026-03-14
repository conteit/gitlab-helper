import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router'
import { CheckCircle2, Square, Info, Loader2, RefreshCw, History } from 'lucide-react'
import { useCleanupStore } from '../../stores/useCleanupStore'
import { formatBytes } from '../../lib/format-bytes'

// ─── Local helpers ────────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`
}

// ─── Component ────────────────────────────────────────────────────────────────

export function CleanupResultView() {
  const navigate = useNavigate()
  const phase = useCleanupStore((s) => s.phase)
  const summary = useCleanupStore((s) => s.summary)
  const verification = useCleanupStore((s) => s.verification)
  const projectName = useCleanupStore((s) => s.projectName)
  const artifactCount = useCleanupStore((s) => s.artifactCount)

  const [refreshCooldown, setRefreshCooldown] = useState(false)

  // Cooldown: disable refresh button for 5 seconds after click
  useEffect(() => {
    if (!refreshCooldown) return
    const timer = setTimeout(() => setRefreshCooldown(false), 5_000)
    return () => clearTimeout(timer)
  }, [refreshCooldown])

  if (phase !== 'complete' && phase !== 'aborted') return null
  if (!summary) return null

  const isAborted = phase === 'aborted'
  const remaining = artifactCount - summary.totalProcessed

  function handleRefresh() {
    if (refreshCooldown) return
    setRefreshCooldown(true)
    useCleanupStore.getState().triggerVerificationPoll()
  }

  function handleBack() {
    useCleanupStore.getState().reset()
  }

  return (
    <div className="flex flex-col gap-6">
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          {isAborted ? (
            <Square className="h-6 w-6 text-amber-500" />
          ) : (
            <CheckCircle2 className="h-6 w-6 text-green-500" />
          )}
          <h2
            className={`text-2xl font-bold ${isAborted ? 'text-amber-600' : 'text-green-600'}`}
          >
            {isAborted ? 'Cleanup Aborted' : 'Cleanup Complete'}
          </h2>
        </div>
        {projectName && (
          <p className="text-sm text-muted-foreground pl-8">{projectName}</p>
        )}
      </div>

      {/* ── Async notice — prominently displayed from first render ────── */}
      <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 dark:border-blue-900 dark:bg-blue-950/30">
        <Info className="h-4 w-4 mt-0.5 shrink-0 text-blue-500" />
        <p className="text-sm text-blue-700 dark:text-blue-300">
          GitLab statistics update asynchronously (~90 minutes). Actual storage
          values may lag behind confirmed deletions.
        </p>
      </div>

      {/* ── Summary counters ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {/* Confirmed */}
        <div className="flex flex-col gap-0.5 rounded-md border border-border bg-card px-3 py-2">
          <span className="text-xs text-muted-foreground">Confirmed</span>
          <span className="text-lg font-semibold text-green-600">
            {summary.totalConfirmed}
          </span>
        </div>

        {/* Skipped */}
        <div className="flex flex-col gap-0.5 rounded-md border border-border bg-card px-3 py-2">
          <span className="text-xs text-muted-foreground">Skipped</span>
          <span className="text-lg font-semibold text-foreground">
            {summary.totalSkipped}
          </span>
        </div>

        {/* Errored */}
        <div className="flex flex-col gap-0.5 rounded-md border border-border bg-card px-3 py-2">
          <span className="text-xs text-muted-foreground">Errored</span>
          <span className="text-lg font-semibold text-destructive">
            {summary.totalErrored}
          </span>
        </div>

        {/* Duration */}
        <div className="flex flex-col gap-0.5 rounded-md border border-border bg-card px-3 py-2">
          <span className="text-xs text-muted-foreground">Duration</span>
          <span className="text-lg font-semibold text-foreground">
            {formatDuration(summary.elapsedMs)}
          </span>
        </div>

        {/* Remaining (aborted only) */}
        {isAborted && (
          <div className="col-span-2 sm:col-span-4 flex flex-col gap-0.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-900 dark:bg-amber-950/30">
            <span className="text-xs text-muted-foreground">Remaining (unprocessed)</span>
            <span className="text-lg font-semibold text-amber-600">
              {remaining > 0 ? remaining : 0}
            </span>
          </div>
        )}
      </div>

      {/* ── Verification card ─────────────────────────────────────────────── */}
      <div className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-foreground">Storage Verification</h3>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshCooldown}
            className="flex items-center gap-1 rounded-md border border-input px-2 py-1 text-xs text-muted-foreground hover:bg-accent transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="Manually refresh storage statistics"
          >
            <RefreshCw className={`h-3 w-3 ${refreshCooldown ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-border">
          {/* Before */}
          <div className="flex flex-col gap-1 px-3 first:pl-0">
            <span className="text-xs text-muted-foreground">Before</span>
            <span className="text-base font-semibold text-foreground">
              {verification ? formatBytes(verification.beforeBytes) : '—'}
            </span>
          </div>

          {/* Expected */}
          <div className="flex flex-col gap-1 px-3">
            <span className="text-xs text-muted-foreground">Expected</span>
            <span className="text-base font-semibold text-foreground">
              {verification ? formatBytes(verification.expectedBytes) : '—'}
            </span>
          </div>

          {/* Actual */}
          <div className="flex flex-col gap-1 px-3">
            <span className="text-xs text-muted-foreground">Actual</span>
            {verification === null ? (
              <span className="text-base font-semibold text-muted-foreground">—</span>
            ) : verification.actualBytes === null ? (
              <span className="flex items-center gap-1.5 text-base font-semibold text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Polling…
              </span>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="text-base font-semibold text-foreground">
                  {formatBytes(verification.actualBytes)}
                </span>
                {verification.isVerified && (
                  <span className="rounded-full bg-green-100 px-1.5 py-0.5 text-xs font-medium text-green-700 dark:bg-green-900/40 dark:text-green-400">
                    Verified
                  </span>
                )}
                {!verification.isVerified && verification.actualBytes !== null && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Footer buttons ───────────────────────────────────────────────── */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => navigate('/admin/monitoring?tab=history')}
          className="flex items-center gap-1.5 rounded-md border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-accent transition-colors"
        >
          <History className="h-4 w-4" />
          View in History
        </button>
        <button
          type="button"
          onClick={handleBack}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          Done
        </button>
      </div>
    </div>
  )
}

import { useState, useEffect } from 'react'
import { useCleanupStore } from '../../stores/useCleanupStore'

// ─── Duration formatter ────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`
}

// ─── Rate limit countdown (local timer) ───────────────────────────────────────

function RateLimitNotice({ retryAfterMs }: { retryAfterMs: number }) {
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(retryAfterMs / 1000))

  useEffect(() => {
    setSecondsLeft(Math.ceil(retryAfterMs / 1000))

    const interval = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1))
    }, 1000)

    return () => clearInterval(interval)
  }, [retryAfterMs])

  return (
    <div className="mt-2 rounded-md bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
      Rate limited &mdash; retrying in {secondsLeft}s...
    </div>
  )
}

// ─── CleanupProgressCard ──────────────────────────────────────────────────────

export function CleanupProgressCard() {
  const progress = useCleanupStore((s) => s.progress)
  const errors = useCleanupStore((s) => s.errors)
  const rateLimitRetryAfterMs = useCleanupStore((s) => s.rateLimitRetryAfterMs)
  const projectName = useCleanupStore((s) => s.projectName)

  const [showErrors, setShowErrors] = useState(false)
  const [isAborting, setIsAborting] = useState(false)

  const processed = progress?.totalProcessed ?? 0
  const total = progress?.totalArtifacts ?? 0
  const percent = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0

  const isRateLimited = rateLimitRetryAfterMs !== null

  function handleAbort() {
    setIsAborting(true)
    void useCleanupStore.getState().requestAbort()
  }

  function handleErroredClick() {
    if (errors.length > 0) {
      setShowErrors((v) => !v)
    }
  }

  return (
    <div className="flex justify-center">
      <div className="w-full max-w-lg rounded-lg border border-border bg-card p-6 space-y-5 shadow-sm">

        {/* Header */}
        <div className="text-center">
          <h2 className="text-lg font-semibold text-foreground">Cleanup in Progress</h2>
          <p className="text-sm text-muted-foreground mt-0.5">{projectName}</p>
        </div>

        {/* Progress bar */}
        <div className="space-y-1.5">
          <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isRateLimited
                  ? 'bg-amber-400 opacity-70'
                  : 'bg-primary'
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="text-center text-sm text-muted-foreground">
            {processed}/{total} artifacts processed
          </p>
        </div>

        {/* Rate limit notice */}
        {isRateLimited && rateLimitRetryAfterMs !== null && (
          <RateLimitNotice retryAfterMs={rateLimitRetryAfterMs} />
        )}

        {/* Four counters */}
        <div className="grid grid-cols-4 gap-3 text-center">
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground">Confirmed</p>
            <p className="text-base font-semibold text-green-600 dark:text-green-400">
              {progress?.totalConfirmed ?? 0}
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground">Skipped</p>
            <p className="text-base font-semibold text-amber-600 dark:text-amber-400">
              {progress?.totalSkipped ?? 0}
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground">Errored</p>
            <button
              type="button"
              onClick={handleErroredClick}
              disabled={errors.length === 0}
              className={`text-base font-semibold text-red-600 dark:text-red-400 ${
                errors.length > 0
                  ? 'cursor-pointer underline decoration-dotted underline-offset-2 hover:text-red-700'
                  : 'cursor-default'
              }`}
              title={errors.length > 0 ? (showErrors ? 'Hide error log' : 'Show error log') : undefined}
            >
              {progress?.totalErrored ?? 0}
            </button>
          </div>

          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground">Elapsed</p>
            <p className="text-base font-semibold text-foreground">
              {progress ? formatDuration(progress.elapsedMs) : '0s'}
            </p>
          </div>
        </div>

        {/* Estimated remaining */}
        {progress && (
          <p className="text-center text-xs text-muted-foreground -mt-2">
            {progress.estimatedRemainingMs !== null
              ? `~${formatDuration(progress.estimatedRemainingMs)} remaining`
              : '--'}
          </p>
        )}

        {/* Error log */}
        {showErrors && errors.length > 0 && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 overflow-hidden">
            <div className="px-3 py-1.5 text-xs font-medium text-destructive border-b border-destructive/20">
              Error log ({errors.length})
            </div>
            <div className="max-h-40 overflow-y-auto p-3 space-y-1">
              {errors.map((err, i) => (
                <p key={i} className="font-mono text-xs text-destructive/90 break-all">
                  {err}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Abort button */}
        <div className="pt-1 flex justify-center">
          <button
            type="button"
            onClick={handleAbort}
            disabled={isAborting}
            className="rounded-md border border-destructive/50 bg-destructive/10 px-5 py-2 text-sm font-medium text-destructive hover:bg-destructive/20 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isAborting ? 'Aborting...' : 'Abort Cleanup'}
          </button>
        </div>

      </div>
    </div>
  )
}

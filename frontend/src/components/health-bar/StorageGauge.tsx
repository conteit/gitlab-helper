import { useState, useEffect, useMemo } from 'react'
import { RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { useCleanupStore } from '../../stores/useCleanupStore'
import { useArtifactStore } from '../../stores/useArtifactStore'
import { getJobTotalSize } from '../artifact-explorer/artifact-helpers'
import { useRelativeTime } from '../../hooks/useRelativeTime'
import { formatBytes } from '../../lib/format-bytes'
import { HealthBarSkeleton } from './HealthBarSkeleton'

interface StorageGaugeProps {
  isAdmin: boolean
}

const STATUS_COLOR: Record<string, string> = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  unavailable: 'bg-muted',
  loading: 'bg-muted',
}

export function StorageGauge({ isAdmin }: StorageGaugeProps) {
  const navigate = useNavigate()

  // Individual selectors — avoids Zustand v5 object-selector re-render issue
  const storage = useInstanceHealthStore((s) => s.storage)
  const isStorageLoading = useInstanceHealthStore((s) => s.isStorageLoading)
  const storageError = useInstanceHealthStore((s) => s.storageError)
  const lastRefreshAttempt = useInstanceHealthStore((s) => s.lastRefreshAttempt)
  const refreshStorage = useInstanceHealthStore((s) => s.refreshStorage)
  const storageLimitBytes = useInstanceHealthStore((s) => s.storageLimitBytes)

  // Artifact store state — used for both cleaned and selected computations
  const activeJobs = useArtifactStore((s) => s.activeJobs)
  const selectedJobIds = useArtifactStore((s) => s.selectedJobIds)
  const lockedJobIds = useArtifactStore((s) => s.lockedJobIds)
  const cleanedJobIds = useCleanupStore((s) => s.cleanedJobIds)

  // Compute pending reclaim from actual job data (not cleanup store's totalBytes which resets)
  const { cleanedReclaimBytes, selectedReclaimBytes } = useMemo(() => {
    let cleaned = 0
    let selected = 0
    for (const job of activeJobs) {
      const size = getJobTotalSize(job)
      if (cleanedJobIds.has(job.id)) {
        cleaned += size
      } else if (selectedJobIds.has(job.id) && !lockedJobIds.has(job.id)) {
        selected += size
      }
    }
    return { cleanedReclaimBytes: cleaned, selectedReclaimBytes: selected }
  }, [activeJobs, cleanedJobIds, selectedJobIds, lockedJobIds])

  // Post-cleanup reclaim takes priority (selection is cleared during cleanup)
  const pendingReclaimBytes = cleanedReclaimBytes || selectedReclaimBytes

  const lastScannedRelative = useRelativeTime(
    storage?.lastScannedAt?.toISOString() ?? null
  )

  // State-based cooldown: uses a timer so the button re-enables exactly when
  // 30s expires (static computation would never trigger a re-render).
  const [isOnCooldown, setIsOnCooldown] = useState(false)

  useEffect(() => {
    if (lastRefreshAttempt === null) {
      setIsOnCooldown(false)
      return
    }
    const elapsed = Date.now() - lastRefreshAttempt
    if (elapsed >= 30_000) {
      setIsOnCooldown(false)
      return
    }
    // Currently in cooldown — set timer to clear it when the 30s window expires
    setIsOnCooldown(true)
    const remaining = 30_000 - elapsed
    const id = setTimeout(() => setIsOnCooldown(false), remaining)
    return () => clearTimeout(id)
  }, [lastRefreshAttempt])

  function handleRefresh(e: React.MouseEvent) {
    e.stopPropagation()
    void refreshStorage()
  }

  function handleGaugeClick() {
    if (isAdmin) {
      navigate('/admin/monitoring')
    }
  }

  // Loading skeleton
  if (!storage && isStorageLoading) {
    return <HealthBarSkeleton />
  }

  // Error / unavailable state
  if (storageError) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-24 rounded-full bg-muted" aria-label="Storage unavailable" />
          <span className="text-xs text-muted-foreground">Unavailable</span>
        </div>
        <button
          onClick={handleRefresh}
          disabled={isOnCooldown}
          className="rounded p-0.5 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
          aria-label="Retry storage fetch"
          title="Retry"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isStorageLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    )
  }

  // No data yet (not loading, not error — initial state before first poll fires)
  if (!storage) {
    return <HealthBarSkeleton />
  }

  const barColor = STATUS_COLOR[storage.status] ?? 'bg-muted'

  // When a disk quota is configured, show proportional fill and a percentage label.
  // When no quota is set, fall back to full-width bar with absolute-threshold color.
  const hasLimit = storageLimitBytes !== null && storageLimitBytes > 0
  const fillPercent = hasLimit
    ? Math.min((storage.totalBytes / storageLimitBytes!) * 100, 100)
    : 100

  // Pending reclaim segment — green portion at the end of the used bar
  // For limit mode: percentage of the limit bar
  // For no-limit mode: percentage of the full-width bar (relative to totalBytes)
  const reclaimPercent = pendingReclaimBytes > 0
    ? hasLimit
      ? Math.min((pendingReclaimBytes / storageLimitBytes!) * 100, fillPercent)
      : Math.min((pendingReclaimBytes / storage.totalBytes) * 100, 100)
    : 0
  const solidPercent = fillPercent - reclaimPercent

  const gaugeContent = (
    <div
      aria-label={
        hasLimit
          ? `Storage: ${formatBytes(storage.totalBytes)} of ${formatBytes(storageLimitBytes!)} (${fillPercent.toFixed(0)}%)${pendingReclaimBytes > 0 ? `, ${formatBytes(pendingReclaimBytes)} pending reclaim` : ''}`
          : `Storage: ${formatBytes(storage.totalBytes)}${pendingReclaimBytes > 0 ? `, ${formatBytes(pendingReclaimBytes)} pending reclaim` : ''}`
      }
      className="flex items-center gap-2"
    >
      {/* Status bar */}
      <div className="relative h-2 w-28 rounded-full bg-muted overflow-hidden">
        {/* Solid fill — current usage minus pending reclaim */}
        <div
          className={`absolute inset-y-0 left-0 transition-all duration-300 ${barColor} ${reclaimPercent > 0 ? '' : 'rounded-full'}`}
          style={{
            width: `${solidPercent.toFixed(1)}%`,
            // No-limit subtle stripe on the solid portion only
            ...(!hasLimit ? { backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 3px, rgba(255,255,255,0.15) 3px, rgba(255,255,255,0.15) 6px)' } : {}),
          }}
        />
        {/* Green reclaim segment — matches "pending reclaim" green used throughout the app */}
        {reclaimPercent > 0 && (
          <div
            className="absolute inset-y-0 rounded-r-full overflow-hidden"
            style={{ left: `${solidPercent.toFixed(1)}%`, width: `${reclaimPercent.toFixed(1)}%` }}
            title={`${formatBytes(pendingReclaimBytes)} pending reclaim`}
          >
            <div
              className="h-full w-full bg-green-500"
              style={{
                backgroundImage: 'repeating-linear-gradient(135deg, transparent, transparent 2px, rgba(255,255,255,0.35) 2px, rgba(255,255,255,0.35) 4px)',
              }}
            />
          </div>
        )}
      </div>

      {/* Size label — shows bytes used; adds "/ limit (xx%)" when quota is configured */}
      <div className="flex flex-col">
        <span className="text-xs leading-tight">
          <span className="font-medium text-foreground">{formatBytes(storage.totalBytes)}</span>
          {hasLimit ? (
            <span className="text-muted-foreground"> / {formatBytes(storageLimitBytes!)}</span>
          ) : (
            <span className="text-muted-foreground"> (no limit)</span>
          )}
        </span>
        {pendingReclaimBytes > 0 ? (
          <span className="text-xs text-green-600 dark:text-green-400 leading-tight">
            &minus;{formatBytes(pendingReclaimBytes)} pending
          </span>
        ) : lastScannedRelative ? (
          <span className="text-xs text-muted-foreground leading-tight">
            {lastScannedRelative}
          </span>
        ) : null}
      </div>
    </div>
  )

  return (
    <div className="flex items-center gap-2">
      {/* Gauge — clickable for admin to navigate to monitoring */}
      {isAdmin ? (
        <button
          onClick={handleGaugeClick}
          className="flex items-center gap-2 rounded hover:bg-accent/50 px-1 -mx-1 transition-colors"
          aria-label="View storage monitoring"
        >
          {gaugeContent}
        </button>
      ) : (
        gaugeContent
      )}

      {/* Manual refresh button */}
      <button
        onClick={handleRefresh}
        disabled={isOnCooldown || isStorageLoading}
        className="rounded p-0.5 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
        aria-label="Refresh storage data"
        title={isOnCooldown ? 'Refresh available in a moment' : 'Refresh storage data'}
      >
        <RefreshCw className={`h-3.5 w-3.5 ${isStorageLoading ? 'animate-spin' : ''}`} />
      </button>
    </div>
  )
}

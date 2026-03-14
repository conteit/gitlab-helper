import { useState, useEffect } from 'react'
import { RefreshCw } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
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
  const barWidthStyle = hasLimit
    ? { width: `${fillPercent.toFixed(1)}%` }
    : undefined

  const gaugeContent = (
    <div
      aria-label={
        hasLimit
          ? `Storage: ${formatBytes(storage.totalBytes)} of ${formatBytes(storageLimitBytes!)} (${fillPercent.toFixed(0)}%)`
          : `Storage: ${formatBytes(storage.totalBytes)}`
      }
      className="flex items-center gap-2"
    >
      {/* Status bar — proportional fill when quota known; full-width otherwise */}
      <div className="relative h-2 w-28 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={barWidthStyle}
        />
      </div>

      {/* Size label — shows bytes used; adds "/ limit (xx%)" when quota is configured */}
      <div className="flex flex-col">
        <span className="text-xs leading-tight">
          <span className="font-medium text-foreground">{formatBytes(storage.totalBytes)}</span>
          {hasLimit && (
            <span className="text-muted-foreground"> / {formatBytes(storageLimitBytes!)}</span>
          )}
        </span>
        {lastScannedRelative && (
          <span className="text-xs text-muted-foreground leading-tight">
            {lastScannedRelative}
          </span>
        )}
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

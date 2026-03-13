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

  const lastScannedRelative = useRelativeTime(
    storage?.lastScannedAt?.toISOString() ?? null
  )

  const isOnCooldown =
    lastRefreshAttempt !== null && Date.now() - lastRefreshAttempt < 30_000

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

  const gaugeContent = (
    <div
      aria-label={`Storage: ${formatBytes(storage.totalBytes)}`}
      className="flex items-center gap-2"
    >
      {/* Status bar — always full width, color encodes absolute usage tier */}
      <div className="relative h-2 w-28 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full w-full rounded-full transition-colors duration-300 ${barColor}`}
        />
      </div>

      {/* Size label — shows absolute bytes, no percentage (no quota available) */}
      <div className="flex flex-col">
        <span className="text-xs font-medium leading-tight text-foreground">
          {formatBytes(storage.totalBytes)}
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

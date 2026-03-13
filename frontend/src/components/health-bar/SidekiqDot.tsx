import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'

const STATUS_DOT: Record<string, string> = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-red-500',
  unavailable: 'bg-muted',
  loading: 'bg-muted animate-pulse',
}

/**
 * SidekiqDot — admin-only component.
 * Rendered by HealthBar only when user.is_admin === true.
 */
export function SidekiqDot() {
  const sidekiq = useInstanceHealthStore((s) => s.sidekiq)
  const isSidekiqLoading = useInstanceHealthStore((s) => s.isSidekiqLoading)
  const sidekiqError = useInstanceHealthStore((s) => s.sidekiqError)

  // Loading state
  if (!sidekiq && isSidekiqLoading) {
    return (
      <div className="flex items-center gap-1.5" aria-label="Sidekiq loading">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-muted animate-pulse" />
      </div>
    )
  }

  // Error state
  if (sidekiqError || !sidekiq) {
    return (
      <div
        className="flex items-center gap-1.5"
        title="Sidekiq unavailable"
        aria-label="Sidekiq unavailable"
      >
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-muted" />
        <span className="text-xs text-muted-foreground hidden sm:inline">Sidekiq</span>
      </div>
    )
  }

  const dotColor = STATUS_DOT[sidekiq.status] ?? 'bg-muted'
  const tooltipText = `Sidekiq: ${sidekiq.busyWorkers}/${sidekiq.totalConcurrency} workers, ${sidekiq.totalBacklog} queued, ${sidekiq.maxLatency.toFixed(1)}s max latency`

  return (
    <div
      className="flex items-center gap-1.5"
      title={tooltipText}
      aria-label={tooltipText}
    >
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${dotColor}`} />
      <span className="text-xs text-muted-foreground hidden sm:inline">
        {sidekiq.busyWorkers}/{sidekiq.totalConcurrency}
        {sidekiq.totalBacklog > 0 && (
          <span className="ml-1 text-amber-500">+{sidekiq.totalBacklog}</span>
        )}
      </span>
    </div>
  )
}

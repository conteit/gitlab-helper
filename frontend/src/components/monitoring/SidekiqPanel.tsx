import type { SidekiqSnapshot } from '../../stores/useInstanceHealthStore';
import type { HealthStatus } from '../../stores/health-helpers';

// ─── Exported pure helpers (tested in SidekiqPanel.test.ts) ──────────────────

/**
 * Map a SidekiqSnapshot (or null) to the appropriate Tailwind text color class.
 * null / loading / unavailable → muted; green → emerald; amber → amber; red → red
 */
export function getSidekiqStatusColor(snapshot: SidekiqSnapshot | null): string {
  if (snapshot === null) return 'text-muted-foreground';

  const colorMap: Record<HealthStatus, string> = {
    green: 'text-emerald-500',
    amber: 'text-amber-500',
    red: 'text-red-500',
    unavailable: 'text-muted-foreground',
    loading: 'text-muted-foreground',
  };
  return colorMap[snapshot.status] ?? 'text-muted-foreground';
}

/**
 * Format the busy/concurrency fraction as a display string.
 */
export function formatWorkers(snapshot: SidekiqSnapshot): string {
  return `${snapshot.busyWorkers}/${snapshot.totalConcurrency}`;
}

// ─── Status dot color map ─────────────────────────────────────────────────────

const STATUS_DOT_COLOR: Record<HealthStatus, string> = {
  green: '#10b981',       // emerald-500
  amber: '#f59e0b',       // amber-500
  red: '#ef4444',         // red-500
  unavailable: '#94a3b8', // slate-400
  loading: '#94a3b8',     // slate-400
};

// ─── Component ────────────────────────────────────────────────────────────────

interface SidekiqPanelProps {
  sidekiq: SidekiqSnapshot | null;
}

export function SidekiqPanel({ sidekiq }: SidekiqPanelProps) {
  if (sidekiq === null) {
    return <p className="text-sm text-muted-foreground italic">No data</p>;
  }

  const textColor = getSidekiqStatusColor(sidekiq);
  const dotColor = STATUS_DOT_COLOR[sidekiq.status] ?? STATUS_DOT_COLOR['unavailable'];

  return (
    <div className="space-y-3">
      {/* Section header with status dot */}
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: dotColor }}
          aria-hidden="true"
        />
        <h3 className="text-sm font-medium text-foreground">Sidekiq Status</h3>
      </div>

      {/* Definition list */}
      <dl className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">Workers</dt>
          <dd className={`text-sm font-medium tabular-nums ${textColor}`}>
            {formatWorkers(sidekiq)}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">Queue Backlog</dt>
          <dd className="text-sm font-medium tabular-nums text-foreground">
            {sidekiq.totalBacklog}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">Max Latency</dt>
          <dd className="text-sm font-medium tabular-nums text-foreground">
            {sidekiq.maxLatency.toFixed(1)}s
          </dd>
        </div>
      </dl>
    </div>
  );
}

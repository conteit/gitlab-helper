import { useEffect, useState } from 'react';
import type { ActiveCleanup } from '../../stores/useInstanceHealthStore';

// ─── Exported pure helpers (tested in CleanupSummary.test.ts) ────────────────

/**
 * Return the active project name, or null if no cleanup is active.
 * Used by tests to verify active vs. null state.
 */
export function getCleanupMessage(activeCleanup: ActiveCleanup | null): string | null {
  if (activeCleanup === null) return null;
  return activeCleanup.projectName;
}

/**
 * Format a total elapsed seconds count as "Xm Ys".
 * E.g. 90 → "1m 30s", 45 → "0m 45s"
 */
export function formatElapsedSeconds(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

// ─── Component ────────────────────────────────────────────────────────────────

interface CleanupSummaryProps {
  activeCleanup: ActiveCleanup | null;
}

export function CleanupSummary({ activeCleanup }: CleanupSummaryProps) {
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Update elapsed time every second while a cleanup is active
  useEffect(() => {
    if (activeCleanup === null) return;

    function computeElapsed(): number {
      return Math.floor((Date.now() - activeCleanup!.startedAt.getTime()) / 1000);
    }

    // Set immediately, then tick every second
    setElapsedSeconds(computeElapsed());
    const interval = setInterval(() => {
      setElapsedSeconds(computeElapsed());
    }, 1000);

    return () => clearInterval(interval);
  }, [activeCleanup]);

  if (activeCleanup === null) {
    return (
      <p className="text-sm italic text-muted-foreground">No cleanup history yet.</p>
    );
  }

  return (
    <div className="space-y-2">
      <dl className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">Project</dt>
          <dd className="min-w-0 flex-1 truncate text-right text-sm font-medium text-foreground">
            {activeCleanup.projectName}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">Started by</dt>
          <dd className="text-sm text-foreground">
            User #{activeCleanup.startedBy}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-sm text-muted-foreground">Elapsed</dt>
          <dd className="text-sm tabular-nums text-foreground">
            {formatElapsedSeconds(elapsedSeconds)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

import { CheckCircle2 } from 'lucide-react'
import { useCleanupStore } from '../../stores/useCleanupStore'

/**
 * CleanupProgressPill — compact inline indicator shown in the HealthBar.
 *
 * - Running: "Cleanup: X/Y" — click opens progress dialog
 * - Complete/Aborted: "Cleanup done" — click reopens result dialog
 */
export function CleanupProgressPill() {
  const phase = useCleanupStore((s) => s.phase)
  const progress = useCleanupStore((s) => s.progress)
  const summary = useCleanupStore((s) => s.summary)

  if (phase === 'running' && progress) {
    return (
      <button
        onClick={() => useCleanupStore.getState().openDialog()}
        className="flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-xs font-medium text-amber-600 hover:bg-amber-500/20 transition-colors"
        aria-label={`Cleanup in progress: ${progress.totalProcessed} of ${progress.totalArtifacts} processed. Click to view details.`}
      >
        <span>Cleanup: {progress.totalProcessed}/{progress.totalArtifacts}</span>
        <span aria-hidden="true">&#9656;</span>
      </button>
    )
  }

  if ((phase === 'complete' || phase === 'aborted') && summary) {
    const isAborted = phase === 'aborted'
    return (
      <button
        onClick={() => useCleanupStore.getState().openDialog()}
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
          isAborted
            ? 'bg-amber-500/10 border border-amber-500/30 text-amber-600 hover:bg-amber-500/20'
            : 'bg-green-500/10 border border-green-500/30 text-green-600 hover:bg-green-500/20'
        }`}
        aria-label={`Cleanup ${isAborted ? 'aborted' : 'complete'}. Click to view results.`}
      >
        <CheckCircle2 className="h-3 w-3" />
        <span>Cleanup {isAborted ? 'aborted' : 'done'}</span>
      </button>
    )
  }

  return null
}

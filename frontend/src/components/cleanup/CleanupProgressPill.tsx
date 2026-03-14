import { useNavigate } from 'react-router'
import { useCleanupStore } from '../../stores/useCleanupStore'

/**
 * CleanupProgressPill — compact inline progress indicator shown in the HealthBar
 * when cleanup is running and the user has navigated away from the artifact explorer.
 *
 * - Shows "Cleanup: X/Y" with a right-pointing arrow
 * - Clicking navigates back to /admin/artifact-explorer
 * - Disappears automatically when cleanup phase is not 'running'
 */
export function CleanupProgressPill() {
  const navigate = useNavigate()
  const phase = useCleanupStore((s) => s.phase)
  const progress = useCleanupStore((s) => s.progress)

  if (phase !== 'running' || !progress) return null

  return (
    <button
      onClick={() => navigate('/admin/artifact-explorer')}
      className="flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-xs font-medium text-amber-600 hover:bg-amber-500/20 transition-colors"
      aria-label={`Cleanup in progress: ${progress.totalProcessed} of ${progress.totalArtifacts} processed. Click to view details.`}
    >
      <span>Cleanup: {progress.totalProcessed}/{progress.totalArtifacts}</span>
      <span aria-hidden="true">&#9656;</span>
    </button>
  )
}

import { Loader2, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { useCleanupStore } from '../../stores/useCleanupStore'
import { CleanupProgressPill } from '../cleanup/CleanupProgressPill'

interface CleanupButtonProps {
  isAdmin: boolean
}

/**
 * CleanupButton — shows cleanup progress when active, or a trigger button.
 *
 * Priority order:
 * 1. If cleanup store phase is 'running' → render CleanupProgressPill (rich progress counts)
 * 2. Else if instanceHealthStore has an activeCleanup → render generic spinner (fallback)
 * 3. Else if isAdmin → render navigate button
 * 4. Else → render disabled button with "Coming soon"
 */
export function CleanupButton({ isAdmin }: CleanupButtonProps) {
  const navigate = useNavigate()
  const activeCleanup = useInstanceHealthStore((s) => s.activeCleanup)
  const cleanupPhase = useCleanupStore((s) => s.phase)

  // Cleanup in progress with rich store state — show progress pill
  // Also show pill for complete/aborted so user can reopen result view
  if (cleanupPhase === 'running' || cleanupPhase === 'complete' || cleanupPhase === 'aborted') {
    return <CleanupProgressPill />
  }

  // Cleanup in progress via health store (fallback for state mismatch)
  if (activeCleanup !== null) {
    return (
      <div className="flex items-center gap-1.5" aria-label={`Cleanup running for ${activeCleanup.projectName}`}>
        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-500" />
        <span className="text-xs text-muted-foreground hidden sm:inline">
          Cleanup running…
        </span>
      </div>
    )
  }

  // Admin: navigate to monitoring page
  if (isAdmin) {
    return (
      <button
        onClick={() => navigate('/admin/monitoring')}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        aria-label="Open cleanup tools"
      >
        <Trash2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Cleanup</span>
      </button>
    )
  }

  // Non-admin: disabled with tooltip
  return (
    <button
      disabled
      title="Coming soon"
      className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground opacity-40 cursor-not-allowed"
      aria-label="Cleanup (coming soon)"
    >
      <Trash2 className="h-3.5 w-3.5" />
      <span className="hidden sm:inline">Cleanup</span>
    </button>
  )
}

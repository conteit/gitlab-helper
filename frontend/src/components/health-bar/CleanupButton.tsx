import { Loader2, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'

interface CleanupButtonProps {
  isAdmin: boolean
}

/**
 * CleanupButton — shows cleanup progress ring when active, or a trigger button.
 * - Admin: navigates to /admin/monitoring for the cleanup flow (Phase 14 will implement full UI)
 * - Non-admin: disabled button with "Coming soon" tooltip (Phase 13/14 per locked decision)
 */
export function CleanupButton({ isAdmin }: CleanupButtonProps) {
  const navigate = useNavigate()
  const activeCleanup = useInstanceHealthStore((s) => s.activeCleanup)

  // Cleanup in progress — show spinner and status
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

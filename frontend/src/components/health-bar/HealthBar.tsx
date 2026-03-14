import { useRef } from 'react'
import { ChevronUp } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { StorageGauge } from './StorageGauge'
import { SidekiqDot } from './SidekiqDot'
import { CleanupButton } from './CleanupButton'
import { HealthBarExpanded } from './HealthBarExpanded'

/**
 * HealthBar — fixed bottom status bar providing ambient instance health info.
 *
 * Role-scoped rendering:
 * - Admin: StorageGauge + SidekiqDot + CleanupButton + expand toggle
 * - Non-admin: StorageGauge + CleanupButton (no Sidekiq, no expand)
 *
 * Polling lifecycle is managed by AppLayout (not here) — this component
 * only renders from store state.
 */
export function HealthBar() {
  const { user } = useAuth()
  const isExpanded = useInstanceHealthStore((s) => s.isExpanded)
  const setExpanded = useInstanceHealthStore((s) => s.setExpanded)

  const isAdmin = user?.is_admin ?? false

  // Ref passed to HealthBarExpanded so the click-outside handler can exclude
  // the toggle button — prevents the race where mousedown closes the panel and
  // the subsequent click re-opens it.
  const toggleRef = useRef<HTMLButtonElement>(null)

  return (
    <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-border bg-background">
      {/* Expanded panel — admin only */}
      {isAdmin && isExpanded && (
        <HealthBarExpanded onClose={() => setExpanded(false)} toggleRef={toggleRef} />
      )}

      {/* Collapsed bar */}
      <div className="h-12 mx-auto max-w-7xl px-4 flex items-center gap-4">
        <StorageGauge isAdmin={isAdmin} />

        {/* Sidekiq dot — admin only */}
        {isAdmin && <SidekiqDot />}

        {/* Spacer */}
        <div className="flex-1" />

        <CleanupButton isAdmin={isAdmin} />

        {/* Expand toggle — admin only */}
        {isAdmin && (
          <button
            ref={toggleRef}
            onClick={() => setExpanded(!isExpanded)}
            className="rounded-md p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            aria-label={isExpanded ? 'Collapse health details' : 'Expand health details'}
            aria-expanded={isExpanded}
          >
            <ChevronUp
              className={`h-4 w-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
            />
          </button>
        )}

        {/* Version label */}
        <span className="border-l border-border pl-4 text-xs text-muted-foreground select-none">
          {import.meta.env.VITE_APP_VERSION ?? 'dev'}
        </span>
      </div>
    </div>
  )
}

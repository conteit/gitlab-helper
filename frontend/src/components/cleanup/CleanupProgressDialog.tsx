import { useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Minimize2 } from 'lucide-react'
import { useCleanupStore } from '../../stores/useCleanupStore'
import { CleanupProgressCard } from './CleanupProgressCard'
import { CleanupResultView } from './CleanupResultView'

/**
 * CleanupProgressDialog — modal overlay showing live cleanup progress.
 *
 * - Renders when `dialogOpen` is true and phase is running/complete/aborted
 * - Minimize button closes the dialog without stopping the cleanup
 * - Escape key minimizes (does NOT abort)
 * - Backdrop click minimizes
 * - When result view calls `reset()`, dialogOpen is set to false automatically
 */
export function CleanupProgressDialog() {
  const dialogOpen = useCleanupStore((s) => s.dialogOpen)
  const phase = useCleanupStore((s) => s.phase)

  const shouldShow = dialogOpen && (phase === 'running' || phase === 'complete' || phase === 'aborted')

  const handleMinimize = useCallback(() => {
    useCleanupStore.getState().closeDialog()
  }, [])

  useEffect(() => {
    if (!shouldShow) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        useCleanupStore.getState().closeDialog()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [shouldShow])

  if (!shouldShow) return null

  function handleBackdropClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget) handleMinimize()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label="Cleanup progress"
      onClick={handleBackdropClick}
    >
      <div className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-lg border border-border bg-background p-6 shadow-xl mx-4">
        {/* Minimize button */}
        <button
          type="button"
          onClick={handleMinimize}
          className="absolute top-3 right-3 rounded-md p-1.5 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          aria-label="Minimize cleanup dialog"
          title="Minimize — cleanup continues in background"
        >
          <Minimize2 className="h-4 w-4" />
        </button>

        {phase === 'running' && <CleanupProgressCard />}
        {(phase === 'complete' || phase === 'aborted') && <CleanupResultView />}
      </div>
    </div>,
    document.body,
  )
}

import { useEffect, useCallback } from 'react'
import { AlertTriangle } from 'lucide-react'
import { formatBytes } from '../../lib/format-bytes'

interface ConfirmationModalProps {
  projectName: string
  artifactCount: number
  totalBytes: number
  onConfirm: () => void
  onCancel: () => void
  exportCsv: boolean
}

/**
 * ConfirmationModal — pre-flight dialog before artifact deletion.
 *
 * Shows project name, artifact count, total size, irreversibility warning,
 * and an optional CSV export notice. The delete button label is dynamic
 * and includes the artifact count for clarity.
 *
 * Accessibility: role="dialog", aria-modal, Escape key closes, backdrop click closes.
 */
export function ConfirmationModal({
  projectName,
  artifactCount,
  totalBytes,
  onConfirm,
  onCancel,
  exportCsv,
}: ConfirmationModalProps) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    },
    [onCancel]
  )

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [handleKeyDown])

  function handleBackdropClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget) onCancel()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-cleanup-title"
      onClick={handleBackdropClick}
    >
      <div className="w-full max-w-md rounded-lg border border-border bg-background p-6 shadow-xl">
        {/* Title */}
        <h2
          id="confirm-cleanup-title"
          className="mb-1 text-lg font-semibold text-foreground"
        >
          Confirm Cleanup
        </h2>

        {/* Project name */}
        <p className="mb-4 text-sm font-medium text-muted-foreground">{projectName}</p>

        {/* Summary line */}
        <p className="mb-4 text-sm text-foreground">
          <span className="font-medium">{artifactCount}</span> artifact
          {artifactCount !== 1 ? 's' : ''} &mdash;{' '}
          <span className="font-medium">{formatBytes(totalBytes)}</span>
        </p>

        {/* Irreversibility warning */}
        <div className="mb-4 flex gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-sm text-destructive">
            This action is irreversible. Deleted artifacts cannot be recovered.
          </p>
        </div>

        {/* CSV export notice */}
        {exportCsv && (
          <div className="mb-4 rounded-md border border-green-600/30 bg-green-600/10 px-3 py-2">
            <p className="text-sm text-green-700 dark:text-green-400">
              CSV will be exported before deletion
            </p>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-md bg-destructive px-3 py-2 text-sm font-medium text-destructive-foreground transition-colors hover:bg-destructive/90"
          >
            Delete {artifactCount} artifact{artifactCount !== 1 ? 's' : ''}
          </button>
        </div>
      </div>
    </div>
  )
}

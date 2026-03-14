import { useState } from 'react'
import { formatBytes } from '../../lib/format-bytes'
import { exportArtifactsCSV } from './artifact-helpers'
import type { PreviewStats, GitLabJob } from './artifact-types'

interface CleanupPreviewPanelProps {
  previewStats: PreviewStats
  projectName: string
  selectedJobs: GitLabJob[]
  isLoading?: boolean
}

/**
 * CleanupPreviewPanel — sticky bottom bar that slides up when artifacts are selected.
 *
 * Positioned above the HealthBar (bottom-14 = 56px, matching AppLayout pb-14).
 * Always mounted so the slide-out animation plays cleanly.
 */
export function CleanupPreviewPanel({
  previewStats,
  projectName,
  selectedJobs,
  isLoading = false,
}: CleanupPreviewPanelProps) {
  const [showStubModal, setShowStubModal] = useState(false)
  const [exportCsv, setExportCsv] = useState(true)

  const isVisible = previewStats.selectedCount > 0

  function handleStartCleanup() {
    if (exportCsv && selectedJobs.length > 0) {
      exportArtifactsCSV(selectedJobs, projectName)
    }
    setShowStubModal(true)
  }

  return (
    <>
      {/* Sticky preview bar */}
      <div
        className={[
          'fixed bottom-14 left-0 right-0 z-30',
          'border-t border-border bg-background shadow-lg',
          'transition-transform duration-200 ease-out',
          isVisible ? 'translate-y-0' : 'translate-y-full',
        ].join(' ')}
        aria-hidden={!isVisible}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-4 py-3">
            {/* Left: selection summary */}
            <span className="text-sm font-medium text-foreground">
              Selected: {previewStats.selectedCount} job{previewStats.selectedCount !== 1 ? 's' : ''}{' '}
              &middot; {formatBytes(previewStats.selectedBytes)}
            </span>

            {/* Center: size impact */}
            <span className="text-sm text-muted-foreground">
              Current: {formatBytes(previewStats.currentTotalBytes)} &rarr; After:{' '}
              {formatBytes(previewStats.predictedBytes)}
            </span>

            {/* Right: export checkbox + cleanup button */}
            <div className="ml-auto flex items-center gap-3">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={exportCsv}
                  onChange={(e) => setExportCsv(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-input"
                />
                <span className="text-xs text-muted-foreground">Export CSV</span>
              </label>
              <button
                type="button"
                disabled={isLoading || selectedJobs.length === 0}
                onClick={handleStartCleanup}
                className="rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground hover:bg-destructive/90 transition-colors disabled:opacity-50"
              >
                Start Cleanup
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Stub cleanup modal */}
      {showStubModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cleanup-stub-title"
        >
          <div className="w-full max-w-sm rounded-lg border border-border bg-background p-6 shadow-xl">
            <h2 id="cleanup-stub-title" className="mb-3 text-lg font-semibold text-foreground">
              Cleanup Not Yet Available
            </h2>
            <p className="mb-5 text-sm text-muted-foreground">
              {exportCsv
                ? 'CSV exported. Cleanup execution will be available in a future update.'
                : 'Cleanup execution will be available in a future update.'}
            </p>
            <button
              type="button"
              onClick={() => setShowStubModal(false)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-medium hover:bg-accent transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  )
}

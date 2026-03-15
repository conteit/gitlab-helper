import { useState, useMemo } from 'react'
import { formatBytes } from '../../lib/format-bytes'
import { exportArtifactsCSV, getJobTotalSize } from './artifact-helpers'
import { ConfirmationModal } from '../cleanup/ConfirmationModal'
import { useCleanupStore } from '../../stores/useCleanupStore'
import { useArtifactStore } from '../../stores/useArtifactStore'
import type { GitLabJob } from './artifact-types'

interface CleanupPreviewPanelProps {
  projectName: string
  /** Instance-wide total storage bytes from the health store — used for percentage calculation */
  instanceTotalBytes: number
  selectedJobs: GitLabJob[]
}

/**
 * CleanupPreviewPanel — sticky bottom bar that slides up when artifacts are selected.
 *
 * Positioned above the HealthBar (bottom-14 = 56px, matching AppLayout pb-14).
 * Always mounted so the slide-out animation plays cleanly.
 *
 * When cleanup is running/complete/aborted, the bar is hidden — those phases
 * show a different view in ArtifactExplorerPage.
 */
export function CleanupPreviewPanel({
  projectName,
  instanceTotalBytes,
  selectedJobs,
}: CleanupPreviewPanelProps) {
  const [exportCsv, setExportCsv] = useState(true)

  const cleanupPhase = useCleanupStore((s) => s.phase)
  const cleanupArtifactCount = useCleanupStore((s) => s.artifactCount)
  const cleanupTotalBytes = useCleanupStore((s) => s.totalBytes)

  // Compute selected bytes directly from the selected jobs — no recomputation over allJobs
  const selectedBytes = useMemo(
    () => selectedJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0),
    [selectedJobs],
  )

  // Hide bar when cleanup is confirming, in progress, or complete — those states own the UI
  const isBarHidden = cleanupPhase !== 'idle'
  const isVisible = selectedJobs.length > 0 && !isBarHidden

  function handleStartCleanup() {
    const projectId = useArtifactStore.getState().activeProjectId
    if (projectId === null) return

    const artifactCount = selectedJobs.flatMap((j) => j.artifacts).length

    useCleanupStore.getState().startConfirming({
      projectId,
      projectName,
      artifactCount,
      totalBytes: selectedBytes,
      beforeBytes: instanceTotalBytes,
    })
  }

  function handleConfirm() {
    // CSV export fires on confirm (not on "Start Cleanup") to avoid double-export on cancel+retry
    if (exportCsv && selectedJobs.length > 0) {
      exportArtifactsCSV(selectedJobs, projectName)
    }
    void useCleanupStore.getState().confirmCleanup()
  }

  function handleCancel() {
    useCleanupStore.getState().cancelConfirmation()
  }

  return (
    <>
      {/* Sticky preview bar */}
      <div
        className={[
          'fixed bottom-14 left-0 right-0 z-30',
          'border-t border-border bg-background shadow-lg',
          'transition-transform duration-200 ease-out',
          isVisible ? 'translate-y-0' : 'translate-y-full invisible',
        ].join(' ')}
        aria-hidden={!isVisible}
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-4 py-3">
            {/* Left: selection summary */}
            <span className="text-sm font-medium text-foreground">
              Selected: {selectedJobs.length} job{selectedJobs.length !== 1 ? 's' : ''}{' '}
              &middot; {formatBytes(selectedBytes)}
            </span>

            {/* Center: reclaim impact */}
            <span className="text-sm text-muted-foreground">
              Reclaim {formatBytes(selectedBytes)} of{' '}
              {formatBytes(instanceTotalBytes)} total storage
              {instanceTotalBytes > 0 && (
                <span> ({((selectedBytes / instanceTotalBytes) * 100).toFixed(1)}%)</span>
              )}
            </span>

            {/* Right: export checkbox + cleanup button */}
            <div className="ml-auto flex items-center gap-3">
              <label className="flex cursor-pointer select-none items-center gap-1.5">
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
                disabled={selectedJobs.length === 0}
                onClick={handleStartCleanup}
                className="rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground transition-colors hover:bg-destructive/90 disabled:opacity-50"
              >
                Start Cleanup
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation modal — shown when cleanup phase is 'confirming' */}
      {cleanupPhase === 'confirming' && (
        <ConfirmationModal
          projectName={projectName}
          artifactCount={cleanupArtifactCount}
          totalBytes={cleanupTotalBytes}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          exportCsv={exportCsv}
        />
      )}
    </>
  )
}

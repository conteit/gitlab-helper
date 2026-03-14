import { useState, useEffect, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Lock, PackageOpen, Trash2, ChevronDown, ChevronRight } from 'lucide-react'
import { ArtifactTableRow } from './ArtifactTableRow'
import { formatBytes } from '../../lib/format-bytes'
import { getJobTotalSize } from './artifact-helpers'
import type { GitLabJob } from './artifact-types'

interface ArtifactTableProps {
  jobs: GitLabJob[]
  lockedJobIds: Set<number>
  selectedJobIds: Set<number>
  onToggleSelect: (jobId: number) => void
  isLoading?: boolean
  /** Select-all state */
  allSelected: boolean
  someSelected: boolean
  onSelectAll: () => void
  /** Job IDs confirmed deleted by cleanup */
  cleanedJobIds?: Set<number>
  /** Job IDs pending deletion */
  pendingJobIds?: Set<number>
  /** Total locked count across all jobs (not just filtered) — for collapsible header */
  totalLockedCount?: number
  /** Total locked size in bytes across all jobs — for collapsible header */
  totalLockedSize?: number
  /** Total cleaned count across all jobs — for collapsible header */
  totalCleanedCount?: number
  /** Total cleaned bytes across all jobs — for collapsible header */
  totalCleanedBytes?: number
}

export function ArtifactTable({
  jobs,
  lockedJobIds,
  selectedJobIds,
  onToggleSelect,
  isLoading = false,
  allSelected,
  someSelected,
  onSelectAll,
  cleanedJobIds,
  pendingJobIds,
  totalLockedCount,
  totalLockedSize,
  totalCleanedCount,
  totalCleanedBytes,
}: ArtifactTableProps) {
  const parentRef = useRef<HTMLDivElement>(null)
  const selectAllRef = useRef<HTMLInputElement>(null)
  const [cleanedExpanded, setCleanedExpanded] = useState(false)
  const [lockedExpanded, setLockedExpanded] = useState(false)

  // Cleanup is actively running when there are pending jobs
  const isCleanupRunning = (pendingJobIds?.size ?? 0) > 0

  // During cleanup: all unlocked jobs stay in the virtualizer (with inline badges)
  // After cleanup: cleaned jobs are separated into a collapsible group
  const unlockedJobs = jobs.filter((j) => !lockedJobIds.has(j.id))
  const virtualizerJobs = isCleanupRunning
    ? unlockedJobs
    : unlockedJobs.filter((j) => !cleanedJobIds?.has(j.id))
  const cleanedJobs = isCleanupRunning
    ? []
    : unlockedJobs.filter((j) => cleanedJobIds?.has(j.id))

  const lockedJobs = jobs.filter((j) => lockedJobIds.has(j.id))

  // Use total project-level counts for collapsible headers (big picture),
  // falling back to filtered counts if totals aren't provided
  const headerLockedCount = totalLockedCount ?? lockedJobs.length
  const headerLockedSize = totalLockedSize ?? lockedJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0)
  const headerCleanedCount = totalCleanedCount ?? cleanedJobs.length
  const headerCleanedSize = totalCleanedBytes ?? cleanedJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0)

  const virtualizer = useVirtualizer({
    count: virtualizerJobs.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 49,
    overscan: 10,
  })

  // Indeterminate checkbox state
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected
    }
  }, [someSelected])

  if (jobs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
        <PackageOpen className="h-12 w-12 mb-3" />
        <p className="text-sm">No artifacts found</p>
      </div>
    )
  }

  return (
    <div className="rounded-md border border-border overflow-hidden">
      {/* Header */}
      <div className="flex items-center bg-muted/50 text-xs font-medium text-muted-foreground h-10 border-b border-border sticky top-0 z-10" role="row">
        <div className="w-10 flex items-center justify-center shrink-0" role="columnheader">
          <input
            ref={selectAllRef}
            type="checkbox"
            checked={allSelected}
            onChange={onSelectAll}
            className="h-4 w-4 rounded border-input"
            aria-label="Select all"
          />
        </div>
        <div className="flex-1 min-w-0 px-2" role="columnheader">Job Name</div>
        <div className="w-36 px-2" role="columnheader">Ref</div>
        <div className="w-28 px-2" role="columnheader">Age</div>
        <div className="w-16 px-2 text-right" role="columnheader">Files</div>
        <div className="w-24 px-2 text-right" role="columnheader">Size</div>
      </div>

      {/* Loading indicator — thin bar at top of scroll area */}
      {isLoading && (
        <div className="h-0.5 bg-muted overflow-hidden">
          <div className="h-full w-1/3 bg-primary/60 animate-[slide_1.5s_ease-in-out_infinite]" />
        </div>
      )}

      {/* Scrollable area */}
      <div ref={parentRef} className="overflow-auto max-h-[calc(100vh-280px)]" role="table">
        {/* Cleaned jobs — collapsible group at the top */}
        {cleanedJobs.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setCleanedExpanded((v) => !v)}
              className="flex items-center gap-2 w-full h-12 px-3 text-sm border-b border-border bg-green-500/5 text-green-700 dark:text-green-400 hover:bg-green-500/10 transition-colors"
            >
              <div className="w-10 flex items-center justify-center shrink-0">
                {cleanedExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </div>
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                {headerCleanedCount} deleted job{headerCleanedCount !== 1 ? 's' : ''}{' '}
                ({formatBytes(headerCleanedSize)}) — pending reclaim
              </span>
            </button>
            {cleanedExpanded && cleanedJobs.map((job) => (
              <ArtifactTableRow
                key={job.id}
                job={job}
                isLocked={false}
                isSelected={false}
                onToggleSelect={onToggleSelect}
                cleanupStatus="cleaned"
              />
            ))}
          </>
        )}

        {/* Locked jobs — collapsible group */}
        {lockedJobs.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setLockedExpanded((v) => !v)}
              className="flex items-center gap-2 w-full h-12 px-3 text-sm border-b border-border bg-muted/20 text-muted-foreground hover:bg-muted/40 transition-colors"
            >
              <div className="w-10 flex items-center justify-center shrink-0">
                {lockedExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </div>
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>
                {headerLockedCount} protected job{headerLockedCount !== 1 ? 's' : ''}{' '}
                ({formatBytes(headerLockedSize)}) — most recent successful build per ref
              </span>
            </button>
            {lockedExpanded && lockedJobs.map((job) => (
              <ArtifactTableRow
                key={job.id}
                job={job}
                isLocked={true}
                isSelected={false}
                onToggleSelect={onToggleSelect}
              />
            ))}
          </>
        )}

        {/* Virtualized rows */}
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const job = virtualizerJobs[virtualItem.index]
            return (
              <div
                key={job.id}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                <ArtifactTableRow
                  job={job}
                  isLocked={false}
                  isSelected={selectedJobIds.has(job.id)}
                  onToggleSelect={onToggleSelect}
                  cleanupStatus={
                    cleanedJobIds?.has(job.id) ? 'cleaned' :
                    pendingJobIds?.has(job.id) ? 'pending' :
                    null
                  }
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

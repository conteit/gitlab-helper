import { useEffect, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Lock, PackageOpen } from 'lucide-react'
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
  loadedCount?: number
  /** Select-all state */
  allSelected: boolean
  someSelected: boolean
  onSelectAll: () => void
}

export function ArtifactTable({
  jobs,
  lockedJobIds,
  selectedJobIds,
  onToggleSelect,
  isLoading = false,
  loadedCount = 0,
  allSelected,
  someSelected,
  onSelectAll,
}: ArtifactTableProps) {
  const parentRef = useRef<HTMLDivElement>(null)
  const selectAllRef = useRef<HTMLInputElement>(null)

  // Separate locked and unlocked jobs
  const unlockedJobs = jobs.filter((j) => !lockedJobIds.has(j.id))
  const lockedJobs = jobs.filter((j) => lockedJobIds.has(j.id))
  const lockedTotalSize = lockedJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0)

  const virtualizer = useVirtualizer({
    count: unlockedJobs.length,
    getScrollElement: () => parentRef.current,
    // 48px row + 1px border-bottom = 49px actual collapsed height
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
    <div className="space-y-2">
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

        {/* Virtualized rows — unlocked jobs only */}
        <div ref={parentRef} className="overflow-auto h-[600px]" role="table">
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
            {virtualizer.getVirtualItems().map((virtualItem) => {
              const job = unlockedJobs[virtualItem.index]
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
                  />
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Locked jobs summary — collapsed into a single line */}
      {lockedJobs.length > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            {lockedJobs.length} protected artifact{lockedJobs.length !== 1 ? 's' : ''} hidden
            ({formatBytes(lockedTotalSize)}) — most recent successful build per ref
          </span>
        </div>
      )}

      {/* Streaming status — inline text below table */}
      {isLoading && (
        <p className="text-xs text-muted-foreground">
          Scanning... {loadedCount} jobs loaded
        </p>
      )}
    </div>
  )
}

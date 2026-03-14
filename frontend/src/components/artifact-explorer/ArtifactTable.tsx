import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { PackageOpen } from 'lucide-react'
import { ArtifactTableRow } from './ArtifactTableRow'
import type { GitLabJob } from './artifact-types'

interface ArtifactTableProps {
  jobs: GitLabJob[]
  lockedJobIds: Set<number>
  selectedJobIds: Set<number>
  onToggleSelect: (jobId: number) => void
}

export function ArtifactTable({ jobs, lockedJobIds, selectedJobIds, onToggleSelect }: ArtifactTableProps) {
  const parentRef = useRef<HTMLDivElement>(null)

  const virtualizer = useVirtualizer({
    count: jobs.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 48,
    overscan: 10,
  })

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
          Select
        </div>
        <div className="flex-1 min-w-0 px-2" role="columnheader">Job Name</div>
        <div className="w-36 px-2" role="columnheader">Ref</div>
        <div className="w-28 px-2" role="columnheader">Age</div>
        <div className="w-16 px-2 text-right" role="columnheader">Files</div>
        <div className="w-24 px-2 text-right" role="columnheader">Size</div>
      </div>

      {/* Virtualized rows */}
      <div ref={parentRef} className="overflow-auto h-[600px]" role="table">
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const job = jobs[virtualItem.index]
            return (
              <div
                key={job.id}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualItem.start}px)`,
                }}
                ref={virtualizer.measureElement}
                data-index={virtualItem.index}
              >
                <ArtifactTableRow
                  job={job}
                  isLocked={lockedJobIds.has(job.id)}
                  isSelected={selectedJobIds.has(job.id)}
                  onToggleSelect={onToggleSelect}
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

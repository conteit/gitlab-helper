import { useState } from 'react'
import { ChevronRight, ChevronDown } from 'lucide-react'
import { formatBytes } from '../../lib/format-bytes'
import { getJobTotalSize } from './artifact-helpers'
import type { GitLabJob } from './artifact-types'

interface ArtifactTableRowProps {
  job: GitLabJob
  isLocked: boolean
  isSelected: boolean
  onToggleSelect: (jobId: number) => void
}

function formatAge(dateString: string): string {
  const ms = Date.now() - new Date(dateString).getTime()
  const days = Math.floor(ms / (24 * 60 * 60 * 1000))
  if (days < 1) return 'today'
  if (days === 1) return '1 day ago'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  if (months === 1) return '1 month ago'
  if (months < 12) return `${months} months ago`
  const years = Math.floor(months / 12)
  if (years === 1) return '1 year ago'
  return `${years} years ago`
}

export function ArtifactTableRow({ job, isSelected, onToggleSelect }: ArtifactTableRowProps) {
  const [expanded, setExpanded] = useState(false)
  const totalSize = getJobTotalSize(job)

  return (
    <div>
      {/* Main row */}
      <div
        className={`flex items-center border-b border-border text-sm h-12 hover:bg-accent/50 transition-colors ${
          isSelected ? 'bg-primary/5' : ''
        }`}
        role="row"
      >
        {/* Checkbox */}
        <div className="w-10 flex items-center justify-center shrink-0" role="cell">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={() => onToggleSelect(job.id)}
            className="h-4 w-4 rounded border-input"
          />
        </div>

        {/* Job Name — click to expand */}
        <div
          className="flex-1 min-w-0 flex items-center gap-1.5 px-2 cursor-pointer select-none"
          role="cell"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          )}
          <span className="truncate">{job.name}</span>
        </div>

        {/* Ref */}
        <div className="w-36 px-2 truncate text-muted-foreground" role="cell" title={job.ref}>
          {job.ref.length > 20 ? `${job.ref.slice(0, 18)}...` : job.ref}
        </div>

        {/* Age */}
        <div className="w-28 px-2 text-muted-foreground" role="cell">
          {formatAge(job.created_at)}
        </div>

        {/* File count */}
        <div className="w-16 px-2 text-right" role="cell">
          {job.artifacts.length}
        </div>

        {/* Total size */}
        <div className="w-24 px-2 text-right" role="cell">
          {formatBytes(totalSize)}
        </div>
      </div>

      {/* Expanded detail — pushes rows down via normal flow, measured by virtualizer */}
      {expanded && (
        <div className="border-b border-border bg-muted/40 px-12 py-3 text-xs">
          <div className="grid grid-cols-2 gap-x-8 gap-y-1 mb-2">
            <div>
              <span className="text-muted-foreground">Pipeline:</span>{' '}
              <a href={job.pipeline.web_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                #{job.pipeline.id}
              </a>
            </div>
            <div>
              <span className="text-muted-foreground">Created:</span> {new Date(job.created_at).toLocaleString()}
            </div>
            <div>
              <span className="text-muted-foreground">Status:</span> {job.status}
            </div>
            <div>
              <span className="text-muted-foreground">Stage:</span> {job.stage}
            </div>
          </div>
          {job.artifacts.length > 0 && (
            <div>
              <span className="text-muted-foreground font-medium">Artifact files:</span>
              <ul className="mt-1 space-y-0.5">
                {job.artifacts.map((a, i) => (
                  <li key={i} className="flex items-center gap-4">
                    <span className="text-foreground">{a.filename}</span>
                    <span className="text-muted-foreground">{a.file_type}</span>
                    <span className="text-muted-foreground">{formatBytes(a.size)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

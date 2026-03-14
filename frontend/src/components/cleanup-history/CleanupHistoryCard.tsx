import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { CleanupHistoryRecord } from '../../db/cleanupHistoryDb'
import { deriveVerificationStatus } from './cleanupHistoryHelpers'
import { formatBytes } from '../../lib/format-bytes'
import { CleanupHistoryBadge } from './CleanupHistoryBadge'

// ---------------------------------------------------------------------------
// Local helper: convert milliseconds to "Xm Ys" format
// ---------------------------------------------------------------------------

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds}s`
  return `${minutes}m ${seconds}s`
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

interface CleanupHistoryCardProps {
  record: CleanupHistoryRecord
}

export function CleanupHistoryCard({ record }: CleanupHistoryCardProps) {
  const [expanded, setExpanded] = useState(false)

  const verificationStatus = deriveVerificationStatus(record)

  const spaceReclaimed = record.verification
    ? record.verification.beforeBytes -
      (record.verification.actualBytes ?? record.verification.expectedBytes)
    : 0

  return (
    <div
      className="rounded-lg border border-border bg-card px-4 py-3 cursor-pointer hover:bg-accent/50 transition-colors"
      onClick={() => setExpanded((prev) => !prev)}
      role="button"
      aria-expanded={expanded}
    >
      {/* Collapsed content — always visible */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-sm text-foreground truncate">
          {record.projectName}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <CleanupHistoryBadge status={verificationStatus} />
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-muted-foreground" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </div>
      <div className="flex items-center justify-between mt-1">
        <span className="text-xs text-muted-foreground">
          {new Date(record.startedAt).toLocaleString()}
        </span>
        <span className="text-xs text-muted-foreground shrink-0">
          &darr; {formatBytes(spaceReclaimed > 0 ? spaceReclaimed : 0)}
        </span>
      </div>

      {/* Expanded content */}
      {expanded && (
        <div
          className="border-t border-border mt-3 pt-3 space-y-3"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Artifact counts — 2x2 grid */}
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
              Artifact Counts
            </p>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <span className="text-muted-foreground">Requested: </span>
                <span>{record.artifactCount}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Confirmed: </span>
                <span className="text-green-600 dark:text-green-400">
                  {record.summary?.totalConfirmed ?? '—'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Skipped: </span>
                <span>{record.summary?.totalSkipped ?? '—'}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Errored: </span>
                <span className="text-destructive">
                  {record.summary?.totalErrored ?? '—'}
                </span>
              </div>
            </div>
          </div>

          {/* Storage row — 3 columns */}
          {record.verification && (
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1">
                Storage
              </p>
              <div className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Before</p>
                  <p>{formatBytes(record.verification.beforeBytes)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Expected</p>
                  <p>{formatBytes(record.verification.expectedBytes)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Actual</p>
                  <p>
                    {record.verification.actualBytes !== null
                      ? formatBytes(record.verification.actualBytes)
                      : '—'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Duration + verification detail */}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {record.summary && (
              <div>
                <span className="text-muted-foreground">Duration: </span>
                <span>{formatDuration(record.summary.elapsedMs)}</span>
              </div>
            )}
            {record.verification && (
              <>
                <div>
                  <span className="text-muted-foreground">Polls: </span>
                  <span>{record.verification.pollCount}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Verified: </span>
                  <span>{record.verification.isVerified ? 'Yes' : 'No'}</span>
                </div>
              </>
            )}
          </div>

          {/* Remaining artifacts for aborted runs */}
          {record.status === 'aborted' && record.summary && (
            <div className="text-sm">
              <span className="text-muted-foreground">Remaining: </span>
              <span>{record.artifactCount - (record.summary?.totalProcessed ?? 0)}</span>
            </div>
          )}

          {/* Error list */}
          {record.errors.length > 0 && (
            <div className="rounded-md bg-destructive/10 border border-destructive/20 px-3 py-2">
              <p className="text-xs font-medium text-destructive mb-1">Errors</p>
              <ul className="space-y-0.5">
                {record.errors.map((err, i) => (
                  <li key={i} className="text-xs text-destructive/80">
                    {err}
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

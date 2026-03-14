import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { History, PackageSearch, Download, Trash2, AlertTriangle, X } from 'lucide-react'
import {
  getAllRecords,
  clearAllRecords,
  isIndexedDbAvailable,
} from '../../db/cleanupHistoryDb'
import type { CleanupHistoryRecord } from '../../db/cleanupHistoryDb'
import { sortRecordsDesc, exportHistoryJson } from './cleanupHistoryHelpers'
import { CleanupHistoryCard } from './CleanupHistoryCard'

interface CleanupHistoryTabProps {
  /** Increment to trigger a reload of records from IndexedDB */
  refreshKey?: number
}

export function CleanupHistoryTab({ refreshKey = 0 }: CleanupHistoryTabProps) {
  const [records, setRecords] = useState<CleanupHistoryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [idbBannerDismissed, setIdbBannerDismissed] = useState(false)

  const idbAvailable = isIndexedDbAvailable()

  useEffect(() => {
    if (!idbAvailable) {
      setLoading(false)
      return
    }
    setLoading(true)
    getAllRecords()
      .then((all) => setRecords(sortRecordsDesc(all)))
      .finally(() => setLoading(false))
  }, [idbAvailable, refreshKey])

  // Safari private-mode: IDB unavailable and banner not dismissed
  if (!idbAvailable && !idbBannerDismissed) {
    return (
      <div
        className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-700 dark:bg-amber-950/30"
        role="alert"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="flex-1 text-sm text-amber-700 dark:text-amber-300">
          Cleanup history is unavailable in private browsing mode.
        </p>
        <button
          type="button"
          aria-label="Dismiss"
          className="text-amber-500 hover:text-amber-700 dark:text-amber-400 dark:hover:text-amber-200"
          onClick={() => setIdbBannerDismissed(true)}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-muted-foreground" />
          <h2 className="text-base font-medium text-foreground">Cleanup History</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => exportHistoryJson(records)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Export History
          </button>
          <button
            type="button"
            disabled={records.length === 0}
            onClick={() => setShowClearConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-destructive/40 bg-card px-3 py-1.5 text-sm text-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All
          </button>
        </div>
      </div>

      {/* Clear confirmation */}
      {showClearConfirm && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
          <p className="text-sm text-foreground">
            This will permanently delete all cleanup history.{' '}
            <span className="text-muted-foreground">Export history first?</span>
          </p>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await clearAllRecords()
                setRecords([])
                setShowClearConfirm(false)
              }}
              className="rounded-md bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:bg-destructive/90 transition-colors"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setShowClearConfirm(false)}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Loading state */}
      {loading && (
        <p className="text-sm text-muted-foreground py-4 text-center">Loading history…</p>
      )}

      {/* Empty state */}
      {!loading && idbAvailable && records.length === 0 && (
        <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <PackageSearch className="h-10 w-10 text-muted-foreground/40" />
          <p className="text-sm font-medium text-muted-foreground">No cleanup operations yet</p>
          <Link
            to="/admin/artifacts"
            className="text-xs text-primary hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            Start from the Artifact Explorer
          </Link>
        </div>
      )}

      {/* Record list */}
      {!loading && records.length > 0 && (
        <div className="space-y-3">
          {records.map((record) => (
            <CleanupHistoryCard key={record.id} record={record} />
          ))}
        </div>
      )}
    </div>
  )
}

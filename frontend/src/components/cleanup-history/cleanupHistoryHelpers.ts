import type { CleanupHistoryRecord } from '../../db/cleanupHistoryDb'

// ---------------------------------------------------------------------------
// Status derivation
// ---------------------------------------------------------------------------

/**
 * Derives the display-level verification status for a cleanup history record.
 *
 * - 'verified'   — verification.isVerified is true
 * - 'partial'    — cleanup ended, polling produced an actual measurement, but
 *                  the byte count never dropped to the expected level
 * - 'unverified' — no verification data, or polling hasn't produced a reading yet
 */
export function deriveVerificationStatus(
  record: CleanupHistoryRecord
): 'verified' | 'partial' | 'unverified' {
  const { verification, status } = record

  if (!verification) return 'unverified'
  if (verification.isVerified) return 'verified'
  if (status !== 'running' && verification.actualBytes !== null) return 'partial'
  return 'unverified'
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

/**
 * Returns a new array of records sorted newest-first by startedAt (epoch ms).
 * Does not mutate the input array.
 */
export function sortRecordsDesc(records: CleanupHistoryRecord[]): CleanupHistoryRecord[] {
  return [...records].sort((a, b) => b.startedAt - a.startedAt)
}

// ---------------------------------------------------------------------------
// JSON export
// ---------------------------------------------------------------------------

/**
 * Serialises an array of history records to a pretty-printed JSON string.
 * Exported for testability — use exportHistoryJson for the browser download.
 */
export function buildHistoryJsonString(records: CleanupHistoryRecord[]): string {
  return JSON.stringify(records, null, 2)
}

/**
 * Triggers a JSON file download in the browser for the full history array.
 * Filename: gitlab-helper-cleanup-history-{YYYY-MM-DD}.json
 *
 * Follows the same pure-function + DOM side-effect pattern as exportArtifactsCSV
 * from Phase 13.
 */
export function exportHistoryJson(records: CleanupHistoryRecord[]): void {
  const jsonContent = buildHistoryJsonString(records)
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const today = new Date().toISOString().slice(0, 10)
  const filename = `gitlab-helper-cleanup-history-${today}.json`

  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

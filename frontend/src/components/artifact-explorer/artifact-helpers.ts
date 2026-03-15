import { formatBytes } from '../../lib/format-bytes'
import type { GitLabJob, ArtifactFilters, PreviewStats } from './artifact-types'

/**
 * Returns the artifact size in bytes for a job.
 *
 * Prefers `artifacts_file.size` — this is the downloadable archive and
 * matches what GitLab tracks for disk usage / what cleanup actually frees.
 * Falls back to `sum(artifacts[].size)` only when `artifacts_file` is null
 * (some artifact types like trace don't produce an archive).
 */
export function getJobTotalSize(job: GitLabJob): number {
  if (job.artifacts_file && job.artifacts_file.size > 0) {
    return job.artifacts_file.size
  }
  return job.artifacts.reduce((sum, a) => sum + a.size, 0)
}

/**
 * Deduplicate jobs by ID, keeping the last occurrence (most recent data).
 * Logs a warning when duplicates are found to aid debugging.
 */
export function deduplicateJobs(jobs: GitLabJob[]): GitLabJob[] {
  const seen = new Map<number, number>() // id → index
  let dupeCount = 0
  for (let i = 0; i < jobs.length; i++) {
    if (seen.has(jobs[i].id)) dupeCount++
    seen.set(jobs[i].id, i)
  }
  if (dupeCount > 0) {
    console.warn(`[artifact-helpers] Deduplicated ${dupeCount} duplicate job(s) from ${jobs.length} entries`)
  }
  if (dupeCount === 0) return jobs
  return Array.from(seen.values()).map((idx) => jobs[idx])
}

/**
 * For each unique (ref, job_name) pair, finds the job with the highest ID
 * among those with status === 'success' and marks it as locked.
 *
 * Locked jobs represent the most recent successful artifact for a given ref
 * and should not be deleted.
 */
export function computeLockedJobIds(jobs: GitLabJob[]): Set<number> {
  // Group jobs by `ref::name`
  const groups = new Map<string, GitLabJob[]>()
  for (const job of jobs) {
    const key = `${job.ref}::${job.name}`
    const group = groups.get(key)
    if (group) {
      group.push(job)
    } else {
      groups.set(key, [job])
    }
  }

  const locked = new Set<number>()
  for (const group of groups.values()) {
    const successJobs = group.filter((j) => j.status === 'success')
    if (successJobs.length === 0) continue
    // Highest ID = most recent job (GitLab IDs are monotonically increasing)
    const mostRecent = successJobs.reduce((best, j) => (j.id > best.id ? j : best))
    locked.add(mostRecent.id)
  }
  return locked
}

/**
 * Applies all non-null filter predicates to the job list.
 * All active filters are ANDed together.
 */
export function applyArtifactFilters(jobs: GitLabJob[], filters: ArtifactFilters): GitLabJob[] {
  return jobs.filter((job) => {
    if (filters.minAgeDays !== null) {
      const ageMs = Date.now() - new Date(job.created_at).getTime()
      const ageDays = ageMs / (24 * 60 * 60 * 1000)
      if (ageDays < filters.minAgeDays) return false
    }

    if (filters.minSizeBytes !== null) {
      if (getJobTotalSize(job) < filters.minSizeBytes) return false
    }

    if (filters.ref !== null) {
      if (job.ref !== filters.ref) return false
    }

    if (filters.status !== null) {
      if (job.status !== filters.status) return false
    }

    if (filters.fileType !== null) {
      if (!job.artifacts.some((a) => a.file_type === filters.fileType)) return false
    }

    return true
  })
}

/**
 * Wraps a CSV field value per RFC 4180:
 * - If the value contains commas, double quotes, or newlines, wrap in double quotes.
 * - Escape internal double quotes by doubling them.
 */
function csvField(value: string | number): string {
  const str = String(value)
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

/**
 * Builds a RFC 4180-compliant CSV string from a list of jobs.
 * Exported for testability — use exportArtifactsCSV for the download trigger.
 */
export function buildArtifactsCsvString(jobs: GitLabJob[]): string {
  const header = 'Job ID,Job Name,Pipeline Ref,Status,Created Date,Artifact Count,Total Size (bytes),Total Size'
  const rows = jobs.map((job) => {
    const totalBytes = getJobTotalSize(job)
    return [
      csvField(job.id),
      csvField(job.name),
      csvField(job.ref),
      csvField(job.status),
      csvField(job.created_at),
      csvField(job.artifacts.length),
      csvField(totalBytes),
      csvField(formatBytes(totalBytes)),
    ].join(',')
  })
  return [header, ...rows].join('\n')
}

/**
 * Triggers a CSV file download in the browser for the given job list.
 * Filename: {projectName}-artifacts-{YYYY-MM-DD}.csv
 */
export function exportArtifactsCSV(jobs: GitLabJob[], projectName: string): void {
  const csvContent = buildArtifactsCsvString(jobs)
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const today = new Date().toISOString().slice(0, 10)
  const filename = `${projectName}-artifacts-${today}.csv`

  const link = document.createElement('a')
  link.setAttribute('href', url)
  link.setAttribute('download', filename)
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Computes current total, selected, and predicted byte counts for the cleanup preview panel.
 */
export function computePreviewStats(allJobs: GitLabJob[], selectedIds: Set<number>): PreviewStats {
  let currentTotalBytes = 0
  let selectedBytes = 0

  for (const job of allJobs) {
    const size = getJobTotalSize(job)
    currentTotalBytes += size
    if (selectedIds.has(job.id)) {
      selectedBytes += size
    }
  }

  return {
    currentTotalBytes,
    selectedBytes,
    predictedBytes: currentTotalBytes - selectedBytes,
    selectedCount: selectedIds.size,
  }
}

import { describe, it, expect } from 'vitest'
import {
  computeLockedJobIds,
  applyArtifactFilters,
  buildArtifactsCsvString,
  computePreviewStats,
  getJobTotalSize,
  deduplicateJobs,
} from './artifact-helpers'
import type { GitLabJob, ArtifactFilters } from './artifact-types'

// ---------------------------------------------------------------------------
// Factory helper — creates a minimal GitLabJob with sensible defaults
// ---------------------------------------------------------------------------
function makeJob(overrides: Partial<GitLabJob> & { id: number }): GitLabJob {
  return {
    name: 'build',
    status: 'success',
    ref: 'main',
    created_at: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString(), // 60 days ago
    started_at: null,
    finished_at: null,
    stage: 'build',
    web_url: `https://gitlab.example.com/jobs/${overrides.id}`,
    artifacts_file: null,
    artifacts: [],
    pipeline: {
      id: 100,
      project_id: 1,
      ref: overrides.ref ?? 'main',
      sha: 'abc123',
      status: 'success',
      web_url: 'https://gitlab.example.com/pipelines/100',
    },
    ...overrides,
  }
}

function makeArtifact(size: number, file_type = 'archive') {
  return { file_type, size, filename: 'artifacts.zip', file_format: 'zip' }
}

// ---------------------------------------------------------------------------
// getJobTotalSize
// ---------------------------------------------------------------------------
describe('getJobTotalSize', () => {
  it('returns 0 for a job with no artifacts', () => {
    const job = makeJob({ id: 1, artifacts: [] })
    expect(getJobTotalSize(job)).toBe(0)
  })

  it('prefers artifacts_file.size when present (canonical disk usage)', () => {
    const job = makeJob({
      id: 2,
      artifacts: [makeArtifact(3000), makeArtifact(2000)],
      artifacts_file: { filename: 'artifacts.zip', size: 5000 },
    })
    // artifacts_file is what GitLab tracks — always preferred
    expect(getJobTotalSize(job)).toBe(5000)
  })

  it('falls back to sum of artifacts[].size when artifacts_file is null', () => {
    const job = makeJob({
      id: 3,
      artifacts: [makeArtifact(500), makeArtifact(300), makeArtifact(200)],
    })
    expect(getJobTotalSize(job)).toBe(1000)
  })

  it('uses artifacts_file.size even when sum of artifacts is larger', () => {
    const job = makeJob({
      id: 4,
      artifacts: [makeArtifact(1000), makeArtifact(500), makeArtifact(200)],
      artifacts_file: { filename: 'artifacts.zip', size: 1000 },
    })
    // artifacts_file is the canonical metric — don't use sum which may double-count
    expect(getJobTotalSize(job)).toBe(1000)
  })

  it('falls back to sum when artifacts_file.size is 0', () => {
    const job = makeJob({
      id: 5,
      artifacts: [makeArtifact(800)],
      artifacts_file: { filename: 'artifacts.zip', size: 0 },
    })
    expect(getJobTotalSize(job)).toBe(800)
  })
})

describe('deduplicateJobs', () => {
  it('returns same array when no duplicates', () => {
    const jobs = [makeJob({ id: 1 }), makeJob({ id: 2 }), makeJob({ id: 3 })]
    const result = deduplicateJobs(jobs)
    expect(result).toBe(jobs) // same reference — no copy needed
  })

  it('removes duplicate IDs keeping the last occurrence', () => {
    const jobs = [
      makeJob({ id: 1, name: 'first' }),
      makeJob({ id: 2 }),
      makeJob({ id: 1, name: 'second' }),
    ]
    const result = deduplicateJobs(jobs)
    expect(result).toHaveLength(2)
    expect(result.find((j) => j.id === 1)!.name).toBe('second')
    expect(result.find((j) => j.id === 2)).toBeDefined()
  })

  it('handles empty array', () => {
    expect(deduplicateJobs([])).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// computeLockedJobIds
// ---------------------------------------------------------------------------
describe('computeLockedJobIds', () => {
  it('returns empty Set for empty input', () => {
    expect(computeLockedJobIds([])).toEqual(new Set())
  })

  it('returns the highest-ID success job per (ref, name) group', () => {
    // Group (main, build): jobs 1 (success), 3 (success), 5 (success) → lock 5
    // Group (develop, build): jobs 2 (success), 4 (success) → lock 4
    const jobs: GitLabJob[] = [
      makeJob({ id: 1, ref: 'main', name: 'build', status: 'success' }),
      makeJob({ id: 2, ref: 'develop', name: 'build', status: 'success' }),
      makeJob({ id: 3, ref: 'main', name: 'build', status: 'success' }),
      makeJob({ id: 4, ref: 'develop', name: 'build', status: 'success' }),
      makeJob({ id: 5, ref: 'main', name: 'build', status: 'success' }),
    ]
    const locked = computeLockedJobIds(jobs)
    expect(locked).toEqual(new Set([4, 5]))
  })

  it('does not lock a group that has no success jobs', () => {
    const jobs: GitLabJob[] = [
      makeJob({ id: 10, ref: 'main', name: 'deploy', status: 'failed' }),
      makeJob({ id: 11, ref: 'main', name: 'deploy', status: 'canceled' }),
    ]
    expect(computeLockedJobIds(jobs)).toEqual(new Set())
  })

  it('handles a single-job group correctly', () => {
    const jobs: GitLabJob[] = [
      makeJob({ id: 7, ref: 'feature', name: 'test', status: 'success' }),
    ]
    expect(computeLockedJobIds(jobs)).toEqual(new Set([7]))
  })
})

// ---------------------------------------------------------------------------
// applyArtifactFilters
// ---------------------------------------------------------------------------
describe('applyArtifactFilters', () => {
  const noFilters: ArtifactFilters = {
    minAgeDays: null,
    minSizeBytes: null,
    ref: null,
    status: null,
    fileType: null,
  }

  it('returns all jobs when all filters are null', () => {
    const jobs = [makeJob({ id: 1 }), makeJob({ id: 2 })]
    expect(applyArtifactFilters(jobs, noFilters)).toHaveLength(2)
  })

  it('filters out jobs newer than minAgeDays', () => {
    const oldJob = makeJob({
      id: 1,
      created_at: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
    })
    const newJob = makeJob({
      id: 2,
      created_at: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString(),
    })
    const result = applyArtifactFilters([oldJob, newJob], { ...noFilters, minAgeDays: 30 })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(1)
  })

  it('filters out jobs smaller than minSizeBytes', () => {
    const bigJob = makeJob({ id: 1, artifacts_file: { filename: 'a.zip', size: 2_000_000 }, artifacts: [makeArtifact(0)] })
    const smallJob = makeJob({ id: 2, artifacts_file: { filename: 'a.zip', size: 500 }, artifacts: [makeArtifact(0)] })
    const result = applyArtifactFilters([bigJob, smallJob], {
      ...noFilters,
      minSizeBytes: 1_000_000,
    })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(1)
  })

  it('filters to only jobs matching the specified ref', () => {
    const mainJob = makeJob({ id: 1, ref: 'main' })
    const devJob = makeJob({ id: 2, ref: 'develop' })
    const result = applyArtifactFilters([mainJob, devJob], { ...noFilters, ref: 'main' })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(1)
  })

  it('filters to only jobs matching the specified status', () => {
    const successJob = makeJob({ id: 1, status: 'success' })
    const failedJob = makeJob({ id: 2, status: 'failed' })
    const result = applyArtifactFilters([successJob, failedJob], {
      ...noFilters,
      status: 'success',
    })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(1)
  })

  it('filters to only jobs containing the specified fileType', () => {
    const archiveJob = makeJob({ id: 1, artifacts: [makeArtifact(100, 'archive')] })
    const traceJob = makeJob({ id: 2, artifacts: [makeArtifact(100, 'trace')] })
    const result = applyArtifactFilters([archiveJob, traceJob], {
      ...noFilters,
      fileType: 'archive',
    })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(1)
  })

  it('correctly intersects multiple filters', () => {
    // Only id=3 is old enough AND large enough AND on main AND success
    const jobs: GitLabJob[] = [
      makeJob({ id: 1, ref: 'main', status: 'success', artifacts: [makeArtifact(500)] }), // too small
      makeJob({ id: 2, ref: 'develop', status: 'success', artifacts: [makeArtifact(2_000_000)] }), // wrong ref
      makeJob({
        id: 3,
        ref: 'main',
        status: 'success',
        artifacts: [makeArtifact(2_000_000)],
        created_at: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    ]
    const result = applyArtifactFilters(jobs, {
      minAgeDays: 30,
      minSizeBytes: 1_000_000,
      ref: 'main',
      status: 'success',
      fileType: null,
    })
    expect(result).toHaveLength(1)
    expect(result[0].id).toBe(3)
  })
})

// ---------------------------------------------------------------------------
// buildArtifactsCsvString
// ---------------------------------------------------------------------------
describe('buildArtifactsCsvString', () => {
  it('returns a string with the correct CSV header row', () => {
    const csv = buildArtifactsCsvString([])
    const firstLine = csv.split('\n')[0]
    expect(firstLine).toBe(
      'Job ID,Job Name,Pipeline Ref,Status,Created Date,Artifact Count,Total Size (bytes),Total Size'
    )
  })

  it('includes correct column values per row', () => {
    const job = makeJob({
      id: 42,
      name: 'build-job',
      ref: 'main',
      status: 'success',
      created_at: '2026-01-15T12:00:00.000Z',
      artifacts: [makeArtifact(1024)],
    })
    const csv = buildArtifactsCsvString([job])
    const lines = csv.split('\n')
    expect(lines).toHaveLength(2) // header + 1 data row
    const dataRow = lines[1]
    expect(dataRow).toContain('42')
    expect(dataRow).toContain('build-job')
    expect(dataRow).toContain('main')
    expect(dataRow).toContain('success')
    expect(dataRow).toContain('1024')
  })

  it('escapes double quotes in job names per RFC 4180', () => {
    const job = makeJob({ id: 1, name: 'build "special" job' })
    const csv = buildArtifactsCsvString([job])
    expect(csv).toContain('"build ""special"" job"')
  })

  it('wraps fields containing commas in double quotes', () => {
    const job = makeJob({ id: 1, name: 'build,deploy' })
    const csv = buildArtifactsCsvString([job])
    expect(csv).toContain('"build,deploy"')
  })
})

// ---------------------------------------------------------------------------
// computePreviewStats
// ---------------------------------------------------------------------------
describe('computePreviewStats', () => {
  it('returns correct currentTotalBytes, selectedBytes, and predictedBytes', () => {
    const jobs: GitLabJob[] = [
      makeJob({ id: 1, artifacts: [makeArtifact(1000)] }),
      makeJob({ id: 2, artifacts: [makeArtifact(2000)] }),
      makeJob({ id: 3, artifacts: [makeArtifact(3000)] }),
    ]
    const selectedIds = new Set([1, 3])
    const stats = computePreviewStats(jobs, selectedIds)
    expect(stats.currentTotalBytes).toBe(6000)
    expect(stats.selectedBytes).toBe(4000)
    expect(stats.predictedBytes).toBe(2000)
    expect(stats.selectedCount).toBe(2)
  })

  it('returns all zeros when no jobs are selected', () => {
    const jobs: GitLabJob[] = [makeJob({ id: 1, artifacts: [makeArtifact(5000)] })]
    const stats = computePreviewStats(jobs, new Set())
    expect(stats.currentTotalBytes).toBe(5000)
    expect(stats.selectedBytes).toBe(0)
    expect(stats.predictedBytes).toBe(5000)
    expect(stats.selectedCount).toBe(0)
  })

  it('returns zeros for all when input is empty', () => {
    const stats = computePreviewStats([], new Set())
    expect(stats.currentTotalBytes).toBe(0)
    expect(stats.selectedBytes).toBe(0)
    expect(stats.predictedBytes).toBe(0)
    expect(stats.selectedCount).toBe(0)
  })
})

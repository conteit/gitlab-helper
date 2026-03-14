/**
 * Types for the Artifact Explorer feature.
 *
 * GitLabJob mirrors the GitLab Jobs REST API response shape.
 * ArtifactFilters defines the filter state used in client-side filtering.
 * NdjsonMessage is the discriminated union for streaming backend responses.
 * PreviewStats holds computed cleanup impact numbers.
 */

export type JobStatus =
  | 'success'
  | 'failed'
  | 'canceled'
  | 'pending'
  | 'running'
  | 'skipped'
  | 'manual'
  | 'created'

export interface GitLabArtifact {
  id: number
  file_type: string
  size: number
  filename: string
  file_format: string | null
}

export interface GitLabArtifactsFile {
  filename: string
  size: number
}

export interface GitLabPipeline {
  id: number
  project_id: number
  ref: string
  sha: string
  status: string
  web_url: string
}

export interface GitLabJob {
  id: number
  name: string
  status: JobStatus
  ref: string
  created_at: string
  started_at: string | null
  finished_at: string | null
  stage: string
  web_url: string
  artifacts_file: GitLabArtifactsFile | null
  artifacts: GitLabArtifact[]
  pipeline: GitLabPipeline
}

export interface ArtifactFilters {
  minAgeDays: number | null
  minSizeBytes: number | null
  ref: string | null
  status: string | null
  fileType: string | null
}

export const DEFAULT_FILTERS: ArtifactFilters = {
  minAgeDays: null,
  minSizeBytes: null,
  ref: null,
  status: null,
  fileType: null,
}

export type NdjsonMessage =
  | { type: 'batch'; jobs: GitLabJob[] }
  | { type: 'done'; totalFetched: number }
  | { type: 'error'; message: string }

export interface PreviewStats {
  currentTotalBytes: number
  selectedBytes: number
  predictedBytes: number
  selectedCount: number
}

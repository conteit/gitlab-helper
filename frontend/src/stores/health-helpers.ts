// ─── Frontend-local type mirrors of backend API response shapes ──────────────
// These mirror backend types — do NOT import from backend.

export interface ProjectStatistics {
  commit_count: number;
  storage_size: number;
  repository_size: number;
  wiki_size: number;
  lfs_objects_size: number;
  job_artifacts_size: number;
  pipeline_artifacts_size: number;
  packages_size: number;
  snippets_size: number;
  uploads_size: number;
  container_registry_size: number;
}

export interface ProjectWithStats {
  id: number;
  name: string;
  path_with_namespace: string;
  statistics: ProjectStatistics;
}

export interface SidekiqQueueStats {
  backlog: number;
  latency: number;
}

export interface SidekiqProcess {
  pid: number;
  tag: string;
  started_at: string;
  queues: string[];
  concurrency: number;
  busy: number;
}

export interface SidekiqJobs {
  processed: number;
  failed: number;
  enqueued: number;
  dead: number;
}

export interface SidekiqCompoundMetrics {
  queues: Record<string, SidekiqQueueStats>;
  processes: SidekiqProcess[];
  jobs: SidekiqJobs;
}

/** Shape returned by /api/monitoring/storage-summary */
export interface StorageSummary {
  totalBytes: number;
  projectCount: number;
  lastScannedAt: string;
}

// ─── Snapshot types ───────────────────────────────────────────────────────────

export type HealthStatus = 'green' | 'amber' | 'red' | 'unavailable' | 'loading';

export interface StorageSnapshot {
  totalBytes: number;
  usedPercent: number;
  byType: Record<string, number>;
  topProjects: Array<{ id: number; name: string; group: string; artifactBytes: number }>;
  status: HealthStatus;
  lastScannedAt: Date | null;
}

export interface SidekiqSnapshot {
  busyWorkers: number;
  totalConcurrency: number;
  totalBacklog: number;
  maxLatency: number;
  status: HealthStatus;
}

export interface ActiveCleanup {
  projectId: number;
  projectName: string;
  startedBy: number;
  startedAt: Date;
}

// ─── Pure helper functions ────────────────────────────────────────────────────

/**
 * Compute storage health status from a usage percentage.
 * green: < 60%, amber: 60–79.9%, red: >= 80%
 * Kept for Phase 12 when a disk quota may be configured.
 */
export function getStorageStatus(percent: number): HealthStatus {
  if (percent >= 80) return 'red';
  if (percent >= 60) return 'amber';
  return 'green';
}

const GB = 1024 * 1024 * 1024;

/**
 * Compute storage health status based on absolute byte thresholds.
 * GitLab self-managed has no total disk quota API, so we use absolute usage:
 * green: < 50 GB, amber: 50–100 GB, red: >= 100 GB
 */
export function getAbsoluteStorageStatus(totalBytes: number): HealthStatus {
  if (totalBytes >= 100 * GB) return 'red';
  if (totalBytes >= 50 * GB) return 'amber';
  return 'green';
}

/**
 * Compute Sidekiq health status from queue backlog, max queue latency (seconds),
 * and worker load percentage.
 * red:   backlog > 1000 OR maxLatency > 60
 * amber: backlog > 100  OR loadPercent > 80
 * green: otherwise
 */
export function getSidekiqStatus(
  backlog: number,
  maxLatency: number,
  loadPercent: number
): HealthStatus {
  if (backlog > 1000 || maxLatency > 60) return 'red';
  if (backlog > 100 || loadPercent > 80) return 'amber';
  return 'green';
}

/**
 * Aggregate a full project list (admin path) into a StorageSnapshot.
 * - Sums storage_size for totalBytes
 * - Sorts top 10 by job_artifacts_size descending
 * - Sums each stat category into byType
 * - When storageLimitBytes is provided: computes usedPercent and uses percentage-based status
 * - When storageLimitBytes is null: usedPercent is 0 and uses absolute byte thresholds
 */
export function buildStorageSnapshot(
  projects: ProjectWithStats[],
  storageLimitBytes: number | null = null,
): StorageSnapshot {
  let totalBytes = 0;
  const byType: Record<string, number> = {
    artifacts: 0,
    repositories: 0,
    lfs: 0,
    packages: 0,
    container_registry: 0,
    wiki: 0,
    uploads: 0,
    snippets: 0,
    pipeline_artifacts: 0,
  };

  for (const p of projects) {
    const s = p.statistics;
    totalBytes += s.storage_size;
    byType['artifacts'] += s.job_artifacts_size;
    byType['repositories'] += s.repository_size;
    byType['lfs'] += s.lfs_objects_size;
    byType['packages'] += s.packages_size;
    byType['container_registry'] += s.container_registry_size;
    byType['wiki'] += s.wiki_size;
    byType['uploads'] += s.uploads_size;
    byType['snippets'] += s.snippets_size;
    byType['pipeline_artifacts'] += s.pipeline_artifacts_size;
  }

  const topProjects = [...projects]
    .sort((a, b) => b.statistics.job_artifacts_size - a.statistics.job_artifacts_size)
    .slice(0, 10)
    .map((p) => {
      // Extract group path: "group/subgroup/project" → "group/subgroup"
      const lastSlash = p.path_with_namespace.lastIndexOf('/');
      const group = lastSlash > 0 ? p.path_with_namespace.substring(0, lastSlash) : '';
      return {
        id: p.id,
        name: p.name,
        group,
        artifactBytes: p.statistics.job_artifacts_size,
      };
    });

  const usedPercent =
    storageLimitBytes !== null && storageLimitBytes > 0
      ? Math.min((totalBytes / storageLimitBytes) * 100, 100)
      : 0;

  const status =
    storageLimitBytes !== null && storageLimitBytes > 0
      ? getStorageStatus(usedPercent)
      : getAbsoluteStorageStatus(totalBytes);

  return {
    totalBytes,
    usedPercent,
    byType,
    topProjects,
    status,
    lastScannedAt: new Date(),
  };
}

/**
 * Map SidekiqCompoundMetrics (admin path) into a SidekiqSnapshot.
 * - Sums busy and concurrency from processes
 * - Sums backlog and finds max latency across queues
 */
export function buildSidekiqSnapshot(data: SidekiqCompoundMetrics): SidekiqSnapshot {
  let busyWorkers = 0;
  let totalConcurrency = 0;

  for (const proc of data.processes) {
    busyWorkers += proc.busy;
    totalConcurrency += proc.concurrency;
  }

  let totalBacklog = 0;
  let maxLatency = 0;

  for (const queue of Object.values(data.queues)) {
    totalBacklog += queue.backlog;
    if (queue.latency > maxLatency) maxLatency = queue.latency;
  }

  const loadPercent =
    totalConcurrency > 0 ? (busyWorkers / totalConcurrency) * 100 : 0;

  return {
    busyWorkers,
    totalConcurrency,
    totalBacklog,
    maxLatency,
    status: getSidekiqStatus(totalBacklog, maxLatency, loadPercent),
  };
}

/**
 * Build a StorageSnapshot from summary-only data (non-admin path).
 * Non-admins get total storage bytes but no per-project breakdown.
 * - byType is empty (no breakdown available)
 * - topProjects is empty
 * - When storageLimitBytes is provided: computes usedPercent and uses percentage-based status
 * - When storageLimitBytes is null: usedPercent is 0 and uses absolute byte thresholds
 */
export function buildStorageSummarySnapshot(
  summary: StorageSummary,
  storageLimitBytes: number | null = null,
): StorageSnapshot {
  const usedPercent =
    storageLimitBytes !== null && storageLimitBytes > 0
      ? Math.min((summary.totalBytes / storageLimitBytes) * 100, 100)
      : 0;

  const status =
    storageLimitBytes !== null && storageLimitBytes > 0
      ? getStorageStatus(usedPercent)
      : getAbsoluteStorageStatus(summary.totalBytes);

  return {
    totalBytes: summary.totalBytes,
    usedPercent,
    byType: {},
    topProjects: [],
    status,
    lastScannedAt: new Date(summary.lastScannedAt),
  };
}

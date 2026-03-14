import { describe, it, expect } from 'vitest';
import {
  getStorageStatus,
  getAbsoluteStorageStatus,
  getSidekiqStatus,
  buildStorageSnapshot,
  buildSidekiqSnapshot,
  buildStorageSummarySnapshot,
} from './health-helpers';
import type { ProjectWithStats, SidekiqCompoundMetrics, StorageSummary } from './health-helpers';

const GB = 1024 * 1024 * 1024;

describe('getStorageStatus', () => {
  it('returns green for 0%', () => {
    expect(getStorageStatus(0)).toBe('green');
  });

  it('returns green for 59.9%', () => {
    expect(getStorageStatus(59.9)).toBe('green');
  });

  it('returns amber for 60%', () => {
    expect(getStorageStatus(60)).toBe('amber');
  });

  it('returns amber for 79.9%', () => {
    expect(getStorageStatus(79.9)).toBe('amber');
  });

  it('returns red for 80%', () => {
    expect(getStorageStatus(80)).toBe('red');
  });

  it('returns red for 100%', () => {
    expect(getStorageStatus(100)).toBe('red');
  });
});

describe('getAbsoluteStorageStatus', () => {
  it('returns green for 0 bytes', () => {
    expect(getAbsoluteStorageStatus(0)).toBe('green');
  });

  it('returns green for 10 GB', () => {
    expect(getAbsoluteStorageStatus(10 * GB)).toBe('green');
  });

  it('returns amber for 50 GB', () => {
    expect(getAbsoluteStorageStatus(50 * GB)).toBe('amber');
  });

  it('returns amber for 75 GB', () => {
    expect(getAbsoluteStorageStatus(75 * GB)).toBe('amber');
  });

  it('returns red for 100 GB', () => {
    expect(getAbsoluteStorageStatus(100 * GB)).toBe('red');
  });

  it('returns red for 200 GB', () => {
    expect(getAbsoluteStorageStatus(200 * GB)).toBe('red');
  });
});

describe('getSidekiqStatus', () => {
  it('returns red when backlog > 1000', () => {
    expect(getSidekiqStatus(1001, 0, 0)).toBe('red');
  });

  it('returns red when maxLatency > 60', () => {
    expect(getSidekiqStatus(0, 61, 0)).toBe('red');
  });

  it('returns amber when backlog > 100', () => {
    expect(getSidekiqStatus(101, 0, 0)).toBe('amber');
  });

  it('returns amber when loadPercent > 80', () => {
    expect(getSidekiqStatus(0, 0, 81)).toBe('amber');
  });

  it('returns green with low values', () => {
    expect(getSidekiqStatus(10, 5, 50)).toBe('green');
  });

  it('red takes precedence over amber (high backlog + latency)', () => {
    expect(getSidekiqStatus(1500, 90, 90)).toBe('red');
  });
});

describe('buildStorageSnapshot', () => {
  const makeProject = (id: number, overrides: Partial<ProjectWithStats['statistics']> = {}): ProjectWithStats => ({
    id,
    name: `project-${id}`,
    path_with_namespace: `group/project-${id}`,
    statistics: {
      commit_count: 100,
      storage_size: 1000,
      repository_size: 200,
      wiki_size: 50,
      lfs_objects_size: 100,
      job_artifacts_size: 300,
      pipeline_artifacts_size: 50,
      packages_size: 100,
      snippets_size: 10,
      uploads_size: 20,
      container_registry_size: 170,
      ...overrides,
    },
  });

  it('returns zero-snapshot for empty projects array', () => {
    const snapshot = buildStorageSnapshot([]);
    expect(snapshot.totalBytes).toBe(0);
    expect(snapshot.topProjects).toHaveLength(0);
    expect(snapshot.lastScannedAt).toBeInstanceOf(Date);
  });

  it('aggregates totalBytes from all projects', () => {
    const projects = [
      makeProject(1, { storage_size: 1000 }),
      makeProject(2, { storage_size: 2000 }),
      makeProject(3, { storage_size: 3000 }),
    ];
    const snapshot = buildStorageSnapshot(projects);
    expect(snapshot.totalBytes).toBe(6000);
  });

  it('returns top projects sorted by job_artifacts_size desc (up to 10)', () => {
    const projects = [
      makeProject(1, { job_artifacts_size: 100 }),
      makeProject(2, { job_artifacts_size: 500 }),
      makeProject(3, { job_artifacts_size: 300 }),
      makeProject(4, { job_artifacts_size: 200 }),
    ];
    const snapshot = buildStorageSnapshot(projects);
    // 4 projects < 10 limit — all should be returned
    expect(snapshot.topProjects).toHaveLength(4);
    expect(snapshot.topProjects[0].id).toBe(2);
    expect(snapshot.topProjects[1].id).toBe(3);
    expect(snapshot.topProjects[2].id).toBe(4);
    expect(snapshot.topProjects[3].id).toBe(1);
  });

  it('limits to top 10 when more than 10 projects exist', () => {
    // Create 12 projects with distinct job_artifacts_size values
    const projects = [
      makeProject(1,  { job_artifacts_size: 1200 }),
      makeProject(2,  { job_artifacts_size: 1100 }),
      makeProject(3,  { job_artifacts_size: 1000 }),
      makeProject(4,  { job_artifacts_size: 900 }),
      makeProject(5,  { job_artifacts_size: 800 }),
      makeProject(6,  { job_artifacts_size: 700 }),
      makeProject(7,  { job_artifacts_size: 600 }),
      makeProject(8,  { job_artifacts_size: 500 }),
      makeProject(9,  { job_artifacts_size: 400 }),
      makeProject(10, { job_artifacts_size: 300 }),
      makeProject(11, { job_artifacts_size: 200 }), // should be excluded
      makeProject(12, { job_artifacts_size: 100 }), // should be excluded
    ];
    const snapshot = buildStorageSnapshot(projects);
    expect(snapshot.topProjects).toHaveLength(10);
    // Top 10 should be projects 1–10 in descending order
    expect(snapshot.topProjects.map((p) => p.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('computes byType sums across all projects', () => {
    const projects = [
      makeProject(1, { job_artifacts_size: 100, repository_size: 200, lfs_objects_size: 50 }),
      makeProject(2, { job_artifacts_size: 200, repository_size: 300, lfs_objects_size: 100 }),
    ];
    const snapshot = buildStorageSnapshot(projects);
    expect(snapshot.byType['artifacts']).toBe(300);
    expect(snapshot.byType['repositories']).toBe(500);
    expect(snapshot.byType['lfs']).toBe(150);
  });

  it('sets lastScannedAt to a Date instance', () => {
    const before = new Date();
    const snapshot = buildStorageSnapshot([makeProject(1)]);
    const after = new Date();
    expect(snapshot.lastScannedAt).toBeInstanceOf(Date);
    expect(snapshot.lastScannedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(snapshot.lastScannedAt!.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it('sets status to green for small absolute usage (1000 bytes)', () => {
    const snapshot = buildStorageSnapshot([makeProject(1, { storage_size: 1000 })]);
    expect(snapshot.status).toBe('green');
  });

  it('sets usedPercent to 0 when no storageLimitBytes provided', () => {
    const snapshot = buildStorageSnapshot([makeProject(1, { storage_size: 1000 })]);
    expect(snapshot.usedPercent).toBe(0);
  });

  describe('with storageLimitBytes', () => {
    it('computes usedPercent proportionally', () => {
      // 100 GB used of 500 GB = 20%
      const projects = [makeProject(1, { storage_size: 100 * GB })];
      const snapshot = buildStorageSnapshot(projects, 500 * GB);
      expect(snapshot.usedPercent).toBeCloseTo(20, 5);
    });

    it('clamps usedPercent to 100 when usage exceeds limit', () => {
      const projects = [makeProject(1, { storage_size: 600 * GB })];
      const snapshot = buildStorageSnapshot(projects, 500 * GB);
      expect(snapshot.usedPercent).toBe(100);
    });

    it('uses percentage-based status: green below 60%', () => {
      const projects = [makeProject(1, { storage_size: 100 * GB })];
      const snapshot = buildStorageSnapshot(projects, 500 * GB); // 20%
      expect(snapshot.status).toBe('green');
    });

    it('uses percentage-based status: amber at 60%', () => {
      const projects = [makeProject(1, { storage_size: 300 * GB })];
      const snapshot = buildStorageSnapshot(projects, 500 * GB); // 60%
      expect(snapshot.status).toBe('amber');
    });

    it('uses percentage-based status: red at 80%', () => {
      const projects = [makeProject(1, { storage_size: 400 * GB })];
      const snapshot = buildStorageSnapshot(projects, 500 * GB); // 80%
      expect(snapshot.status).toBe('red');
    });

    it('uses absolute thresholds (not percentage) when storageLimitBytes is null', () => {
      // 110 GB with no limit -> red by absolute threshold (>=100 GB)
      const projects = [makeProject(1, { storage_size: 110 * GB })];
      const snapshot = buildStorageSnapshot(projects, null);
      expect(snapshot.status).toBe('red');
      expect(snapshot.usedPercent).toBe(0);
    });
  });
});

describe('buildSidekiqSnapshot', () => {
  const makeData = (overrides: Partial<SidekiqCompoundMetrics> = {}): SidekiqCompoundMetrics => ({
    queues: {
      default: { backlog: 5, latency: 2 },
      mailers: { backlog: 10, latency: 1 },
    },
    processes: [
      { pid: 1, tag: 'w1', started_at: '2024-01-01', queues: ['default'], concurrency: 10, busy: 3 },
      { pid: 2, tag: 'w2', started_at: '2024-01-01', queues: ['mailers'], concurrency: 5, busy: 1 },
    ],
    jobs: { processed: 1000, failed: 5, enqueued: 15, dead: 2 },
    ...overrides,
  });

  it('sums busyWorkers across all processes', () => {
    const snapshot = buildSidekiqSnapshot(makeData());
    expect(snapshot.busyWorkers).toBe(4); // 3 + 1
  });

  it('sums totalConcurrency across all processes', () => {
    const snapshot = buildSidekiqSnapshot(makeData());
    expect(snapshot.totalConcurrency).toBe(15); // 10 + 5
  });

  it('sums backlog across all queues', () => {
    const snapshot = buildSidekiqSnapshot(makeData());
    expect(snapshot.totalBacklog).toBe(15); // 5 + 10
  });

  it('finds max latency across queues', () => {
    const snapshot = buildSidekiqSnapshot(makeData());
    expect(snapshot.maxLatency).toBe(2);
  });

  it('handles empty queues object', () => {
    const snapshot = buildSidekiqSnapshot(makeData({ queues: {} }));
    expect(snapshot.totalBacklog).toBe(0);
    expect(snapshot.maxLatency).toBe(0);
  });

  it('handles empty processes array', () => {
    const snapshot = buildSidekiqSnapshot(makeData({ processes: [] }));
    expect(snapshot.busyWorkers).toBe(0);
    expect(snapshot.totalConcurrency).toBe(0);
  });

  it('sets status from getSidekiqStatus', () => {
    // Low values -> green
    const snapshot = buildSidekiqSnapshot(makeData());
    expect(snapshot.status).toBe('green');
  });

  it('sets red status when backlog exceeds 1000', () => {
    const snapshot = buildSidekiqSnapshot(makeData({
      queues: { default: { backlog: 1500, latency: 1 } },
    }));
    expect(snapshot.status).toBe('red');
  });
});

describe('buildStorageSummarySnapshot', () => {
  const makeSummary = (): StorageSummary => ({
    totalBytes: 5_000_000,
    projectCount: 42,
    lastScannedAt: '2024-06-01T10:00:00.000Z',
  });

  it('sets totalBytes from summary', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.totalBytes).toBe(5_000_000);
  });

  it('sets usedPercent to 0 (no quota for non-admin path)', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.usedPercent).toBe(0);
  });

  it('sets byType to empty object', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.byType).toEqual({});
  });

  it('sets topProjects to empty array', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.topProjects).toEqual([]);
  });

  it('sets lastScannedAt to parsed Date from string', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.lastScannedAt).toBeInstanceOf(Date);
    expect(snapshot.lastScannedAt!.toISOString()).toBe('2024-06-01T10:00:00.000Z');
  });

  it('sets status to green (no quota so always non-red)', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.status).toBe('green');
  });

  it('sets usedPercent to 0 when no storageLimitBytes provided', () => {
    const snapshot = buildStorageSummarySnapshot(makeSummary());
    expect(snapshot.usedPercent).toBe(0);
  });

  describe('with storageLimitBytes', () => {
    it('computes usedPercent proportionally', () => {
      // 5_000_000 bytes of 100 GB = ~0.005%
      const snapshot = buildStorageSummarySnapshot(makeSummary(), 100 * GB);
      expect(snapshot.usedPercent).toBeCloseTo(5_000_000 / (100 * GB) * 100, 5);
    });

    it('clamps usedPercent to 100 when usage exceeds limit', () => {
      const over = buildStorageSummarySnapshot({ totalBytes: 200 * GB, projectCount: 1, lastScannedAt: '2024-06-01T10:00:00.000Z' }, 100 * GB);
      expect(over.usedPercent).toBe(100);
    });

    it('uses percentage-based status: amber at 60%', () => {
      const snapshot = buildStorageSummarySnapshot(
        { totalBytes: 300 * GB, projectCount: 5, lastScannedAt: '2024-06-01T10:00:00.000Z' },
        500 * GB, // 60%
      );
      expect(snapshot.status).toBe('amber');
    });

    it('uses absolute thresholds when storageLimitBytes is null', () => {
      // 5_000_000 bytes < 50 GB -> green by absolute threshold
      const snapshot = buildStorageSummarySnapshot(makeSummary(), null);
      expect(snapshot.status).toBe('green');
      expect(snapshot.usedPercent).toBe(0);
    });
  });
});

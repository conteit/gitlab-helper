import { useEffect, useState } from 'react';
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore';
import { StorageDonut } from '../../components/monitoring/StorageDonut';
import { TopProjectsBar } from '../../components/monitoring/TopProjectsBar';
import { SidekiqPanel } from '../../components/monitoring/SidekiqPanel';
import { CleanupSummary } from '../../components/monitoring/CleanupSummary';

export function AdminMonitoringPage() {
  const [storageLimitBytes, setStorageLimitBytes] = useState<number | null>(null);

  const storage = useInstanceHealthStore((s) => s.storage);
  const sidekiq = useInstanceHealthStore((s) => s.sidekiq);
  const activeCleanup = useInstanceHealthStore((s) => s.activeCleanup);

  // Fetch storage limit config once on mount
  useEffect(() => {
    fetch('/api/admin/monitoring/config')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ success: boolean; data: { storageLimitBytes: number | null } }>;
      })
      .then((json) => {
        setStorageLimitBytes(json.data.storageLimitBytes);
      })
      .catch(() => {
        // Default to null (no limit) on error — page still renders with total only
        setStorageLimitBytes(null);
      });
  }, []);

  const lastScannedLabel = storage?.lastScannedAt
    ? storage.lastScannedAt.toLocaleString()
    : 'Not yet scanned';

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Storage &amp; Monitoring</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Last scanned: {lastScannedLabel}
        </p>
      </div>

      {/*
        Main grid:
        - Mobile (default): single column, all sections stacked
        - Large screens (lg+): 2-column grid
          - Left column: Storage Donut (top) + Sidekiq Workers (bottom)
          - Right column: Top Projects (spans both rows)
        Below grid: Artifact Cleanup (full width)
      */}
      <div className="grid gap-6 lg:grid-cols-2">

        {/* ── Storage Overview (donut chart) — lg: left column, row 1 ──────── */}
        <section
          aria-labelledby="storage-overview-heading"
          className="rounded-lg border border-border bg-card p-6 shadow-sm lg:order-1"
        >
          <h2
            id="storage-overview-heading"
            className="mb-4 text-base font-medium text-foreground"
          >
            Storage Overview
          </h2>

          {storage && Object.keys(storage.byType).length > 0 ? (
            <StorageDonut
              byType={storage.byType}
              totalBytes={storage.totalBytes}
              storageLimitBytes={storageLimitBytes}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {storage === null ? 'Loading storage data…' : 'No per-type storage data available.'}
            </p>
          )}
        </section>

        {/* ── Top Projects by Artifact Size — lg: right column, spans 2 rows ─ */}
        <section
          aria-labelledby="top-projects-heading"
          className="rounded-lg border border-border bg-card p-6 shadow-sm lg:order-2 lg:row-span-2"
        >
          <h2
            id="top-projects-heading"
            className="mb-4 text-base font-medium text-foreground"
          >
            Top Projects by Artifact Size
          </h2>
          <TopProjectsBar topProjects={storage?.topProjects ?? []} />
        </section>

        {/* ── Sidekiq Workers — lg: left column, row 2 ────────────────────── */}
        <section
          aria-labelledby="sidekiq-heading"
          className="rounded-lg border border-border bg-card p-6 shadow-sm lg:order-3"
        >
          <h2
            id="sidekiq-heading"
            className="mb-4 text-base font-medium text-foreground"
          >
            Sidekiq Workers
          </h2>
          <SidekiqPanel sidekiq={sidekiq} />
        </section>

      </div>

      {/* ── Artifact Cleanup — full width, outside grid ──────────────────────── */}
      <section
        aria-labelledby="cleanup-heading"
        className="rounded-lg border border-border bg-card p-6 shadow-sm"
      >
        <h2
          id="cleanup-heading"
          className="mb-4 text-base font-medium text-foreground"
        >
          Artifact Cleanup
        </h2>
        <CleanupSummary activeCleanup={activeCleanup} />
      </section>
    </div>
  );
}

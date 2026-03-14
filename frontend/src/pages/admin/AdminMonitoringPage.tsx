import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { useCleanupStore } from '../../stores/useCleanupStore'
import { StorageDonut } from '../../components/monitoring/StorageDonut'
import { TopProjectsBar } from '../../components/monitoring/TopProjectsBar'
import { SidekiqPanel } from '../../components/monitoring/SidekiqPanel'
import { CleanupHistoryTab } from '../../components/cleanup-history/CleanupHistoryTab'

type TabValue = 'overview' | 'history'

export function AdminMonitoringPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const storage = useInstanceHealthStore((s) => s.storage)
  const sidekiq = useInstanceHealthStore((s) => s.sidekiq)
  const storageLimitBytes = useInstanceHealthStore((s) => s.storageLimitBytes)
  const cleanupPhase = useCleanupStore((s) => s.phase)

  // Increment refreshCounter whenever cleanup transitions to 'complete' or 'aborted'
  const [refreshCounter, setRefreshCounter] = useState(0)
  const prevPhaseRef = useRef(cleanupPhase)
  useEffect(() => {
    const prev = prevPhaseRef.current
    prevPhaseRef.current = cleanupPhase
    if (prev !== cleanupPhase && (cleanupPhase === 'complete' || cleanupPhase === 'aborted')) {
      setRefreshCounter((n) => n + 1)
    }
  }, [cleanupPhase])

  const activeTab: TabValue =
    searchParams.get('tab') === 'history' ? 'history' : 'overview'

  const switchTab = (tab: TabValue) => {
    if (tab === 'overview') {
      setSearchParams({}, { replace: true })
    } else {
      setSearchParams({ tab }, { replace: true })
    }
  }

  const lastScannedLabel = storage?.lastScannedAt
    ? storage.lastScannedAt.toLocaleString()
    : 'Not yet scanned'

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Storage &amp; Monitoring</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Last scanned: {lastScannedLabel}
        </p>
      </div>

      {/* Tab bar */}
      <div
        role="tablist"
        aria-label="Monitoring sections"
        className="flex border-b border-border"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => switchTab('overview')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'overview'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => switchTab('history')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'history'
              ? 'border-primary text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          History
        </button>
      </div>

      {/* Overview tab */}
      {activeTab === 'overview' && (
        <>
          {/*
            Main grid:
            - Mobile (default): single column, all sections stacked
            - Large screens (lg+): 2-column grid
              - Left column: Storage Donut (top) + Sidekiq Workers (bottom)
              - Right column: Top Projects (spans both rows)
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
        </>
      )}

      {/* History tab */}
      {activeTab === 'history' && (
        <CleanupHistoryTab refreshKey={refreshCounter} />
      )}
    </div>
  )
}

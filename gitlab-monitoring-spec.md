# GitLab Instance Monitoring & Artifact Cleanup — Feature Specification

**Version**: 1.0  
**Date**: 2026-03-13  
**Author**: Paolo Contessi / Claude (architecture)  
**Target**: GitLab Admin PWA — New Feature Module

---

## 1. Executive Summary

This specification defines two interconnected UI components for the GitLab Admin PWA:

1. **Instance Health Bar** — A persistent, ambient-awareness strip above the application footer, always visible across all views. It shows a compact summary of storage pressure, Sidekiq load, and provides a one-tap entry point to cleanup actions.

2. **Storage & Cleanup Admin Section** — A full dedicated section in the admin area for deep-dive storage analysis, artifact exploration, and managed cleanup workflows with full lifecycle tracking.

The design philosophy: **ambient monitoring → informed action → verified outcome**.

---

## 2. Component Architecture

### 2.1 Instance Health Bar (Persistent Strip)

**Position**: Fixed above the application footer. Always visible. Does not scroll with content.

**Layout**: Single horizontal bar, 48–56px height.

```
┌─────────────────────────────────────────────────────────────────────────┐
│ [▮▮▮▮▮▮▮▮░░] 72% Storage  │  Sidekiq: 3/25 busy · 0 backlog  │ [🧹 Cleanup] │ [▼]  │
└─────────────────────────────────────────────────────────────────────────┘
                                                         expand toggle ──┘
```

#### 2.1.1 Collapsed State (Default)

Three information zones, left to right:

**Zone 1 — Storage Pressure Gauge**
- Segmented progress bar showing total instance storage usage
- Color coding: green (< 60%), amber (60–80%), red (> 80%)
- Label: percentage + absolute value (e.g., "72% · 14.3 / 20 GB")
- The bar is segmented by storage type (artifacts, repositories, LFS, packages) using distinct colors within the fill — a stacked bar effect
- Tap/click on the bar navigates to the full admin section

**Zone 2 — Sidekiq Health Summary**
- Compact text: "Sidekiq: {busy}/{concurrency} · {backlog} queued · {latency}ms"
- Status dot: green (healthy), amber (backlog > 100 or latency > 5s), red (backlog > 1000 or latency > 30s)

**Zone 3 — Quick Actions**
- "Cleanup" button (icon + text) — opens a quick-action popover OR navigates to admin section depending on context
- If a cleanup operation is in progress: the button becomes a mini progress indicator showing "Cleaning… 47/320" with a progress ring

**Zone 4 — Expand Toggle**
- Chevron icon to expand the bar into a detail panel

#### 2.1.2 Expanded State

The bar expands upward (overlay, not pushing content) to ~200px height, showing:

**Storage Breakdown**
- Horizontal stacked bar with legend: Artifacts, Repositories, LFS, Packages, Container Registry, Other
- Top 3 projects by artifact size as compact rows: "project-name — 2.1 GB artifacts"
- Each project row is tappable → navigates to that project's artifact explorer in admin section

**Sidekiq Detail**
- Queue list with backlog counts (only queues with backlog > 0)
- Worker count and concurrency
- Last job stats: processed / failed counts

**Active Operations**
- If a cleanup is running: full progress bar, artifact count, estimated time remaining
- If a cleanup recently completed: summary line with space reclaimed and timestamp
- History link → navigates to cleanup history in admin section

#### 2.1.3 Data Refresh Strategy

| Metric | Source | Interval | Notes |
|--------|--------|----------|-------|
| Storage totals | `GET /api/v4/projects?statistics=true` (paginated) | 5 min | Cache in memory, refresh in background |
| Sidekiq health | `GET /api/v4/sidekiq/compound_metrics` | 30 sec | Lightweight, can poll frequently |
| Active cleanup progress | Internal state (Zustand/context) | Real-time | Updated as batch responses arrive |
| Post-cleanup verification | `GET /api/v4/projects/:id?statistics=true` | 60 sec | Only during verification phase |

The storage scan is expensive (iterates all projects). On first load, show a skeleton/shimmer. Cache the result and show "Last scanned: X min ago" with a manual refresh button. For instances with > 500 projects, consider scanning only on-demand from the admin section and showing cached data in the bar.

---

### 2.2 Storage & Cleanup Admin Section

New top-level section in the admin area navigation. Three sub-views:

#### 2.2.1 Overview Dashboard

**Purpose**: At-a-glance understanding of where storage is going and what's growing.

**Layout**:

```
┌────────────────────────────────────────────────────────┐
│  Instance Storage Overview              [↻ Refresh]    │
├────────────────────────────────────────────────────────┤
│                                                        │
│  ┌──────────────┐  ┌───────────────────────────────┐   │
│  │  Donut Chart  │  │  Top 10 Projects by Artifact  │   │
│  │  Total: 14.3GB│  │  Size (horizontal bar chart)  │   │
│  │  [segments]   │  │                               │   │
│  └──────────────┘  │  project-alpha  ████████ 3.2GB │   │
│                     │  project-beta   █████── 2.1GB  │   │
│  Storage budget:    │  project-gamma  ███──── 1.4GB  │   │
│  14.3 / 20 GB       │  ...                          │   │
│  71.5% utilized     └───────────────────────────────┘   │
│                                                        │
├────────────────────────────────────────────────────────┤
│  Sidekiq Status                                        │
│  ┌─────────────────────────────────────────────────┐   │
│  │ Workers: 5/25 busy │ Queued: 12 │ Latency: 2ms  │   │
│  │ [sparkline of backlog over last hour if stored]  │   │
│  └─────────────────────────────────────────────────┘   │
│                                                        │
├────────────────────────────────────────────────────────┤
│  Recent Cleanup Operations                [View All →] │
│  • 2026-03-12 14:30 — project-alpha — 847 artifacts   │
│    deleted — 3.1 GB reclaimed (verified)               │
│  • 2026-03-10 09:15 — project-beta — 234 artifacts    │
│    deleted — 890 MB reclaimed (verified)               │
└────────────────────────────────────────────────────────┘
```

**Donut chart segments**: job_artifacts, repository, lfs_objects, pipeline_artifacts, packages, snippets, uploads, container_registry. Colors from a consistent palette.

**Top 10 chart**: Clickable bars — clicking a project navigates to Artifact Explorer for that project. Show `job_artifacts_size` specifically, not total `storage_size`.

**Storage budget**: If the admin has configured a storage limit (via Admin > Settings), show utilization against it. Otherwise show just absolute usage.

#### 2.2.2 Artifact Explorer

**Purpose**: Drill into a specific project's artifacts with filtering, selection, and cleanup initiation.

**Entry points**: Click a project from the Overview dashboard, click a project from the Health Bar expanded state, or select a project from a dropdown/search at the top of this view.

**Layout**:

```
┌────────────────────────────────────────────────────────────────┐
│  Artifact Explorer                                             │
│  Project: [project-alpha ▼]                                    │
│                                                                │
│  Total artifacts: 1,247 · Total size: 3.2 GB                  │
│  Showing: 892 artifacts · 2.8 GB (matching filters)            │
├────────────────────────────────────────────────────────────────┤
│  Filters:                                                      │
│  Age: [> 30 days ▼]  Size: [> 1 MB ▼]  Type: [All ▼]          │
│  Branch/Ref: [All ▼]  Status: [All ▼]                          │
│                                                     [Reset]    │
├────────────────────────────────────────────────────────────────┤
│  [☑ Select all matching] ─── Selected: 892 · 2.8 GB ──────── │
│                                                                │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │ ☑ │ build        │ main    │ 45d ago │ 3 files │ 124 MB │   │
│  │ ☑ │ test-report  │ main    │ 45d ago │ 1 file  │  12 MB │   │
│  │ ☑ │ build        │ develop │ 38d ago │ 3 files │ 118 MB │   │
│  │ ☐ │ build        │ main    │ 2d ago  │ 3 files │ 131 MB │   │
│  │   │ (locked — most recent successful pipeline)          │   │
│  │ ...                                                     │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                │
│  ┌──────────────────────────────────────────────┐              │
│  │  CLEANUP PREVIEW                             │              │
│  │  Current size:         3.2 GB                │              │
│  │  Selected for removal: 2.8 GB (892 artifacts)│              │
│  │  Predicted size after: 0.4 GB                │              │
│  │                                              │              │
│  │  [Export Selection (CSV)]  [Start Cleanup →]  │              │
│  └──────────────────────────────────────────────┘              │
└────────────────────────────────────────────────────────────────┘
```

**Key behaviors**:

- **Locked artifacts indicator**: Artifacts from the most recent successful pipeline of each ref are not deletable (GitLab protects them by default). These appear grayed out with a lock icon and a tooltip explaining why. They cannot be selected.
- **"Select all matching"**: Selects all artifacts that pass the current filter AND are deletable. The count and size update immediately.
- **Cleanup Preview panel**: Always visible at bottom when any artifact is selected. Shows the three key numbers: current total, selected for removal, predicted remaining. The predicted size is simply `current - selected`.
- **Export CSV**: Before destructive action, let the admin export the full list of what's about to be deleted (job ID, artifact name, size, created date, pipeline ref). Critical for audit trails in regulated environments.
- **Virtual scrolling**: The artifact list uses virtual scrolling for projects with thousands of jobs.

**Data loading pattern**:
1. On project selection, fetch `GET /api/v4/projects/:id?statistics=true` for the totals
2. Begin paginating `GET /api/v4/projects/:id/jobs?per_page=100` with keyset pagination
3. Show a loading bar: "Scanning artifacts… 300/1247 jobs loaded"
4. Apply filters client-side as data streams in
5. Cache the full job list in memory for the session

#### 2.2.3 Cleanup Execution & Verification

**Triggered by**: "Start Cleanup" button in Artifact Explorer.

**Pre-flight confirmation modal**:

```
┌─────────────────────────────────────────────────────┐
│  ⚠️  Confirm Artifact Cleanup                       │
│                                                     │
│  Project: project-alpha                             │
│  Artifacts to delete: 892                           │
│  Space to reclaim: 2.8 GB                           │
│                                                     │
│  This action is irreversible. Artifacts cannot be   │
│  recovered after deletion.                          │
│                                                     │
│  GitLab processes deletions asynchronously. Actual  │
│  storage reclamation may take several minutes.      │
│                                                     │
│  ☐ I have exported the artifact list for my records │
│                                                     │
│        [Cancel]              [Delete 892 Artifacts] │
└─────────────────────────────────────────────────────┘
```

The checkbox is advisory, not blocking — but it nudges the admin toward good practice.

**Execution view** (replaces the Artifact Explorer content area during cleanup):

```
┌─────────────────────────────────────────────────────────────┐
│  Cleanup in Progress — project-alpha                        │
│                                                             │
│  ▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮░░░░░░░░  58%                            │
│                                                             │
│  Phase: Deleting artifacts (batch 26 of 45)                 │
│  Processed: 520 / 892 artifacts                             │
│  Confirmed deleted: 516                                     │
│  Errors: 4 (locked by pipeline rule)                        │
│                                                             │
│  Time elapsed: 1m 32s                                       │
│  Estimated remaining: ~1m 05s                               │
│                                                             │
│  [Abort remaining batches]                                  │
├─────────────────────────────────────────────────────────────┤
│  Live Log (most recent first):                              │
│  14:32:05  Batch 26: 20/20 deleted                          │
│  14:32:04  Batch 25: 18/20 deleted, 2 locked (job #4521)   │
│  14:32:03  Batch 24: 20/20 deleted                          │
│  ...                                                        │
└─────────────────────────────────────────────────────────────┘
```

**Deletion strategy**:
- Use the **GraphQL `bulkDestroyJobArtifacts` mutation** (not the REST bulk endpoint) because it returns `destroyedCount` and `destroyedIds` per batch, enabling precise tracking
- Batch size: 20 artifact IDs per mutation (GitLab's enforced limit)
- Inter-batch delay: configurable, default 500ms
- On 429 (rate limited): exponential backoff starting at 2s
- On error for specific artifacts: log them, continue with remaining batches
- "Abort" button: stops dispatching new batches, does not roll back already-processed ones

**Verification phase** (starts automatically after all batches complete):

```
┌─────────────────────────────────────────────────────────────┐
│  Cleanup Complete — Verifying Storage Reclamation           │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  Before cleanup:        3,200 MB                     │   │
│  │  Requested deletion:    2,800 MB (892 artifacts)     │   │
│  │  Expected after:          400 MB                     │   │
│  │                                                      │   │
│  │  Actual (current):      1,450 MB  ← polling...       │   │
│  │  Last checked: 3 seconds ago                         │   │
│  │                                                      │   │
│  │  ▮▮▮▮▮▮▮▮▮▮▮▮▮▮░░░░░░░░░░  Reclaiming...            │   │
│  │  (GitLab cleanup is async — size converges over min) │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                             │
│  Deletion Summary:                                          │
│  • Total requested:    892                                  │
│  • Confirmed deleted:  888                                  │
│  • Skipped (locked):     4                                  │
│  • Failed (error):       0                                  │
│                                                             │
│  [Export Report]  [Back to Explorer]  [View in History]      │
└─────────────────────────────────────────────────────────────┘
```

**Verification polling**:
- Poll `GET /api/v4/projects/:id?statistics=true` every 60 seconds
- Show the `job_artifacts_size` value updating in real-time
- The "expected" and "actual" values converge as GitLab's background cleanup runs
- Auto-stop polling when: (a) actual size reaches within 5% of expected, OR (b) two consecutive polls show no change, OR (c) 15 minutes elapsed
- Final state is persisted to cleanup history

#### 2.2.4 Cleanup History

**Purpose**: Audit log of all cleanup operations performed through the PWA.

**Storage**: IndexedDB (local-first, consistent with Cifra's philosophy).

**Each entry contains**:
- Timestamp (start and end)
- Project ID and name
- Artifact count (requested, confirmed, skipped, failed)
- Size (before, expected after, actual after)
- Duration
- Verification status: `verified` (actual matched expected), `partial` (size decreased but not fully), `unverified` (polling timed out)
- Optional: exported CSV filename reference

**View**: Simple reverse-chronological list with status badges and expandable detail.

---

## 3. API Integration Layer

### 3.1 Required API Calls

| Purpose | Method | Endpoint | Auth | Rate Impact |
|---------|--------|----------|------|-------------|
| Instance statistics | GET | `/api/v4/application/statistics` | Admin | Low |
| Project storage stats | GET | `/api/v4/projects?statistics=true&per_page=100` | Admin | Medium (paginated) |
| Single project stats | GET | `/api/v4/projects/:id?statistics=true` | Maintainer+ | Low |
| Sidekiq metrics | GET | `/api/v4/sidekiq/compound_metrics` | Admin | Low |
| List jobs with artifacts | GET | `/api/v4/projects/:id/jobs?per_page=100` | Maintainer+ | Medium (paginated) |
| Bulk delete artifacts | POST | `/api/graphql` (`bulkDestroyJobArtifacts`) | Maintainer+ | High (batched) |
| Project artifact stats (GQL) | POST | `/api/graphql` (`project.statistics.buildArtifactsSize`) | Maintainer+ | Low |

### 3.2 Token Requirements

A single Personal Access Token with `api` scope. The token holder must have:
- **Admin access** for instance statistics and Sidekiq metrics
- **Maintainer or Owner role** on projects targeted for cleanup

This aligns with the existing PWA's auth model (admin token for pipeline triggering).

### 3.3 GraphQL Queries and Mutations

**Fetch project artifact stats (lightweight)**:
```graphql
query ProjectArtifactSize($fullPath: ID!) {
  project(fullPath: $fullPath) {
    statistics {
      buildArtifactsSize
      storageSize
      repositorySize
      lfsObjectsSize
      packagesSize
      pipelineArtifactsSize
      uploadsSize
      wikiSize
      containerRegistrySize
    }
  }
}
```

**List job artifacts with pagination**:
```graphql
query ProjectJobArtifacts($fullPath: ID!, $after: String) {
  project(fullPath: $fullPath) {
    jobs(after: $after, first: 100) {
      nodes {
        id
        name
        createdAt
        finishedAt
        status
        pipeline {
          id
          ref
          status
        }
        artifacts {
          nodes {
            id
            name
            fileType
            size
            expireAt
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
}
```

**Bulk delete artifacts**:
```graphql
mutation BulkDestroyArtifacts($projectId: ProjectID!, $ids: [CiJobArtifactID!]!) {
  bulkDestroyJobArtifacts(input: {
    projectId: $projectId,
    ids: $ids
  }) {
    destroyedCount
    destroyedIds
    errors
  }
}
```

Note: `ids` must be in Global ID format: `gid://gitlab/Ci::JobArtifact/12345`. Max 20 per request.

### 3.4 Service Architecture

```
GitLabAdminAPI (service class)
├── StorageScanner
│   ├── scanAllProjects()        → paginated REST, returns ranked list
│   ├── getProjectStats(id)      → single project REST or GraphQL
│   └── getInstanceStats()       → admin REST endpoint
├── SidekiqMonitor
│   ├── getCompoundMetrics()     → REST
│   └── getHealthStatus()        → derived from metrics (green/amber/red)
├── ArtifactExplorer
│   ├── listJobArtifacts(projectId, filters) → GraphQL paginated
│   ├── computeCleanupPreview(selected)      → pure calculation
│   └── exportSelectionCSV(selected)         → client-side generation
├── CleanupExecutor
│   ├── execute(projectId, artifactIds[])    → GraphQL batched mutations
│   ├── abort()                              → stops batch dispatch
│   └── onProgress(callback)                 → per-batch progress events
└── VerificationPoller
    ├── start(projectId, expectedSize)       → begins polling
    ├── stop()                               → manual stop
    └── onUpdate(callback)                   → emits current vs expected
```

State management (Zustand store):

```
InstanceHealthStore
├── storageBreakdown: { total, byType, byProject[] }
├── sidekiqHealth: { busy, concurrency, backlog, latency, status }
├── lastScanTimestamp: Date
├── isScanning: boolean
└── refreshInterval: number (ms)

CleanupStore
├── currentOperation: {
│   phase: 'idle' | 'selecting' | 'confirming' | 'executing' | 'verifying' | 'complete'
│   projectId: string
│   selected: ArtifactSelection[]
│   progress: { total, processed, confirmed, errors }
│   verification: { before, expected, actual, polls[] }
│   startedAt: Date
│   completedAt: Date
│  }
├── history: CleanupRecord[]  (persisted to IndexedDB)
└── settings: { batchDelay, verificationTimeout, verificationInterval }
```

---

## 4. UX State Machine

```
                    ┌──────────┐
                    │   IDLE   │ ← Health Bar shows ambient metrics
                    └────┬─────┘
                         │ user clicks "Cleanup" or project bar
                         ▼
                    ┌──────────┐
                    │ SCANNING │ ← Jobs/artifacts loading with progress
                    └────┬─────┘
                         │ scan complete
                         ▼
                    ┌──────────┐
                    │ SELECTING│ ← Filters, selection, preview panel
                    └────┬─────┘
                         │ user clicks "Start Cleanup"
                         ▼
                   ┌───────────┐
                   │ CONFIRMING│ ← Modal with summary + export nudge
                   └─────┬─────┘
                         │ user confirms
                         ▼
                   ┌───────────┐
                   │ EXECUTING │ ← Progress bar, live log, batch tracking
                   └─────┬─────┘
                    ╱          ╲
          all done ╱            ╲ user aborts
                  ▼              ▼
           ┌───────────┐  ┌───────────┐
           │ VERIFYING  │  │ ABORTED   │ ← partial results shown
           └─────┬─────┘  └───────────┘
                 │ converged or timed out
                 ▼
           ┌───────────┐
           │ COMPLETE   │ ← Final report, persisted to history
           └───────────┘
```

The Health Bar reflects the current phase:
- **IDLE**: normal metrics display
- **SCANNING**: pulsing animation on storage gauge
- **EXECUTING**: the Cleanup button transforms into a mini progress ring with count
- **VERIFYING**: storage gauge shows "reclaiming…" animation
- **COMPLETE**: brief flash/highlight showing reclaimed space, then returns to IDLE

---

## 5. Edge Cases and Error Handling

### 5.1 Locked Artifacts
Artifacts from the most recent successful pipeline per ref are protected by default. The Jobs API doesn't explicitly flag these, but the `bulkDestroyJobArtifacts` mutation will return errors for them. Strategy:
- Pre-filter by excluding the most recent successful job per (ref, job-name) combination — this is a heuristic, not perfect
- Any artifacts that fail to delete are reported as "skipped (locked)" rather than "error"

### 5.2 Statistics Staleness
GitLab updates storage statistics asynchronously (every ~90 minutes). After cleanup:
- The verification poller may show stale "actual" sizes initially
- The UI should clearly communicate this: "Storage statistics update every ~90 minutes. Current value may not yet reflect recent deletions."
- Consider triggering a project statistics recalculation if such an API exists (currently it doesn't — this is a known GitLab limitation)

### 5.3 Large Instances (1000+ projects)
Full project scan is expensive. Mitigations:
- Scan is on-demand, not automatic
- Show incremental results as pages load
- Cache results with TTL
- Allow filtering by group/namespace before scanning
- The Health Bar shows cached data with staleness indicator

### 5.4 Rate Limiting
Self-managed instances typically have no rate limits by default, but:
- Respect any `Retry-After` headers
- Configurable inter-batch delay (default 500ms)
- Exponential backoff on 429 responses
- Allow admin to configure max requests/minute in PWA settings

### 5.5 Concurrent Cleanups
Only one cleanup operation can be active at a time. The "Start Cleanup" button is disabled if an operation is in progress. If the user navigates away during execution, the operation continues in the background (managed by the Zustand store + batch queue), and the Health Bar shows progress.

---

## 6. Improvements Over GitLab's Native UX

| GitLab Native | PWA Improvement |
|---------------|-----------------|
| Paginated artifact list, max 100 selectable | Full artifact list with virtual scrolling, "select all matching filter" |
| No aggregate size visible on artifacts page | Persistent size counters: total, selected, predicted-after |
| Deletion is fire-and-forget (202 Accepted) | Full lifecycle: request → confirm → verify with polling |
| Deleted artifacts stay listed until background cleanup | Clear visual distinction: processed items fade/strike-through immediately |
| No cross-project view of artifact storage | Instance-wide ranking by artifact size |
| No cleanup history or audit trail | Persistent history with export capability |
| No ambient monitoring | Health Bar with configurable polling |
| No pre-deletion export | CSV export of selection before deletion |

---

## 7. Implementation Notes for CLAUDE.md

### Recommended File Structure
```
src/
├── features/
│   ├── instance-health/
│   │   ├── components/
│   │   │   ├── HealthBar.tsx              # persistent strip component
│   │   │   ├── HealthBarExpanded.tsx       # expanded overlay panel
│   │   │   ├── StoragePressureGauge.tsx    # segmented progress bar
│   │   │   ├── SidekiqStatus.tsx           # compact status display
│   │   │   └── CleanupQuickAction.tsx      # button/progress ring
│   │   ├── hooks/
│   │   │   ├── useStorageScan.ts           # project iteration + caching
│   │   │   └── useSidekiqPolling.ts        # interval-based polling
│   │   └── store/
│   │       └── instanceHealthStore.ts      # Zustand store
│   │
│   ├── storage-admin/
│   │   ├── components/
│   │   │   ├── StorageOverview.tsx         # dashboard with charts
│   │   │   ├── ArtifactExplorer.tsx        # project drill-down
│   │   │   ├── ArtifactTable.tsx           # virtual-scrolled table
│   │   │   ├── CleanupPreview.tsx          # before/after/predicted panel
│   │   │   ├── CleanupExecution.tsx        # progress + live log
│   │   │   ├── CleanupVerification.tsx     # polling convergence view
│   │   │   ├── CleanupConfirmModal.tsx     # pre-flight confirmation
│   │   │   └── CleanupHistory.tsx          # audit log list
│   │   ├── hooks/
│   │   │   ├── useArtifactExplorer.ts      # job listing + filtering
│   │   │   ├── useCleanupExecutor.ts       # batch mutation orchestration
│   │   │   └── useVerificationPoller.ts    # post-cleanup polling
│   │   └── store/
│   │       └── cleanupStore.ts             # Zustand store
│   │
│   └── shared/
│       ├── api/
│       │   ├── gitlabAdminApi.ts           # REST client methods
│       │   └── gitlabGraphql.ts            # GraphQL client + queries
│       ├── utils/
│       │   ├── formatBytes.ts              # human-readable sizes
│       │   └── rateLimiter.ts              # request queue with backoff
│       └── db/
│           └── cleanupHistoryDb.ts         # IndexedDB for history
```

### Key Dependencies
- Virtual scrolling: `@tanstack/react-virtual` or `react-virtuoso`
- Charts: whatever the existing PWA uses (recharts, chart.js, or d3)
- IndexedDB: `idb` (lightweight wrapper)
- State: Zustand (if not already in the PWA, otherwise use existing state solution)

### ADR Decision Points
1. **GraphQL vs REST for artifact listing**: GraphQL is preferable — single query gets jobs + artifacts + pipeline info in one shot with cursor pagination. REST requires separate calls for pipeline info.
2. **GraphQL for deletion**: Mandatory — `bulkDestroyJobArtifacts` is only available via GraphQL and provides `destroyedCount`/`destroyedIds` feedback that the REST bulk endpoint does not.
3. **Health Bar persistence**: The bar must use a portal or layout-level component, not route-dependent rendering. It lives outside the router.
4. **History storage**: IndexedDB, not localStorage (structured data, potentially large over time). Consistent with Cifra's local-first approach.

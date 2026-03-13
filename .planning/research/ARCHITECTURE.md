# Architecture Research

**Domain:** GitLab Instance Monitoring & Artifact Cleanup (v1.4)
**Project:** GitLab Helper — additive milestone on existing Fastify + React + SQLite architecture
**Researched:** 2026-03-13
**Confidence:** HIGH — based on direct codebase inspection and spec analysis

---

## Scope Note

This document focuses on v1.4 integration architecture only. The established v1.0–v1.3
foundations (Fastify plugin system, Drizzle ORM, SSE pipeline poller, session auth, Docker
Compose) are not changing structurally. Only integration delta and new component design are
documented.

---

## System Overview

### Current Architecture (baseline)

```
Browser (React 19 PWA)
  AppLayout
    Header + AppFooter          -- layout shell, always rendered
    <Outlet />                  -- route-matched page content

  Routes:
    /                           -- DashboardPage
    /admin                      -- AdminLayout > AdminActionsPage
    /admin/users                -- AdminUsersPage
    /admin/audit-log            -- AdminAuditLogPage

  State: React Context (AuthContext only — no Zustand today)
  API: plain fetch() calls to /api/*

Backend (Fastify v5)
  Plugin: adminRoutes (/api/admin)  -- requireAdmin hook
    actionAdminRoutes
    gitlabProxyRoutes
    userAdminRoutes
    permissionRoutes
    auditLogRoutes
  Plugin: actionRoutes (/api/actions) -- requireAuth hook
  Services: pipeline-poller (setInterval + SSE broadcast)

GitLabClient
  .get<T>(path)     -- REST GET via PRIVATE-TOKEN header
  .post<T>(path)    -- REST POST via PRIVATE-TOKEN header
  (no GraphQL support yet)

Storage: SQLite (WAL mode) via Drizzle ORM
```

### Target Architecture (v1.4 delta)

```
Browser (React 19 PWA)
  AppLayout                             -- MODIFIED: insert HealthBar between <main> and <footer>
    Header
    <main>
      <Outlet />                        -- unchanged
    </main>
    HealthBar (NEW — portal or sibling) -- persistent monitoring strip
    AppFooter                           -- unchanged

  New routes (all admin-gated):
    /admin/storage                      -- StorageOverview (new page)
    /admin/storage/explorer             -- ArtifactExplorer (new page, query param: ?project=ID)
    /admin/storage/history              -- CleanupHistory (new page)

  New state (Zustand — NEW dependency):
    instanceHealthStore  -- storage scan results, Sidekiq health, polling state
    cleanupStore         -- cleanup state machine, operation progress, history list

  New client-side storage:
    IndexedDB (via idb library — NEW dependency)  -- cleanup history persistence

Backend (Fastify v5)
  Plugin: adminRoutes (/api/admin)     -- MODIFIED: register new sub-plugin
    monitoringRoutes (NEW sub-plugin)  -- /api/admin/monitoring
      GET /storage/projects            -- paginated project storage scan proxy
      GET /storage/instance            -- instance statistics proxy
      GET /sidekiq/metrics             -- Sidekiq compound metrics proxy
      POST /graphql                    -- GraphQL proxy to GitLab (artifact queries + mutations)
      GET /storage/projects/:id        -- single project statistics proxy

GitLabClient                           -- MODIFIED: add graphql() method
  .get<T>(path)
  .post<T>(path)
  .graphql<T>(query, variables)        -- NEW: proxies to /api/graphql with correct headers
  .getWithPagination<T>(path, opts)    -- NEW (optional helper): cursor/page iterator

Storage: SQLite (WAL mode)            -- NO CHANGE (cleanup history goes to IndexedDB, not SQLite)
```

---

## Component Responsibilities

### Backend Components

| Component | Responsibility | Integration |
|-----------|---------------|-------------|
| `monitoringRoutes` (new Fastify plugin) | Proxy all GitLab admin/monitoring API calls to the client browser. Enforces `requireAdmin`. Translates GitLab errors to clean JSON. | Registered inside `adminRoutes` at prefix `/monitoring` |
| `GitLabClient.graphql()` (new method) | POST to `${baseUrl}/api/graphql` with `PRIVATE-TOKEN` header and `Content-Type: application/json`. Returns parsed JSON. | Called by `monitoringRoutes` GraphQL proxy endpoint |
| SSE pipeline-poller | Unchanged. No monitoring data flows through SSE. | Not modified |

### Frontend Components — New

| Component | Responsibility | File Path |
|-----------|---------------|-----------|
| `HealthBar` | Persistent strip above footer: storage gauge, Sidekiq summary, cleanup progress ring, expand toggle. Subscribes to `instanceHealthStore`. | `features/instance-health/components/HealthBar.tsx` |
| `HealthBarExpanded` | Expanded overlay (~200px): storage breakdown by type, top-3 projects, Sidekiq queue detail, active operation progress. | `features/instance-health/components/HealthBarExpanded.tsx` |
| `instanceHealthStore` | Zustand store: storage breakdown, Sidekiq state, scan timestamps, polling intervals. | `features/instance-health/store/instanceHealthStore.ts` |
| `useStorageScan` | Hook: paginate `/api/admin/monitoring/storage/projects`, aggregate totals, rank projects, cache result. | `features/instance-health/hooks/useStorageScan.ts` |
| `useSidekiqPolling` | Hook: interval-based poll of `/api/admin/monitoring/sidekiq/metrics`, derive health status (green/amber/red). | `features/instance-health/hooks/useSidekiqPolling.ts` |
| `StorageOverview` | Admin section overview: donut chart (storage by type), top-10 projects by artifact size, Sidekiq status card, recent cleanup history. | `features/storage-admin/components/StorageOverview.tsx` |
| `ArtifactExplorer` | Project selector, filter panel, virtual-scrolled artifact table, cleanup preview panel. Drives `cleanupStore`. | `features/storage-admin/components/ArtifactExplorer.tsx` |
| `ArtifactTable` | Virtualized table of jobs with artifact rows: checkboxes, lock indicators, size/age/ref columns. | `features/storage-admin/components/ArtifactTable.tsx` |
| `CleanupPreview` | Bottom panel showing current total, selected size, predicted-after calculation. Live as selection changes. | `features/storage-admin/components/CleanupPreview.tsx` |
| `CleanupConfirmModal` | Pre-flight modal with artifact count, space estimate, irreversibility warning, CSV export nudge checkbox. | `features/storage-admin/components/CleanupConfirmModal.tsx` |
| `CleanupExecution` | Replaces ArtifactExplorer content during EXECUTING phase: progress bar, phase label, batch counter, live log, abort button. | `features/storage-admin/components/CleanupExecution.tsx` |
| `CleanupVerification` | Verification phase view: before/expected/actual size comparison, polling countdown, final summary. | `features/storage-admin/components/CleanupVerification.tsx` |
| `CleanupHistory` | Reverse-chronological list of IndexedDB cleanup records with status badges and expandable detail. | `features/storage-admin/components/CleanupHistory.tsx` |
| `cleanupStore` | Zustand store: cleanup state machine (idle→selecting→confirming→executing→verifying→complete), operation progress, history list. | `features/storage-admin/store/cleanupStore.ts` |
| `useArtifactExplorer` | Hook: GraphQL paginated job/artifact listing for a project, client-side filtering, locked-artifact heuristic, CSV export. | `features/storage-admin/hooks/useArtifactExplorer.ts` |
| `useCleanupExecutor` | Hook: orchestrates batched `bulkDestroyJobArtifacts` mutations (20 IDs/batch), rate-limit backoff, abort signal, progress callbacks. | `features/storage-admin/hooks/useCleanupExecutor.ts` |
| `useVerificationPoller` | Hook: polls project statistics every 60s post-cleanup, convergence detection (5% threshold, 2 stable polls, 15min timeout). | `features/storage-admin/hooks/useVerificationPoller.ts` |
| `gitlabAdminApi` | Typed REST client functions wrapping `fetch('/api/admin/monitoring/...')`. Used by hooks. | `features/shared/api/gitlabAdminApi.ts` |
| `gitlabGraphql` | GraphQL client: sends queries/mutations to `/api/admin/monitoring/graphql`, handles cursor pagination, typed responses. | `features/shared/api/gitlabGraphql.ts` |
| `cleanupHistoryDb` | IndexedDB wrapper (via `idb`): open DB, write record, list records (reverse chronological), delete old records. | `features/shared/db/cleanupHistoryDb.ts` |

### Frontend Components — Modified

| Component | Change |
|-----------|--------|
| `AppLayout` | Insert `<HealthBar />` between `</main>` and `<AppFooter />`. HealthBar must be rendered outside `<Outlet />` so it persists across route changes. No portal needed if layout is flex-column. |
| `AdminLayout` (navItems) | Add "Storage & Cleanup" nav item pointing to `/admin/storage` with an appropriate icon (e.g., `HardDrive` from lucide-react). |
| `App.tsx` (router) | Add three new routes under the `<AdminRoute>` / `<AdminLayout>` children: `/admin/storage`, `/admin/storage/explorer`, `/admin/storage/history`. |

---

## Recommended Project Structure

```
frontend/src/
├── features/                          # NEW top-level feature directory
│   ├── instance-health/
│   │   ├── components/
│   │   │   ├── HealthBar.tsx
│   │   │   ├── HealthBarExpanded.tsx
│   │   │   ├── StoragePressureGauge.tsx
│   │   │   ├── SidekiqStatus.tsx
│   │   │   └── CleanupQuickAction.tsx
│   │   ├── hooks/
│   │   │   ├── useStorageScan.ts
│   │   │   └── useSidekiqPolling.ts
│   │   └── store/
│   │       └── instanceHealthStore.ts
│   │
│   ├── storage-admin/
│   │   ├── components/
│   │   │   ├── StorageOverview.tsx
│   │   │   ├── ArtifactExplorer.tsx
│   │   │   ├── ArtifactTable.tsx
│   │   │   ├── CleanupPreview.tsx
│   │   │   ├── CleanupConfirmModal.tsx
│   │   │   ├── CleanupExecution.tsx
│   │   │   ├── CleanupVerification.tsx
│   │   │   └── CleanupHistory.tsx
│   │   ├── hooks/
│   │   │   ├── useArtifactExplorer.ts
│   │   │   ├── useCleanupExecutor.ts
│   │   │   └── useVerificationPoller.ts
│   │   └── store/
│   │       └── cleanupStore.ts
│   │
│   └── shared/
│       ├── api/
│       │   ├── gitlabAdminApi.ts      # REST calls to /api/admin/monitoring/*
│       │   └── gitlabGraphql.ts       # GraphQL calls to /api/admin/monitoring/graphql
│       ├── utils/
│       │   ├── formatBytes.ts
│       │   └── rateLimiter.ts
│       └── db/
│           └── cleanupHistoryDb.ts    # IndexedDB via idb
│
├── pages/
│   └── admin/
│       ├── AdminLayout.tsx            # MODIFIED: add Storage nav item
│       ├── AdminActionsPage.tsx       # unchanged
│       ├── AdminUsersPage.tsx         # unchanged
│       ├── AdminAuditLogPage.tsx      # unchanged
│       ├── StorageOverviewPage.tsx    # NEW: thin wrapper around StorageOverview component
│       ├── ArtifactExplorerPage.tsx   # NEW: thin wrapper, reads ?project query param
│       └── CleanupHistoryPage.tsx     # NEW: thin wrapper around CleanupHistory component
│
└── components/
    └── layout/
        └── AppLayout.tsx              # MODIFIED: add <HealthBar /> below <main>

backend/src/
├── gitlab/
│   └── client.ts                     # MODIFIED: add graphql() method
├── routes/
│   └── admin/
│       ├── index.ts                  # MODIFIED: register monitoringRoutes sub-plugin
│       └── monitoring.ts             # NEW: proxy routes for storage/sidekiq/graphql
└── services/
    └── pipeline-poller.ts            # UNCHANGED
```

### Structure Rationale

- **`features/` directory:** Isolates the new feature modules from existing pages/components. Each feature owns its components, hooks, and store — easier to reason about boundaries and test in isolation.
- **`features/shared/`:** API clients and utilities used by both `instance-health` and `storage-admin`. Avoids duplication without forcing premature abstraction.
- **Page wrappers thin:** `StorageOverviewPage.tsx` etc. are thin shells that handle URL param extraction and pass to the real components. Keeps routing concerns separate from UI logic.
- **`monitoring.ts` as a single backend file:** All new backend proxy routes are small (pass-through with error handling). One file is simpler than five; split only if it grows beyond ~300 lines.

---

## Architectural Patterns

### Pattern 1: Backend Proxy for All GitLab Calls

**What:** All GitLab API calls (REST and GraphQL) originate from the Fastify backend, never from the browser. The frontend calls `/api/admin/monitoring/*` which the backend forwards using the stored `PRIVATE-TOKEN`.

**When to use:** Always, for every GitLab interaction. This is a hard constraint from the existing architecture (token security model).

**Trade-offs:** Adds one network hop (browser → Fastify → GitLab). Benefit: the GitLab token is never visible to the browser. Already established for pipeline triggering — consistent to apply here.

**New method on GitLabClient:**
```typescript
async graphql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const url = `${this.baseUrl}/api/graphql`;
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'PRIVATE-TOKEN': this.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new GitLabApiError(response.status, text);
  }
  const json = await response.json() as { data?: T; errors?: unknown[] };
  if (json.errors?.length) {
    throw new GitLabApiError(422, JSON.stringify(json.errors));
  }
  return json.data as T;
}
```

### Pattern 2: Zustand for Feature-Scoped State

**What:** Two Zustand stores (`instanceHealthStore`, `cleanupStore`) hold all monitoring and cleanup state. Neither store is wired into the existing `AuthContext`. They are initialized lazily when the components that use them first mount.

**When to use:** Any state that must persist across route changes (the cleanup state machine must survive navigating from `/admin/storage/explorer` to `/admin/storage/history` and back). React `useState` is insufficient for this.

**Trade-offs:** Adds Zustand as a new dependency (not currently in the frontend). The existing codebase uses only React Context. Zustand is well-suited here because the cleanup operation is a long-running background process — it must not be tied to a single component's lifecycle.

**Store shape (cleanup state machine):**
```typescript
type CleanupPhase = 'idle' | 'selecting' | 'confirming' | 'executing' | 'verifying' | 'complete' | 'aborted';

interface CleanupStore {
  phase: CleanupPhase;
  projectId: string | null;
  selected: ArtifactSelection[];
  progress: { total: number; processed: number; confirmed: number; errors: number };
  verification: { before: number; expected: number; actual: number | null; polls: number };
  startedAt: Date | null;
  completedAt: Date | null;
  // Actions
  startSelection: (projectId: string) => void;
  confirmCleanup: () => void;
  updateProgress: (delta: Partial<CleanupStore['progress']>) => void;
  startVerification: (before: number, expected: number) => void;
  updateVerification: (actual: number) => void;
  complete: () => void;
  abort: () => void;
  reset: () => void;
}
```

### Pattern 3: IndexedDB for Cleanup History (Client-Side Persistence)

**What:** Cleanup history is stored in IndexedDB via the `idb` library, not in SQLite. This keeps the SQLite schema unchanged and avoids storing potentially large history in the server database.

**When to use:** For audit data that is: (a) generated client-side during the operation, (b) relevant to a specific browser/admin session, (c) potentially large over time. Cleanup history is admin-only and per-session — it does not need server-side storage.

**Trade-offs:** History is browser-local. If the admin clears browser data or uses a different browser, history is lost. For the target use case (single admin on one workstation), this is acceptable. The spec explicitly names IndexedDB as the storage choice.

**DB initialization:**
```typescript
import { openDB } from 'idb';

const DB_NAME = 'gitlab-helper-cleanup';
const STORE_NAME = 'history';

export async function openCleanupDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
      store.createIndex('startedAt', 'startedAt');
    },
  });
}
```

### Pattern 4: Polling via setInterval in Hooks (not SSE)

**What:** Sidekiq metrics (30s interval) and storage verification (60s interval) use `setInterval` inside React hooks, not SSE. The interval is cleared on component unmount.

**When to use:** Monitoring data that does not require server push. The server has no persistent connection to GitLab for these metrics — it's always a synchronous REST call triggered by the frontend.

**Trade-offs:** Simple to implement, no new SSE infrastructure. Slight inefficiency vs. SSE (always polls even if nothing changed). Acceptable for this use case (low-frequency, small payloads).

**Key discipline:** Every `useEffect` that creates an interval must clear it in the cleanup function. The existing `useActionStream` hook demonstrates the ref-based callback pattern to avoid stale closures — apply the same pattern here.

### Pattern 5: Client-Side Filtering for Artifact List

**What:** The full job list for a project is fetched once (paginated GraphQL), cached in memory (`useArtifactExplorer` hook state), and all filtering (age, size, type, ref, status) is applied client-side.

**When to use:** When the filtering dimensions are known upfront and the full dataset fits in memory. A project with 5,000 jobs at ~200 bytes/job = ~1 MB in memory — acceptable.

**Trade-offs:** Initial scan can be slow for large projects (needs all pages fetched). Tradeoff is necessary because GitLab's jobs API doesn't support server-side filtering by artifact properties. Virtual scrolling (`@tanstack/react-virtual` or `react-virtuoso`) handles rendering performance for large lists.

---

## Data Flow

### Storage Scan Flow

```
Admin opens /admin/storage
  → StorageOverviewPage mounts
  → calls useStorageScan() from instanceHealthStore
    → GET /api/admin/monitoring/storage/instance  (instance totals)
    → GET /api/admin/monitoring/storage/projects?page=1&statistics=true  (paginated)
    → ... GET /api/admin/monitoring/storage/projects?page=N  (all pages)
    → store.setStorageBreakdown(aggregated)
  → HealthBar subscribes to instanceHealthStore → renders gauge immediately from cache
```

### Sidekiq Polling Flow

```
HealthBar mounts (at AppLayout level, always rendered)
  → useSidekiqPolling() starts setInterval(30s)
  → GET /api/admin/monitoring/sidekiq/metrics
    → Backend: gitLabClient.get('/sidekiq/compound_metrics')
    → Returns: { processes, jobs, queues }
  → store.setSidekiqHealth(derived status)
  → HealthBar re-renders with updated status dot
  → interval cleared on AppLayout unmount (app logout/navigation away)
```

### Artifact Explorer + Cleanup Execution Flow

```
Admin selects project in ArtifactExplorer
  → useArtifactExplorer(projectId) starts GraphQL pagination
  → POST /api/admin/monitoring/graphql  (ProjectJobArtifacts query, page by page)
    → Backend: gitLabClient.graphql(query, { fullPath, after: cursor })
    → Returns: jobs[] with artifacts[], pageInfo
  → hook accumulates pages, applies locked-artifact heuristic
  → ArtifactTable renders (virtual scrolling)

Admin selects artifacts, clicks "Start Cleanup"
  → cleanupStore.confirmCleanup()
  → CleanupConfirmModal renders
  → Admin confirms
  → cleanupStore.phase = 'executing'
  → useCleanupExecutor starts batch loop:
    → for each batch of 20 artifact IDs:
      → POST /api/admin/monitoring/graphql  (BulkDestroyArtifacts mutation)
        → Backend: gitLabClient.graphql(mutation, { projectId, ids: batch })
        → Returns: { destroyedCount, destroyedIds, errors }
      → cleanupStore.updateProgress(...)
      → wait 500ms (configurable)
      → on 429: exponential backoff
  → all batches done → cleanupStore.phase = 'verifying'
  → useVerificationPoller starts setInterval(60s):
    → GET /api/admin/monitoring/storage/projects/:id
      → Backend: gitLabClient.get('/projects/:id?statistics=true')
    → cleanupStore.updateVerification(actual)
    → convergence check → if met: stop polling, cleanupStore.phase = 'complete'
  → CleanupHistory record written to IndexedDB
```

### HealthBar ↔ CleanupStore Integration

```
HealthBar (always rendered in AppLayout)
  → subscribes to cleanupStore.phase
  → phase === 'executing': CleanupQuickAction renders progress ring (processed/total)
  → phase === 'verifying': StoragePressureGauge shows "reclaiming..." animation
  → phase === 'complete': brief flash of reclaimed space → auto-reset after 5s
  → phase === 'idle': normal display
```

---

## Backend Route Map (New)

```
/api/admin/monitoring/                            (requireAdmin via parent plugin)
  GET  /storage/instance                          → GET /api/v4/application/statistics
  GET  /storage/projects                          → GET /api/v4/projects?statistics=true&per_page=100&page=N
  GET  /storage/projects/:id                      → GET /api/v4/projects/:id?statistics=true
  GET  /sidekiq/metrics                           → GET /api/v4/sidekiq/compound_metrics
  POST /graphql                                   → POST ${gitlabBaseUrl}/api/graphql
```

The GraphQL proxy endpoint is a thin passthrough: it accepts `{ query, variables }` from the frontend, forwards to GitLab with `PRIVATE-TOKEN`, and returns the response. The backend does not parse or validate the GraphQL payload — it trusts the admin-gated frontend to send valid queries.

**Why a proxy instead of direct GitLab calls from browser:** Token security. The `PRIVATE-TOKEN` must never reach the browser. Consistent with the existing architecture's constraint.

---

## Integration Points with Existing Architecture

### Existing Components Not Modified

| Component | Reason |
|-----------|--------|
| `pipeline-poller.ts` (SSE) | Monitoring data is REST/GraphQL poll, not SSE push. No new SSE channels needed. |
| `db/schema.ts` (SQLite) | Cleanup history goes to IndexedDB. No new SQLite tables. |
| `AuthContext.tsx` | Admin status check (`user.is_admin`) already surfaced — used by new routes' `<AdminRoute>` guard. |
| `require-admin.ts` middleware | Reused unchanged by new `monitoringRoutes` plugin (it's applied at the `adminRoutes` plugin level). |
| `GitLabClient.get()` / `.post()` | Used as-is for REST proxy routes. Only `.graphql()` is new. |
| `docker-compose.yml` | No new services. Backend container already has GitLab token. No new volumes. |

### Existing Components Modified

| Component | Change | Risk |
|-----------|--------|------|
| `AppLayout.tsx` | Insert `<HealthBar />` below `</main>`, above `<AppFooter />` | Low — additive HTML, same flex-col layout |
| `AdminLayout.tsx` (navItems) | Add "Storage & Cleanup" entry with `HardDrive` icon, href `/admin/storage` | Low — additive array entry |
| `App.tsx` (router) | Three new routes under `AdminRoute`/`AdminLayout` children | Low — additive route objects |
| `routes/admin/index.ts` | Register `monitoringRoutes` sub-plugin at prefix `/monitoring` | Low — same pattern as existing sub-plugins |
| `gitlab/client.ts` | Add `graphql<T>()` method | Low — additive method, no existing interface changes |

---

## Scaling Considerations

| Concern | At current scale (single admin, ~50 projects) | At larger scale (1 admin, 1000+ projects) |
|---------|----------------------------------------------|------------------------------------------|
| Storage scan | One full scan in seconds, 5-min cache | Scan can take 10s+ (100+ API pages). Show incremental results as pages arrive. Consider group-scoped scan to reduce scope. |
| Artifact list load | Fast for projects with <500 jobs | For 5000+ jobs, GraphQL pagination over 50 pages. Show progress bar. Cache in `useArtifactExplorer` state for the session. |
| Cleanup batch throughput | 20 artifacts/batch × batches with 500ms delay = ~2-3 min for 1000 artifacts | Same — GitLab imposes the 20/batch limit. Parallelism not viable without rate limit risk. |
| IndexedDB history size | Negligible for tens of records | After years of use, hundreds of records. Add a TTL eviction policy (keep last 90 days or last 500 records). |

---

## Anti-Patterns to Avoid

### Anti-Pattern 1: Direct GitLab API Calls from Browser

**What people do:** Fetch `${gitlabUrl}/api/graphql` directly from the frontend to avoid a backend proxy hop.
**Why it's wrong:** Exposes the `PRIVATE-TOKEN` in the browser. Violates the project's core security constraint. The token has admin-level GitLab access.
**Do this instead:** All GitLab calls go through `/api/admin/monitoring/*`. The backend holds the token.

### Anti-Pattern 2: Storing Cleanup History in SQLite

**What people do:** Add a `cleanup_operations` table to the existing SQLite schema for history persistence.
**Why it's wrong:** Requires a schema migration, increases server storage, and adds a network round-trip for every history write. The spec explicitly chose IndexedDB for local-first persistence consistent with the PWA model.
**Do this instead:** Write to IndexedDB in `cleanupHistoryDb.ts` immediately after each operation completes. The data is admin-session-local, not shared across users.

### Anti-Pattern 3: SSE for Cleanup Progress Updates

**What people do:** Implement a new SSE stream that the backend pushes cleanup progress through.
**Why it's wrong:** Cleanup batches are dispatched by the frontend — the backend has no independent knowledge of progress. Progress state lives in `cleanupStore` (Zustand). An SSE stream would require the backend to track cleanup sessions, adding complexity for zero benefit.
**Do this instead:** `useCleanupExecutor` drives the batches and calls `cleanupStore.updateProgress()` directly after each batch response. No SSE involved.

### Anti-Pattern 4: Polling Storage Statistics Too Frequently

**What people do:** Poll project statistics every 5-10 seconds during verification to look "responsive."
**Why it's wrong:** GitLab updates storage statistics asynchronously every ~90 minutes. More frequent polling returns the same stale value and wastes API quota. The spec correctly specifies 60s interval.
**Do this instead:** 60s verification interval with clear UI messaging: "Storage statistics update every ~90 minutes. Current value may not yet reflect recent deletions." Show last-polled timestamp.

### Anti-Pattern 5: Re-using the Existing SSE /api/actions/stream for Health Events

**What people do:** Push storage/Sidekiq updates via the existing SSE pipeline poller stream by adding new event types.
**Why it's wrong:** The existing SSE stream is for pipeline status updates, permission-filtered per user. Health metrics are admin-only and have different polling cadences. Mixing concerns would require the backend to poll GitLab independently (it currently doesn't know when to do so) and would break the clean separation.
**Do this instead:** Health metrics are pulled by the frontend on a timer. Simple, testable, no new backend infrastructure.

### Anti-Pattern 6: Virtual Scrolling as an Afterthought

**What people do:** Render all 5000 artifact rows in the DOM and add virtual scrolling later when performance degrades.
**Why it's wrong:** React renders 5000+ `<tr>` elements synchronously, freezing the browser. Once shipped, refactoring the table to virtual scrolling requires restructuring the component.
**Do this instead:** Build `ArtifactTable` with `@tanstack/react-virtual` from the start. The component signature remains the same; virtual scrolling is an implementation detail of the table.

---

## New Dependencies Required

| Dependency | Where | Purpose | Version Guidance |
|------------|-------|---------|-----------------|
| `zustand` | frontend | State for instanceHealthStore and cleanupStore | ^5.x (current stable) |
| `idb` | frontend | IndexedDB wrapper for cleanup history | ^8.x |
| `@tanstack/react-virtual` | frontend | Virtual scrolling in ArtifactTable | ^3.x |
| Chart library (TBD) | frontend | Donut chart in StorageOverview, bar chart for top projects | See STACK.md |

No new backend dependencies are required. The `graphql()` method on `GitLabClient` uses the native `fetch` API already used by `.get()` and `.post()`.

---

## Sources

All findings are HIGH confidence — based on direct inspection of the v1.1 codebase and the
`gitlab-monitoring-spec.md` spec.

- `backend/src/server.ts` — plugin registration pattern, `adminRoutes` at `/api/admin`
- `backend/src/routes/admin/index.ts` — sub-plugin pattern with `requireAdmin` hook
- `backend/src/gitlab/client.ts` — existing `get()` / `post()` methods, fetch usage
- `frontend/src/App.tsx` — router structure, AdminRoute/AdminLayout nesting
- `frontend/src/components/layout/AppLayout.tsx` — flex-col layout, header/main/footer structure
- `frontend/src/pages/admin/AdminLayout.tsx` — navItems array, sidebar pattern
- `frontend/src/context/AuthContext.tsx` — `is_admin` surfaced in user object
- `frontend/src/hooks/useActionStream.ts` — ref-based callback pattern for hooks with intervals
- `gitlab-monitoring-spec.md` — section 3.4 (service architecture), section 7 (file structure)
- idb library: https://github.com/jakearchibald/idb (lightweight IndexedDB wrapper)
- @tanstack/react-virtual: https://tanstack.com/virtual/latest (virtual scrolling)
- Zustand: https://zustand.docs.pmnd.rs (state management)

---
*Architecture research for: GitLab Instance Monitoring & Artifact Cleanup (v1.4)*
*Researched: 2026-03-13*

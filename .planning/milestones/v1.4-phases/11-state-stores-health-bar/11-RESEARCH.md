# Phase 11: State Stores & Health Bar - Research

**Researched:** 2026-03-13
**Domain:** Zustand state management, React polling lifecycle, fixed-position ambient UI
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Health Bar is fixed above footer, always visible on every page — does not scroll with content
- AppLayout structure: header → main → HealthBar (fixed) → footer; main content needs `pb-12` or equivalent bottom padding (~48-56px)
- Expanded panel overlays upward over main content — no layout shift; close on click-outside or Escape
- Only admins see the expand toggle; non-admins get collapsed-only bar
- Storage gauge click navigates to `/admin/monitoring` for admin users only; non-admins: not clickable
- All users see the Health Bar with instance-wide storage gauge; non-admins see: storage gauge + cleanup button scoped to their permitted projects, no Sidekiq info, no expand toggle
- Admins see: full bar with storage gauge, Sidekiq health summary + status dot, cleanup button (all projects), expand toggle with detailed breakdown
- Non-admin cleanup button: scoped to projects from user's permitted actions; shows cleanup options (popover vs navigation is Claude's discretion)
- Admin cleanup button: access to all projects, navigates to full admin monitoring section
- Skeleton shimmer on initial load; "Last scanned: Xm ago" always visible in collapsed bar (not hover-only)
- Manual refresh with spinning icon animation; no toast; gauge and timestamp update in-place
- When GitLab unreachable: grey gauge, "Unavailable" text, manual retry button; polling continues on schedule
- Storage: green < 60%, amber 60–80%, red > 80%; Sidekiq dot follows same thresholds
- Non-admin scoped cleanup execution flow deferred to Phase 13/14 — button can be wired but flow not implemented

### Claude's Discretion
- Zustand store shape, number of stores, and internal architecture
- Polling start/stop lifecycle implementation (must be centralised — non-negotiable constraint, approach flexible)
- Exact bar height and responsive behavior
- Expanded panel layout and content arrangement
- Non-admin cleanup UX (popover vs navigation)
- Animation/transition details for expand/collapse
- Sidekiq status dot color thresholds

### Deferred Ideas (OUT OF SCOPE)
- Non-admin scoped cleanup execution flow — depends on Phase 13 (Artifact Explorer) and Phase 14 (Cleanup Execution). Phase 11 wires the button only.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| HBAR-01 | Admin sees persistent health bar above footer showing instance storage utilization as color-coded segmented progress bar (green < 60%, amber 60–80%, red > 80%) | StorageScanner.getAllProjects() sums `storage_size` across projects for total; Zustand instanceHealthStore holds computed gauge value; Tailwind color utilities for green/amber/red |
| HBAR-02 | Admin sees Sidekiq health summary in health bar (busy/concurrency, backlog count, latency) with color-coded status dot | SidekiqMonitor.getCompoundMetrics() returns `SidekiqCompoundMetrics` — processes (busy/concurrency), queues (backlog/latency), jobs; Zustand instanceHealthStore stores latest snapshot |
| HBAR-03 | Admin can access cleanup quick action from health bar that shows progress ring when cleanup is in progress | CleanupExecutor.isActive() state exposed via instanceHealthStore or cleanupStore; progress ring driven by SSE stream at `/api/admin/monitoring/cleanup/stream` |
| HBAR-04 | Admin can expand health bar to see storage breakdown by type, top 3 projects by artifact size, Sidekiq queue detail, and active cleanup operations | Expansion panel reads from same instanceHealthStore slice (already fetched data); top 3 projects derived from sorted `getAllProjects()` result |
| HBAR-05 | Health bar storage data refreshes every 5 minutes in background with manual refresh option and "last scanned" indicator | Centralised polling lifecycle in instanceHealthStore (`startPolling`/`stopPolling` actions); `lastScannedAt: Date \| null` state; `useRelativeTime` hook reused for display |
| HBAR-06 | Health bar Sidekiq data polls every 30 seconds with lightweight compound metrics endpoint | `/api/admin/monitoring/sidekiq` endpoint built in Phase 10; separate 30s interval managed by same centralised lifecycle; single interval per store instance |
</phase_requirements>

---

## Summary

Phase 11 introduces the first Zustand stores in this project and a persistent ambient Health Bar component. The two key technical challenges are: (1) a safe polling lifecycle that prevents the timer accumulation that caused prior CPU exhaustion incidents, and (2) a fixed-position UI bar that is always visible without disrupting the existing AppLayout scroll/height model.

Zustand v5.0.x is the current stable version (as of early 2026). It is a natural first step into global state for this project because it requires no Provider wrappers for simple cases, works well outside of React components (critical for lifecycle management), and has minimal boilerplate. The `create` API with colocated actions is the recommended TypeScript pattern. Timers must be stored as instance-level `NodeJS.Timeout | null` references inside the store closure — started once, stopped on explicit `stopPolling()` call — never inside React `useEffect`. The component tree calls `startPolling()` once on AppLayout mount and `stopPolling()` on unmount; this prevents duplicate intervals across navigation.

The backend monitoring endpoints built in Phase 10 are fully ready: `/api/admin/monitoring/sidekiq` and `/api/admin/monitoring/storage/projects` supply all data the Health Bar needs. No backend changes are required in Phase 11.

**Primary recommendation:** Create one `useInstanceHealthStore` with all polling logic colocated as store actions. Add Zustand v5 as the only new dependency. Mount the HealthBar component inside `AppLayout` (not inside `AdminLayout`) so it renders on every authenticated page. Use `fixed bottom-0` positioning in Tailwind, with `pb-12` added to the `<main>` wrapper to prevent content clipping.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| zustand | ^5.0.x | Global client state + polling lifecycle ownership | Minimal bundle, no Provider, works outside React, natural fit for this project's size |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| lucide-react | already installed (^0.575.0) | Refresh, expand, cleanup, status dot icons | Already used throughout app — no new dependency |
| shadcn/ui Progress | component (not a package) | Storage gauge bar | Already referenced in project; copy-paste component pattern |
| shadcn/ui Skeleton | component (not a package) | Shimmer loading placeholders | Same as above |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Zustand | React Context + useReducer | Context causes whole-tree re-renders on every poll tick; Zustand uses selective subscriptions — correct choice given 30s and 5min poll bursts |
| Zustand | Jotai | Atom-per-field model adds overhead for this use case; Zustand slice maps more naturally to the instanceHealth domain |
| Custom polling hook | React Query | React Query is excellent for server state but adds 13kB gzip and introduces cache invalidation complexity for a simple interval; overkill here |

**Installation:**
```bash
npm install zustand
```

---

## Architecture Patterns

### Recommended Project Structure
```
frontend/src/
├── stores/
│   └── useInstanceHealthStore.ts   # Single Zustand store; all polling, state, actions
├── components/
│   └── health-bar/
│       ├── HealthBar.tsx            # Top-level bar component — mounts in AppLayout
│       ├── StorageGauge.tsx         # Color-coded progress bar + last-scanned label
│       ├── SidekiqDot.tsx           # Status dot (admin only)
│       ├── HealthBarExpanded.tsx    # Overlay panel (admin only)
│       └── HealthBarSkeleton.tsx    # Shimmer placeholder while loading
└── components/layout/
    └── AppLayout.tsx                # Modified: adds HealthBar + pb-12 to main
```

### Pattern 1: Zustand Store with Colocated Polling Lifecycle

**What:** State and all actions (including `startPolling`/`stopPolling`) live inside a single `create()` call. Timer handles are stored as non-reactive refs inside the closure (`_storageTimer`, `_sidekiqTimer`) — they are `NodeJS.Timeout | null` in the closure, never in the reactive state object (so setting them does not trigger re-renders).

**When to use:** Any time a store owns side-effects like intervals, EventSources, or WebSockets that must outlive individual component mounts.

**Example:**
```typescript
// frontend/src/stores/useInstanceHealthStore.ts
import { create } from 'zustand'

// ---- Types ----
export type HealthStatus = 'green' | 'amber' | 'red' | 'unavailable' | 'loading'

export interface SidekiqSnapshot {
  busyWorkers: number
  totalConcurrency: number
  totalBacklog: number
  maxLatency: number
  status: HealthStatus
}

export interface StorageSnapshot {
  totalBytes: number
  usedPercent: number  // 0–100
  byType: Record<string, number>
  topProjects: Array<{ id: number; name: string; artifactBytes: number }>
  status: HealthStatus
  lastScannedAt: Date | null
}

export interface ActiveCleanup {
  projectId: number
  projectName: string
  startedBy: number
  startedAt: Date
}

interface InstanceHealthState {
  storage: StorageSnapshot | null
  sidekiq: SidekiqSnapshot | null
  activeCleanup: ActiveCleanup | null
  isStorageLoading: boolean
  isSidekiqLoading: boolean
  storageError: string | null
  sidekiqError: string | null
  isExpanded: boolean
}

interface InstanceHealthActions {
  startPolling: () => void
  stopPolling: () => void
  refreshStorage: () => Promise<void>
  refreshSidekiq: () => Promise<void>
  setExpanded: (expanded: boolean) => void
}

// Timer handles live in closure — NOT in reactive state (prevents re-renders)
let _storageTimer: ReturnType<typeof setInterval> | null = null
let _sidekiqTimer: ReturnType<typeof setInterval> | null = null

export const useInstanceHealthStore = create<InstanceHealthState & InstanceHealthActions>()(
  (set, get) => ({
    // Initial state
    storage: null,
    sidekiq: null,
    activeCleanup: null,
    isStorageLoading: false,
    isSidekiqLoading: false,
    storageError: null,
    sidekiqError: null,
    isExpanded: false,

    // Actions
    startPolling: () => {
      // Idempotent — never double-register
      if (_storageTimer !== null || _sidekiqTimer !== null) return

      get().refreshStorage()
      get().refreshSidekiq()

      _storageTimer = setInterval(() => get().refreshStorage(), 5 * 60 * 1000)
      _sidekiqTimer = setInterval(() => get().refreshSidekiq(), 30 * 1000)
    },

    stopPolling: () => {
      if (_storageTimer !== null) { clearInterval(_storageTimer); _storageTimer = null }
      if (_sidekiqTimer !== null) { clearInterval(_sidekiqTimer); _sidekiqTimer = null }
    },

    refreshStorage: async () => {
      set({ isStorageLoading: true, storageError: null })
      try {
        const res = await fetch('/api/admin/monitoring/storage/projects')
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const { data } = await res.json()
        // Aggregate and store...
        const totalBytes = data.reduce((sum: number, p: any) => sum + p.statistics.storage_size, 0)
        set({ storage: buildStorageSnapshot(data, totalBytes), isStorageLoading: false })
      } catch {
        set({ storageError: 'Unavailable', isStorageLoading: false })
      }
    },

    refreshSidekiq: async () => {
      set({ isSidekiqLoading: true, sidekiqError: null })
      try {
        const res = await fetch('/api/admin/monitoring/sidekiq')
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const { data } = await res.json()
        set({ sidekiq: buildSidekiqSnapshot(data), isSidekiqLoading: false })
      } catch {
        set({ sidekiqError: 'Unavailable', isSidekiqLoading: false })
      }
    },

    setExpanded: (expanded) => set({ isExpanded: expanded }),
  })
)
```

### Pattern 2: AppLayout Integration — Single Mount Point

**What:** `AppLayout` calls `startPolling()` in a `useEffect` with empty deps and `stopPolling()` in the cleanup. Because AppLayout is the single authenticated layout wrapper (wraps all routes via react-router), there is exactly one mount per session.

**When to use:** Any persistent store that should live for the authenticated session lifetime.

**Example:**
```typescript
// frontend/src/components/layout/AppLayout.tsx (modified)
import { useEffect } from 'react'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { HealthBar } from '../health-bar/HealthBar'

export function AppLayout() {
  const { startPolling, stopPolling } = useInstanceHealthStore()

  useEffect(() => {
    startPolling()
    return () => stopPolling()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Empty deps intentional: lifecycle tied to AppLayout mount, not startPolling identity

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="...sticky top-0 z-40">...</header>
      <main className="flex-1 pb-12">  {/* pb-12 clears the fixed health bar */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
          <Outlet />
        </div>
      </main>
      <HealthBar />  {/* fixed — does not participate in flex flow */}
      <AppFooter />
    </div>
  )
}
```

### Pattern 3: Fixed Health Bar Positioning

**What:** The Health Bar uses Tailwind `fixed bottom-10 left-0 right-0 z-30` (above `AppFooter` which is at normal flow position `bottom-0`). The `AppFooter` sits at static height; the bar sits fixed above it. Main content gets `pb-12` (48px) to avoid content being hidden behind the bar.

**Collapsed bar target height:** 48px (`h-12`). Tailwind classes: `fixed bottom-10 left-0 right-0 z-30 h-12 border-t border-border bg-background`.

**Note on z-index stack:** Header uses `z-40`. The expanded panel should use `z-30`. The fixed bar itself `z-30`. This keeps header always on top of the expanded panel if it overflows.

### Pattern 4: Role-Scoped Rendering

**What:** The HealthBar component reads `user.is_admin` from `useAuth()` and conditionally renders admin-only sections. Non-admin path renders `<StorageGauge />` and a disabled/scoped cleanup button only.

**Example:**
```typescript
// frontend/src/components/health-bar/HealthBar.tsx
export function HealthBar() {
  const { user } = useAuth()
  const { storage, sidekiq, isExpanded, setExpanded } = useInstanceHealthStore()

  return (
    <div className="fixed bottom-10 left-0 right-0 z-30 h-12 border-t border-border bg-background">
      <div className="mx-auto max-w-7xl px-4 h-full flex items-center gap-4">
        <StorageGauge storage={storage} isAdmin={user?.is_admin ?? false} />
        {user?.is_admin && <SidekiqDot sidekiq={sidekiq} />}
        {/* Cleanup button — always shown; behavior differs by role */}
        <CleanupButton isAdmin={user?.is_admin ?? false} />
        {user?.is_admin && (
          <button onClick={() => setExpanded(!isExpanded)}>
            <ChevronUp className={isExpanded ? 'rotate-180' : ''} />
          </button>
        )}
      </div>
      {user?.is_admin && isExpanded && (
        <HealthBarExpanded onClose={() => setExpanded(false)} />
      )}
    </div>
  )
}
```

### Pattern 5: Skeleton Shimmer on Initial Load

**What:** While `storage === null && isStorageLoading`, render a pulse-animated placeholder div in place of the gauge. shadcn/ui's `Skeleton` component uses `animate-pulse bg-muted rounded-md` under the hood — can be reproduced inline without the component package.

**Example:**
```typescript
// StorageGauge.tsx — loading branch
if (!storage && isStorageLoading) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-4 w-32 rounded-full bg-muted animate-pulse" />
      <div className="h-3 w-20 rounded bg-muted animate-pulse" />
    </div>
  )
}
```

### Anti-Patterns to Avoid

- **Timer in component useEffect:** Putting `setInterval` inside any HealthBar child component causes a new interval on every route navigation. The store lifecycle is the only correct mount point.
- **Polling state as store state:** Storing `_storageTimer` as Zustand reactive state triggers re-renders on every `clearInterval`/`setInterval` call. Use module-level or closure variables.
- **Naive `useEffect` deps on store actions:** Passing `startPolling` as a useEffect dependency causes the lifecycle to restart on every render if the reference is not stable. Omit it from deps (the function is stable since it's defined once inside `create()`).
- **Fetching on every component mount:** Each page render should NOT trigger a fresh fetch. The store's `startPolling` idempotency guard (`if (_storageTimer !== null) return`) prevents this.
- **Storage scan during cleanup:** Per project decision, storage scan should be suspended when CleanupExecutor is active. The `refreshStorage` action should check `activeCleanup !== null` and skip.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Relative time formatting | Custom `timeSince()` function | `useRelativeTime` hook (already exists in project) | Adaptive interval, handles null, tested |
| Interval management | Ad-hoc `useEffect` with `setInterval` | Zustand store closure timers | Survives route navigation, no duplicate registration |
| State management with polling | React Context + polling hook | Zustand store with actions | Context re-renders all subscribers on every tick |
| Progress/gauge bar | Custom `<div>` with inline style width | Tailwind utility classes or shadcn `Progress` | Handles ARIA, animation, and edge cases |
| Color threshold logic | Switch on percentage everywhere | Single `getStorageStatus(percent): HealthStatus` utility function | Centralise thresholds — called once, tested once |

**Key insight:** The `useRelativeTime` hook already handles all the edge cases for "last scanned Xm ago" display — reuse it directly rather than building a simpler but less capable version.

---

## Common Pitfalls

### Pitfall 1: AdminLayout vs AppLayout — Wrong Mount Point
**What goes wrong:** Placing `startPolling()` in `AdminLayout` instead of `AppLayout` makes the Health Bar only poll on admin routes. Non-admin users never see live data. Re-navigating to an admin route spawns a second interval.
**Why it happens:** `AdminLayout` is the obvious "admin feature" mounting point but it is nested inside `AppLayout` and only wraps `/admin/*` routes.
**How to avoid:** Mount the polling lifecycle exclusively in `AppLayout`. The HealthBar component itself lives inside `AppLayout` (between `<main>` and `<AppFooter />`), not inside `AdminLayout`.
**Warning signs:** DevTools shows two intervals after navigating from `/admin` to `/` and back.

### Pitfall 2: AppFooter Height Changes with Fixed Bar
**What goes wrong:** `AppFooter` stays at its normal height but is now visually obscured by the fixed Health Bar sitting above it. Content at the bottom of pages is hidden.
**Why it happens:** Fixed elements are removed from document flow — `flex-col` in AppLayout cannot account for them.
**How to avoid:** Add `pb-12` (48px) to the `<main>` element in `AppLayout`. Verify by scrolling to the bottom of the longest page (`/admin/audit-log`).
**Warning signs:** The last row of any table or list is partially obscured when scrolled to bottom.

### Pitfall 3: Storage Scan Frequency vs Rate Limit Budget
**What goes wrong:** Storage scan (`/api/admin/monitoring/storage/projects`) calls `GET /projects?statistics=true&per_page=100` on GitLab — a relatively expensive query. Triggering it manually too often (e.g., user rapidly clicks refresh) burns the 2000 req/10 min budget.
**Why it happens:** Manual refresh button has no debounce or cooldown.
**How to avoid:** Add a minimum 30-second cooldown on the manual refresh action. Track `lastRefreshAttempt` in the store and skip the fetch if called within 30 seconds. Show a disabled state on the refresh button during cooldown.
**Warning signs:** 429 responses from GitLab seen in browser DevTools.

### Pitfall 4: Storage Scan During Active Cleanup
**What goes wrong:** Storage scan runs on its 5-minute schedule while a cleanup is in progress, competing for the same admin token rate-limit budget.
**Why it happens:** The polling intervals run independently by default.
**How to avoid:** In `refreshStorage`, check `get().activeCleanup !== null` and return early. Resume on the next scheduled tick (the interval is not paused, just the individual fetch is skipped).

### Pitfall 5: Zustand v5 selector stability in React 19
**What goes wrong:** Using an inline object selector like `useInstanceHealthStore(s => ({ storage: s.storage, sidekiq: s.sidekiq }))` creates a new object reference on every render in Zustand v5, potentially causing infinite loops or excessive re-renders.
**Why it happens:** Zustand v5 dropped automatic equality checks on selector results. v4's `shallow` was implicit; v5 requires `useShallow` or stable selectors.
**How to avoid:** Either (a) select individual primitive/object values separately, (b) import `useShallow` from `zustand/react/shallow` and wrap the selector, or (c) colocate selectors as standalone hooks.
**Warning signs:** Component re-renders on every Sidekiq tick even when only storage gauge is displayed.

### Pitfall 6: Expanded Panel z-index Conflict with Header
**What goes wrong:** The expanded Health Bar panel overlaps the sticky header when scrolled up to the top.
**Why it happens:** Header is `z-40`; if the panel is also `z-40` it fights.
**How to avoid:** The fixed bar and expanded panel use `z-30`. Header stays at `z-40`. If the panel grows tall, it will go under the header — acceptable per spec (header is sticky).

---

## Code Examples

Verified patterns from official sources and project codebase:

### Zustand Store Creation with TypeScript (v5)
```typescript
// Source: https://github.com/pmndrs/zustand (README, v5 API)
import { create } from 'zustand'

interface BearState {
  bears: number
  increase: (by: number) => void
}

const useBearStore = create<BearState>()((set) => ({
  bears: 0,
  increase: (by) => set((state) => ({ bears: state.bears + by })),
}))
```

### Subscribing Outside React (for lifecycle)
```typescript
// Source: https://github.com/pmndrs/zustand (README, v5 API)
// Access and mutate state without a React component
const unsub = useInstanceHealthStore.subscribe(
  (state) => state.activeCleanup,
  (activeCleanup) => {
    // React when cleanup starts/stops (e.g., pause storage polling)
  }
)
unsub() // call to unsubscribe
```

### useShallow for Object Selectors (v5 requirement)
```typescript
// Source: Zustand v5 migration guide
import { useShallow } from 'zustand/react/shallow'

const { storage, sidekiq } = useInstanceHealthStore(
  useShallow((s) => ({ storage: s.storage, sidekiq: s.sidekiq }))
)
```

### Storage Utilization Computation
```typescript
// Source: StorageScanner interface (Phase 10, backend/src/services/storage-scanner.ts)
function buildStorageSnapshot(projects: ProjectWithStats[], totalBytes: number): StorageSnapshot {
  const GITLAB_INSTANCE_QUOTA_BYTES = /* read from config or use a large sentinel */
  const usedPercent = totalBytes > 0 ? (totalBytes / GITLAB_INSTANCE_QUOTA_BYTES) * 100 : 0

  // Top 3 projects by artifact size
  const sorted = [...projects].sort((a, b) =>
    b.statistics.job_artifacts_size - a.statistics.job_artifacts_size
  )
  const topProjects = sorted.slice(0, 3).map((p) => ({
    id: p.id,
    name: p.name,
    artifactBytes: p.statistics.job_artifacts_size,
  }))

  // Storage by type — sum across all projects
  const byType = projects.reduce((acc, p) => {
    acc.artifacts = (acc.artifacts ?? 0) + p.statistics.job_artifacts_size
    acc.repositories = (acc.repositories ?? 0) + p.statistics.repository_size
    acc.lfs = (acc.lfs ?? 0) + p.statistics.lfs_objects_size
    acc.packages = (acc.packages ?? 0) + p.statistics.packages_size
    return acc
  }, {} as Record<string, number>)

  return {
    totalBytes,
    usedPercent,
    byType,
    topProjects,
    status: getStorageStatus(usedPercent),
    lastScannedAt: new Date(),
  }
}

function getStorageStatus(percent: number): HealthStatus {
  if (percent < 60) return 'green'
  if (percent < 80) return 'amber'
  return 'red'
}
```

### Sidekiq Status Computation
```typescript
// Source: SidekiqMonitor interface (Phase 10, backend/src/services/sidekiq-monitor.ts)
function buildSidekiqSnapshot(data: SidekiqCompoundMetrics): SidekiqSnapshot {
  const busyWorkers = data.processes.reduce((sum, p) => sum + p.process.busy, 0)
  const totalConcurrency = data.processes.reduce((sum, p) => sum + p.process.concurrency, 0)
  const totalBacklog = Object.values(data.queues).reduce((sum, q) => sum + q.backlog, 0)
  const maxLatency = Object.values(data.queues).reduce((max, q) => Math.max(max, q.latency), 0)

  const loadPercent = totalConcurrency > 0 ? (busyWorkers / totalConcurrency) * 100 : 0
  const status: HealthStatus =
    totalBacklog > 1000 || maxLatency > 60 ? 'red'
    : totalBacklog > 100 || loadPercent > 80 ? 'amber'
    : 'green'

  return { busyWorkers, totalConcurrency, totalBacklog, maxLatency, status }
}
```

### Fixed Bar Tailwind Layout
```tsx
{/* AppLayout.tsx — structure */}
<div className="min-h-screen flex flex-col bg-background text-foreground">
  <header className="border-b border-border bg-background sticky top-0 z-40">...</header>
  <main className="flex-1 pb-12">   {/* pb-12 = 48px clearance for fixed health bar */}
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
      <Outlet />
    </div>
  </main>
  {/* HealthBar: fixed position, NOT in flex flow */}
  <HealthBar />
  {/* AppFooter: static, renders below main */}
  <AppFooter />
</div>

{/* HealthBar.tsx — positioning */}
<div className="fixed bottom-10 left-0 right-0 z-30 h-12 border-t border-border bg-background shadow-sm">
  ...
</div>
```

Note: `bottom-10` (40px) accounts for the `AppFooter` height (roughly `py-2` = ~28–32px). Measure actual footer height and adjust. Alternative: make footer height a CSS variable and reference it.

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Zustand v4 `create` with implicit `shallow` equality | Zustand v5 — explicit `useShallow` required for object selectors | v5.0.0 (Oct 2024) | Object selectors in components need `useShallow` wrapper |
| Default exports from Zustand | Named exports only in v5 | v5.0.0 | `import { create } from 'zustand'` (already named in v4) |
| React 17 support in Zustand | React 18+ minimum in v5 | v5.0.0 | No impact — project uses React 19 |
| Zustand `createContext` | Deprecated and removed in v5 | v5.0.0 | Not applicable — not used |

**Deprecated/outdated:**
- Zustand v4 `createContext` export: removed in v5 — do not use
- Equality function as second argument to `create()`: removed in v5 — use `createWithEqualityFn` from `zustand/traditional` if needed (not needed for this phase)

---

## Open Questions

1. **Instance storage quota denominator**
   - What we know: `StorageScanner.getAllProjects()` returns `storage_size` per project; we can sum these for "total used"
   - What's unclear: What is the "total capacity" to compute a utilization percentage? GitLab self-managed may not expose an instance-wide quota via public API. The gauge could show absolute bytes instead of percentage if no quota is available, or compute percentage relative to the configured `storage_limit` in `config.json`.
   - Recommendation: In Phase 11, show the gauge as a relative bar only if a `storageLimitBytes` is configured; otherwise show absolute bytes used with a greyed-out bar. Document this decision in the plan.

2. **Non-admin storage data access**
   - What we know: `/api/admin/monitoring/storage/projects` is behind `requireAdmin` middleware (registered under `/api/admin/monitoring` prefix with admin hook)
   - What's unclear: Non-admin users are supposed to see the storage gauge (instance-wide) per the locked decision, but the storage endpoint requires admin. A separate non-admin storage summary endpoint may be needed, or the bar for non-admins may need to fetch from a different source.
   - Recommendation: Plan should create a lightweight `/api/monitoring/summary` (no `/admin/` prefix) returning only total storage bytes, or alternatively skip storage for non-admins in Phase 11 and revisit. Flag this as a design gap in the plan.

3. **`bottom-10` offset for HealthBar**
   - What we know: AppFooter renders `py-2 text-xs` which is approximately 28–32px tall
   - What's unclear: Exact rendered footer height in all browsers/zoom levels
   - Recommendation: Measure in browser and hard-code `bottom-[32px]` or similar. Alternative: use `fixed bottom-0` and add `mb-8` to the footer, keeping the footer below the bar. Decide in plan task 0.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 3.x (backend only) |
| Config file | none — detected from package.json `"test": "vitest run"` |
| Quick run command | `cd /path/to/backend && npx vitest run --reporter=verbose 2>&1 \| tail -20` |
| Full suite command | `cd /path/to/backend && npx vitest run 2>&1 \| tail -20` |

**Frontend test infrastructure:** No frontend test framework is installed. The frontend has no `vitest.config`, `jest.config`, or `*.test.*` files (outside node_modules). This is a Wave 0 gap for any frontend unit tests.

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| HBAR-01 | `getStorageStatus()` returns correct HealthStatus for 0%, 59%, 60%, 79%, 80%, 100% | unit | Not automated (no frontend test framework) | Wave 0 gap |
| HBAR-02 | `buildSidekiqSnapshot()` maps SidekiqCompoundMetrics to correct status thresholds | unit | Not automated | Wave 0 gap |
| HBAR-03 | Cleanup progress ring shows when `activeCleanup !== null` | manual | Browser inspection | manual-only |
| HBAR-04 | Expanded panel shows correct breakdown data | manual | Browser inspection | manual-only |
| HBAR-05 | `startPolling` idempotency — calling twice does not create two intervals | unit | Not automated | Wave 0 gap |
| HBAR-05 | `stopPolling` clears all timers — no intervals remain after stop | unit | Not automated | Wave 0 gap |
| HBAR-06 | Single Sidekiq interval at 30s; storage at 5min — DevTools confirms | manual | `window.__store = useInstanceHealthStore.getState()` in DevTools | manual-only |

**Note:** The business logic helpers (`getStorageStatus`, `buildSidekiqSnapshot`, `buildStorageSnapshot`) can and should be tested if frontend Vitest is added. These are pure functions with no React dependencies.

### Sampling Rate
- **Per task commit:** Backend: `npx vitest run --reporter=verbose 2>&1 | tail -20` (existing suite, confirms no regressions)
- **Per wave merge:** Full backend suite + manual browser verification of Health Bar visibility and single-interval guarantee
- **Phase gate:** Manual walkthrough of all 5 success criteria before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `frontend/vitest.config.ts` — if unit tests for store helpers are desired
- [ ] `frontend/src/stores/useInstanceHealthStore.test.ts` — covers HBAR-05 (idempotency) and HBAR-01/02 (threshold logic)
- [ ] Framework install: `npm install -D vitest @vitest/ui jsdom @testing-library/react @testing-library/user-event` — only needed if frontend unit tests are in scope for this phase

*(The project has no frontend test infrastructure. These gaps are optional for Phase 11 — the polling lifecycle and threshold helpers are testable pure logic, but the team may defer frontend testing setup to a later phase. The planner should make an explicit decision.)*

---

## Sources

### Primary (HIGH confidence)
- Zustand GitHub README (https://github.com/pmndrs/zustand) — current API, `create`, `createStore`, `subscribe`, `useShallow`
- Zustand v5 migration guide (https://zustand.docs.pmnd.rs/reference/migrations/migrating-to-v5) — breaking changes, equality function removal, React 18 minimum
- Project codebase — `AppLayout.tsx`, `AuthContext.tsx`, `useActionStream.ts`, `useRelativeTime.ts`, monitoring routes, SidekiqMonitor/StorageScanner service interfaces

### Secondary (MEDIUM confidence)
- npm Zustand page — confirmed v5.0.11 as latest version (March 2026)
- Zustand GitHub Discussion #2672 — four TypeScript action patterns (dai-shi)
- Tailwind CSS position docs (https://tailwindcss.com/docs/position) — `fixed`, `bottom-*` utilities

### Tertiary (LOW confidence)
- WebSearch results on Zustand polling patterns — used to triangulate idioms; details verified against primary sources

---

## Metadata

**Confidence breakdown:**
- Standard stack (Zustand v5): HIGH — verified via npm and official migration guide
- Architecture (store shape, AppLayout integration): HIGH — derived directly from existing codebase structure
- Pitfalls (timer accumulation, v5 selector stability): HIGH — timer pitfalls documented in project history; v5 selector change documented in official migration guide
- Storage quota open question: LOW — no official GitLab API for instance-wide quota found

**Research date:** 2026-03-13
**Valid until:** 2026-06-13 (Zustand stable; Tailwind v4 stable; no expected breaking changes in 90 days)

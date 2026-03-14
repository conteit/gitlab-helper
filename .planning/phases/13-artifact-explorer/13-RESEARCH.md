# Phase 13: Artifact Explorer - Research

**Researched:** 2026-03-14
**Domain:** Virtual-scrolled artifact table, paginated GitLab REST, Zustand per-project cache, streaming progress, CSV export, shadcn combobox, cleanup preview panel
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **Project selection:** Searchable combobox (shadcn/ui Combobox) at top of page; populated from `useInstanceHealthStore` cached `storage.topProjects`; auto-selected via URL param `?projectId=<id>`; shows project name + artifact size in items.
- **Data loading:** Backend paginates GitLab REST `GET /projects/:id/jobs?per_page=100` with keyset pagination; new endpoint `GET /api/admin/monitoring/artifacts/:projectId`; streaming progress bar "Scanning artifacts… 300/1,247 jobs loaded"; table populates incrementally.
- **Session caching:** Fetched job/artifact data cached in a dedicated Zustand store per project; switching back shows cached data instantly; manual refresh button.
- **Table layout:** One row per job; artifact files in expandable row detail; 6 columns: Checkbox | Job Name | Ref/branch | Age (relative) | File count | Total size; selection at job level.
- **Locked artifacts:** Client-side heuristic: for each (ref, job_name) pair, most recent job with `status === 'success'` is marked locked; lock icon + tooltip; cannot be selected.
- **Virtual scrolling:** `@tanstack/react-virtual` library; renders only visible rows; no full table framework.
- **Filter design:** Inline filter bar: Age, Size, Type, Branch/Ref, Status dropdowns in one row with Reset button; Age presets: All / >7d / >30d / >90d / >180d / >1yr; instant client-side apply.
- **Bulk selection:** "Select all matching" checkbox in toolbar; selects all non-locked rows matching current filters; count + size update instantly.
- **Cleanup preview panel:** Sticky bottom bar above Health Bar; slides up (200ms ease) when first artifact selected; shows current total size, size of selection, predicted size after deletion; Export CSV + Start Cleanup buttons.
- **CSV export:** Per-job rows: Job ID, Job Name, Pipeline Ref, Status, Created Date, Artifact Count, Total Size (bytes), Total Size (human-readable); filename `{project-name}-artifacts-{date}.csv`; exports only selected artifacts.
- **Start Cleanup button:** Stub modal "Cleanup execution available in a future update"; Phase 14 replaces with real modal.
- **Route:** `/admin/artifacts?projectId=<id>` (new route, distinct from `/admin/monitoring`).

### Claude's Discretion

- Combobox styling and search implementation details
- Streaming mechanism for progressive loading (SSE vs chunked response vs polling)
- Exact expandable row layout for artifact file details
- Size filter presets (e.g., > 1 MB, > 10 MB, > 100 MB)
- Type and Status filter option values
- Preview panel animation and transition details
- Table sorting behavior (default sort, sortable columns)
- Empty state when a project has no artifacts
- Responsive layout for mobile

### Deferred Ideas (OUT OF SCOPE)

- Audit log tracking of deleted artifacts with search capability
- CSV export from audit log view
- Non-admin scoped artifact explorer
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| ARTF-01 | Admin can select a project and view all its artifacts with total count and size | Combobox from cached store; backend endpoint paginates jobs; totals from `statistics.job_artifacts_size`; count from job list length |
| ARTF-02 | Admin can filter artifacts by age, size, type, branch/ref, and status with a reset button | Client-side filter functions over cached Zustand data; no server round-trips; instant apply |
| ARTF-03 | Admin can select individual artifacts or "select all matching filter" for bulk operations, with locked artifacts visually distinguished and non-selectable | Lock heuristic: per (ref, job_name) group, most recent success job; checkbox disabled for locked rows; select-all applies filter + excludes locked |
| ARTF-04 | Admin can see a cleanup preview panel showing current size, selected for removal, and predicted size after cleanup | Derived from Zustand selection state; sticky bar with slide animation; updates live on selection change |
| ARTF-05 | Admin can export selected artifact list as CSV before deletion | Client-side CSV generation using Blob + URL.createObjectURL; no library needed |
| ARTF-06 | Artifact list uses virtual scrolling for projects with thousands of jobs | `@tanstack/react-virtual` useVirtualizer with fixed row height (~48px); renders only viewport rows |
</phase_requirements>

---

## Summary

Phase 13 builds the Artifact Explorer — a new admin route (`/admin/artifacts`) that lets admins drill into any project's job artifacts via paginated GitLab REST, filter and select them client-side, and preview cleanup impact before committing. The phase is frontend-heavy with one new backend endpoint and a dedicated Zustand store.

The two most technically involved pieces are (1) progressive loading with streaming progress feedback and (2) virtual scrolling at 10,000+ row scale. For streaming, the simplest viable approach for this codebase is NDJSON over a chunked HTTP response (same hijack pattern already used for SSE), sending job batches as they arrive from GitLab. For virtual scrolling, `@tanstack/react-virtual` is already decided — the headless API is minimal and pairs cleanly with Tailwind utility classes.

The combobox is implemented as a hand-rolled component matching existing project patterns (see `AdminActionFormPage` `ProjectSearch`) rather than a new shadcn dependency, since no radix/cmdk packages are installed. The project list is read directly from `useInstanceHealthStore`'s cached `storage.topProjects`, so no additional fetch is needed for the dropdown.

**Primary recommendation:** Implement streaming via NDJSON chunked response (reusing `reply.hijack()` pattern); use `@tanstack/react-virtual` v3 with fixed 48px row height; build combobox with the existing Popover-style hand-rolled pattern; generate CSV client-side with `Blob` and `URL.createObjectURL`.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@tanstack/react-virtual` | ^3.x | Virtual scrolling for large job lists | Decided in CONTEXT.md; headless, ~3KB gzipped, no style lock-in |
| Zustand | ^5.0.11 | Per-project artifact cache store | Already in use across all stores |
| React Router | ^7.13.1 | Route `/admin/artifacts` with `?projectId=` param | Already in use |
| Tailwind CSS v4 | ^4.2.1 | All styling | Project standard |
| Lucide React | ^0.575.0 | Lock icon, filter icons, chevrons | Project standard |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `formatBytes` (internal) | - | Human-readable byte display | All size columns and preview panel |
| `useInstanceHealthStore` | - | Project list for combobox | Read `storage.topProjects` for dropdown population |
| `GitLabClient.get()` | - | Backend REST pagination | Backend artifact fetching service |
| Blob + URL.createObjectURL | browser built-in | CSV download | Client-side CSV export — no library needed |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Hand-rolled NDJSON streaming | SSE endpoint | SSE adds event naming overhead; NDJSON simpler for batch JSON delivery; both use `reply.hijack()` |
| Hand-rolled NDJSON streaming | Polling endpoint | Polling adds round-trip latency and backend complexity for partial results |
| `@tanstack/react-virtual` | `react-window` | react-virtual is decided; react-window is older and less maintained |
| Client-side CSV Blob | `papaparse` | No dependency needed; CSV for this schema is trivially simple |

**Installation:**
```bash
# Frontend only — @tanstack/react-virtual not yet installed
cd frontend && npm install @tanstack/react-virtual
```

---

## Architecture Patterns

### Recommended Project Structure

```
frontend/src/
├── pages/admin/
│   └── ArtifactExplorerPage.tsx      # New route page component
├── components/artifact-explorer/
│   ├── ProjectCombobox.tsx            # Searchable project dropdown
│   ├── ArtifactFilters.tsx            # Filter bar (Age/Size/Type/Branch/Status + Reset)
│   ├── ArtifactTable.tsx              # Virtual-scrolled job table
│   ├── ArtifactTableRow.tsx           # Single row (expandable)
│   ├── CleanupPreviewPanel.tsx        # Sticky bottom bar
│   └── artifact-helpers.ts            # Lock detection, filter logic, CSV builder (pure, testable)
├── stores/
│   └── useArtifactStore.ts            # Per-project artifact cache (Zustand)

backend/src/
├── services/
│   └── artifact-loader.ts             # Paginated GitLab jobs fetcher with streaming
├── routes/admin/
│   └── monitoring.ts                  # ADD: GET /monitoring/artifacts/:projectId
```

### Pattern 1: NDJSON Streaming Backend Endpoint

**What:** Backend paginates GitLab `GET /projects/:id/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc`, hijacks the Fastify response, and streams each page as a JSON line. Frontend reads the ReadableStream incrementally, updating a progress counter and appending jobs to Zustand state as batches arrive.

**When to use:** Whenever a multi-page GitLab paginated result needs to show progress to the user without waiting for all pages.

**Example:**
```typescript
// backend: streaming endpoint (monitoring.ts addition)
fastify.get<{ Params: { projectId: string } }>(
  '/artifacts/:projectId',
  async (request, reply) => {
    const projectId = parseInt(request.params.projectId, 10);
    if (isNaN(projectId) || projectId <= 0) {
      return reply.status(400).send({ success: false, error: 'Invalid projectId' });
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'application/x-ndjson',
      'Transfer-Encoding': 'chunked',
      'Cache-Control': 'no-cache',
    });

    try {
      let cursor: string | null = null;
      let totalFetched = 0;

      do {
        const path = cursor
          ? `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&id_before=${cursor}`
          : `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc`;

        const jobs: GitLabJob[] = await gitLabClient.get(path);

        // Emit batch
        raw.write(JSON.stringify({ type: 'batch', jobs }) + '\n');
        totalFetched += jobs.length;

        cursor = jobs.length === 100 ? String(jobs[jobs.length - 1].id) : null;
      } while (cursor !== null);

      raw.write(JSON.stringify({ type: 'done', totalFetched }) + '\n');
    } catch (err) {
      raw.write(JSON.stringify({ type: 'error', message: String(err) }) + '\n');
    } finally {
      raw.end();
    }
  }
);
```

```typescript
// frontend: consuming NDJSON stream in Zustand store action
async loadProject(projectId: number): Promise<void> {
  set({ isLoading: true, loadedCount: 0, totalEstimate: null });

  const response = await fetch(`/api/admin/monitoring/artifacts/${projectId}`);
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';  // last incomplete line stays in buffer

    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line) as NdjsonMessage;

      if (msg.type === 'batch') {
        set((s) => ({
          jobs: [...s.jobs, ...msg.jobs],
          loadedCount: s.loadedCount + msg.jobs.length,
        }));
      } else if (msg.type === 'done') {
        set({ isLoading: false });
      } else if (msg.type === 'error') {
        set({ isLoading: false, error: msg.message });
      }
    }
  }
}
```

### Pattern 2: Virtual Scrolling with `@tanstack/react-virtual`

**What:** A fixed-height row virtualizer renders only visible rows, keeping DOM node count constant regardless of dataset size.

**When to use:** Any list that may exceed ~200 rows.

**Example:**
```typescript
// Source: https://tanstack.com/virtual/v3/docs/framework/react/react-virtual
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';

function ArtifactTable({ rows }: { rows: JobRow[] }) {
  const parentRef = useRef<HTMLDivElement>(null);

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 48, // fixed row height in px
  });

  return (
    <div ref={parentRef} className="h-[600px] overflow-auto">
      <div style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}>
        {virtualizer.getVirtualItems().map((virtualItem) => (
          <div
            key={virtualItem.key}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: `${virtualItem.size}px`,
              transform: `translateY(${virtualItem.start}px)`,
            }}
          >
            <ArtifactTableRow job={rows[virtualItem.index]} />
          </div>
        ))}
      </div>
    </div>
  );
}
```

### Pattern 3: Lock Detection (Pure Helper)

**What:** For each unique `(ref, job_name)` pair, find the job with the highest ID among those with `status === 'success'`. That job is "locked" — its artifacts cannot be deleted.

**When to use:** Applied once over the full loaded job list; result stored in Zustand as a `Set<number>` of locked job IDs.

**Example:**
```typescript
// Source: CONTEXT.md lock heuristic; pure function for testability
export function computeLockedJobIds(jobs: GitLabJob[]): Set<number> {
  // Group by (ref, job_name) — use string key
  const groups = new Map<string, GitLabJob[]>();
  for (const job of jobs) {
    const key = `${job.ref}::${job.name}`;
    const group = groups.get(key) ?? [];
    group.push(job);
    groups.set(key, group);
  }

  const lockedIds = new Set<number>();
  for (const group of groups.values()) {
    const successJobs = group.filter((j) => j.status === 'success');
    if (successJobs.length === 0) continue;
    // Most recent = highest ID (jobs ordered desc by ID from API)
    const mostRecent = successJobs.reduce((a, b) => (a.id > b.id ? a : b));
    lockedIds.add(mostRecent.id);
  }
  return lockedIds;
}
```

### Pattern 4: Client-Side CSV Export

**What:** Build CSV string from selected job array; trigger download via Blob + object URL.

**Example:**
```typescript
export function exportArtifactsCSV(jobs: JobRow[], projectName: string): void {
  const header = 'Job ID,Job Name,Pipeline Ref,Status,Created Date,Artifact Count,Total Size (bytes),Total Size';
  const rows = jobs.map((j) =>
    [
      j.id,
      `"${j.name.replace(/"/g, '""')}"`,
      j.ref,
      j.status,
      j.created_at,
      j.artifactCount,
      j.totalSizeBytes,
      `"${formatBytes(j.totalSizeBytes)}"`,
    ].join(',')
  );
  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const date = new Date().toISOString().slice(0, 10);
  a.download = `${projectName}-artifacts-${date}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
```

### Pattern 5: Zustand Artifact Store Structure

Follows the established module-level timer / individual selector pattern from Phase 11.

```typescript
// frontend/src/stores/useArtifactStore.ts
interface ArtifactState {
  // Per-project cache: projectId -> loaded jobs
  projectCache: Map<number, GitLabJob[]>;
  // Currently active project
  activeProjectId: number | null;
  // Loading state for the active project
  isLoading: boolean;
  loadedCount: number;
  error: string | null;
  // Selection: Set of selected job IDs (non-locked)
  selectedJobIds: Set<number>;
  // Lock detection result: Set of locked job IDs
  lockedJobIds: Set<number>;
  // Active filter state
  filters: ArtifactFilters;
}

interface ArtifactActions {
  loadProject(projectId: number): Promise<void>;
  refreshProject(projectId: number): Promise<void>;
  setFilters(filters: Partial<ArtifactFilters>): void;
  resetFilters(): void;
  toggleJobSelection(jobId: number): void;
  selectAllMatching(filteredJobs: GitLabJob[]): void;
  clearSelection(): void;
}
```

### Anti-Patterns to Avoid

- **Object Zustand selectors:** Use `useArtifactStore((s) => s.isLoading)` not `useArtifactStore((s) => ({ isLoading: s.isLoading, ... }))` — Zustand v5 re-render issue (Phase 11 lesson).
- **Storing timers in Zustand state:** Keep any timers or AbortControllers in module-level refs (Phase 11 lesson).
- **Buffering all pages before streaming to frontend:** Send each page as a NDJSON line immediately — don't accumulate on backend before flushing.
- **Using `position: absolute` without a tall parent div:** `getTotalSize()` must set the parent div height for the virtualizer to scroll correctly.
- **Triggering CSV export before all jobs are loaded:** Disable Export button during loading phase.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Virtual scrolling | Custom windowing/offsetTop calculations | `@tanstack/react-virtual` | Handles resize, keyboard scroll, dynamic sizes, overscan; custom solutions break edge cases |
| CSV string escaping | Custom quote/escape logic | Built-in `String.replace(/"/g, '""')` per RFC 4180 | Commas and quotes in job names are common; hand-rolled escaping misses edge cases |
| Keyset pagination cursor | Custom Link header parsing | GitLab's `id_before` query param pattern | Link header parsing is brittle; id_before is stable per GitLab docs |

**Key insight:** Virtual scrolling bugs (scroll jumping, blank rows, missed resize events) are the most common source of rework in large list UIs. `@tanstack/react-virtual` has been production-tested at scale.

---

## Common Pitfalls

### Pitfall 1: GitLab keyset pagination — response header vs id_before parameter

**What goes wrong:** The GitLab Jobs API keyset pagination may return a `Link: <...>; rel="next"` header with an `id_after` or `id_before` cursor. Some implementations try to parse this header; if the format changes, pagination silently stops.

**Why it happens:** GitLab docs describe keyset pagination differently for different endpoints. For the Jobs API, `order_by=id&sort=desc` combined with `id_before=<last_id>` is the stable pattern.

**How to avoid:** Use `id_before=<last_id_in_current_page>` directly. When `jobs.length < per_page`, pagination is complete. Don't rely on header parsing.

**Warning signs:** Pagination stopping at exactly 100/200/300 items; missing jobs from older pages.

### Pitfall 2: Lock heuristic applied before all pages load

**What goes wrong:** If lock detection runs after each batch, a "most recent success" job in batch 1 may be superseded by a newer one in batch 3 (API returns newest-first, so batch 1 has the newest IDs). If detection is eagerly applied per batch, no jobs get incorrectly locked — but if applied on a partial sorted-descending list, the first qualifying job IS the most recent, so eager application is actually correct for newest-first ordering.

**Why it happens:** Confusion about whether API returns newest-first (desc) or oldest-first. GitLab Jobs API default is `sort=desc` (newest first by ID). So the first success job per (ref, job_name) encountered during streaming IS the locked one.

**How to avoid:** Recompute locked IDs by re-running `computeLockedJobIds` over the full accumulated job list after each batch. This is O(n) but safe. For real-time UX, the lock set becomes more accurate as more pages load — never less accurate.

**Warning signs:** Locked rows flickering or changing as more data loads.

### Pitfall 3: Virtual scroller height misconfiguration

**What goes wrong:** The scroll container height must be fixed (CSS `height: <px>` or `h-[<px>]`). If the container grows to fit content, `getTotalSize()` has no effect and all rows render.

**How to avoid:** Always set an explicit `height` on the scroll container element (`parentRef`). Account for the filter bar, header, and preview panel height when calculating available space.

**Warning signs:** Browser freezes when loading large projects; all rows visible simultaneously.

### Pitfall 4: ReadableStream line buffering

**What goes wrong:** `reader.read()` chunks don't align to NDJSON line boundaries. A single `value` chunk may contain a partial JSON line. If `JSON.parse` is called on each chunk directly, it throws on the partial line.

**Why it happens:** `TransferEncoding: chunked` sends data in network-sized chunks, not application-level line boundaries.

**How to avoid:** Maintain a string buffer. After each `read()`, append decoded chunk to buffer, split on `\n`, keep the last (incomplete) element in the buffer, process all complete lines.

**Warning signs:** `JSON.parse` errors in console for large projects; progress counter jumps but then errors out.

### Pitfall 5: Combobox populated from incomplete project list

**What goes wrong:** `storage.topProjects` in `useInstanceHealthStore` contains only the top 10 projects by artifact size. If the target project is not in the top 10, it won't appear in the dropdown.

**Why it happens:** The health store's `buildStorageSnapshot` slices `.slice(0, 10)`.

**How to avoid:** The combobox should search ALL projects from the health store's underlying data — but that full list isn't currently stored. For Phase 13, the combobox is seeded from the top-10 list (sufficient for the primary entry point — clicking a top project). A manual project ID input fallback (matching `AdminActionFormPage` pattern) handles the edge case.

**Warning signs:** Admins unable to explore small projects' artifacts.

---

## Code Examples

Verified patterns from official/project sources:

### GitLab Jobs API Response Shape (HIGH confidence — official docs)
```typescript
// Source: https://docs.gitlab.com/api/jobs/
interface GitLabJob {
  id: number;                    // Job ID (used as artifact ID proxy for Phase 14)
  name: string;                  // Job name (e.g., "build", "test-report")
  status: 'success' | 'failed' | 'canceled' | 'pending' | 'running' | 'skipped' | 'manual' | 'created';
  ref: string;                   // Branch or tag name
  created_at: string;            // ISO 8601 timestamp
  started_at: string | null;
  finished_at: string | null;
  stage: string;
  web_url: string;               // Link to GitLab job page
  artifacts_file: {              // Legacy single-artifact summary
    filename: string;
    size: number;                // bytes
  } | null;
  artifacts: Array<{             // All artifact files for this job
    file_type: 'archive' | 'metadata' | 'trace' | 'junit' | 'codequality' | 'sast' | 'other';
    size: number;                // bytes
    filename: string;
    file_format: string | null;
  }>;
  pipeline: {
    id: number;
    ref: string;
    sha: string;
    status: string;
  };
}
```

### Keyset Pagination for GitLab Jobs (HIGH confidence — official docs)
```typescript
// Source: https://docs.gitlab.com/api/jobs/
// Per-page max is 100. Continue while jobs.length === 100 using id_before.
// First page: no cursor. Subsequent pages: id_before=<last_job_id>
const path = cursor
  ? `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&id_before=${cursor}`
  : `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc`;

const jobs = await gitLabClient.get<GitLabJob[]>(path);
const isDone = jobs.length < 100;
const nextCursor = isDone ? null : String(jobs[jobs.length - 1].id);
```

### Filter Logic Pattern (pure function — testable)
```typescript
export function applyArtifactFilters(
  jobs: GitLabJob[],
  filters: ArtifactFilters
): GitLabJob[] {
  const now = Date.now();
  return jobs.filter((job) => {
    // Age filter
    if (filters.minAgeDays !== null) {
      const ageMs = now - new Date(job.created_at).getTime();
      const ageDays = ageMs / (1000 * 60 * 60 * 24);
      if (ageDays < filters.minAgeDays) return false;
    }
    // Size filter
    const totalSize = job.artifacts.reduce((s, a) => s + a.size, 0);
    if (filters.minSizeBytes !== null && totalSize < filters.minSizeBytes) return false;
    // Ref filter
    if (filters.ref !== null && job.ref !== filters.ref) return false;
    // Status filter
    if (filters.status !== null && job.status !== filters.status) return false;
    return true;
  });
}
```

### Cleanup Preview Panel Animation
```typescript
// Slide-up animation when selection goes 0 -> 1+; slide-down at 1 -> 0
// Using Tailwind CSS transition classes + conditional rendering
// Keep mounted to allow slide-down animation before unmount
<div
  className={`fixed bottom-[var(--health-bar-height)] inset-x-0 z-40 transition-transform duration-200 ease-out ${
    selectedCount > 0 ? 'translate-y-0' : 'translate-y-full'
  }`}
>
  {/* Panel content */}
</div>
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `react-window` (fixed-size-list) | `@tanstack/react-virtual` v3 | ~2022 | Better TypeScript, headless, dynamic sizes, active maintenance |
| Offset pagination (`page=1&per_page=100`) | Keyset pagination (`id_before=<cursor>`) | GitLab 14+ | Stable results, no duplicates when items added during pagination |
| CSV libraries (papaparse) | Native Blob + `URL.createObjectURL` | Always valid | No dependency for simple flat schemas |

**Deprecated/outdated:**
- GitLab offset pagination for large job lists: inconsistent results when new jobs are added during pagination; keyset is strongly recommended by GitLab docs.

---

## Open Questions

1. **GitLab jobs with no artifacts**
   - What we know: `GET /projects/:id/jobs` returns all jobs regardless of artifact status; jobs with no artifacts have `artifacts: []` and `artifacts_file: null`.
   - What's unclear: Should Phase 13 skip/hide jobs with no artifacts? The spec shows artifact-bearing jobs only, but the decision is under Claude's Discretion.
   - Recommendation: Filter out jobs where `artifacts.length === 0 && artifacts_file === null` on the backend before streaming; this reduces payload and keeps the UI focused.

2. **Total job count before pagination completes**
   - What we know: GitLab REST pagination `X-Total` header is not guaranteed on keyset pagination. GitLab docs note "The value of X-Total may not be accurate after the first page."
   - What's unclear: Can we show "X/1,247 jobs loaded" if total is unknown?
   - Recommendation: Use `X-Total` from the first page if available (it's returned on page 1 of keyset pagination), store as `totalEstimate` in Zustand; if unavailable, show "Scanning artifacts… 300 jobs loaded" without a denominator.

3. **Phase 14 interface contract**
   - What we know: CONTEXT.md specifies `Start Cleanup` button must pass `(projectId, projectName, artifactIds[])` to Phase 14. The `CleanupExecutor.start()` expects `artifactIds: number[]` where IDs are job IDs (not artifact GIDs — Phase 14 converts via `intToGid`).
   - What's unclear: Whether Phase 14 expects job IDs or the individual artifact IDs from `job.artifacts[].id`.
   - Recommendation: Pass job IDs from the selection set. Phase 14's cleanup executor already handles the GID conversion via `intToGid`. This matches the existing `CleanupStartBody` interface in `monitoring.ts`.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest ^3.2.4 |
| Frontend config | `frontend/vitest.config.ts` (jsdom environment) |
| Backend config | `backend/vitest.config.ts` (node environment) |
| Quick run command (frontend) | `cd frontend && npx vitest run src/components/artifact-explorer/ src/stores/useArtifactStore` |
| Quick run command (backend) | `cd backend && npm run test -- --reporter=verbose 2>&1 \| tail -20` |
| Full suite command | `cd frontend && npx vitest run && cd ../backend && npm run test` |

### Phase Requirements to Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| ARTF-01 | `computeLockedJobIds` correctly identifies locked jobs | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | Wave 0 |
| ARTF-02 | `applyArtifactFilters` applies age/size/ref/status filters correctly | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | Wave 0 |
| ARTF-03 | Lock detection: most recent success per (ref, name) group is locked; all others selectable | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | Wave 0 |
| ARTF-04 | Preview panel computed values: selectedBytes = sum of selected job sizes; predicted = total - selected | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | Wave 0 |
| ARTF-05 | `exportArtifactsCSV` produces correct header and per-row content including RFC 4180 quote escaping | unit | `cd frontend && npx vitest run src/components/artifact-explorer/artifact-helpers.test.ts` | Wave 0 |
| ARTF-06 | Virtual scrolling renders only visible rows — manual visual test | manual-only | n/a | n/a |
| Backend | Artifact endpoint returns 400 for invalid projectId; streams NDJSON with correct message types | unit | `cd backend && npm run test -- --reporter=verbose 2>&1 \| tail -20` | Wave 0 |

### Sampling Rate
- **Per task commit:** `cd frontend && npx vitest run src/components/artifact-explorer/`
- **Per wave merge:** `cd frontend && npx vitest run && cd ../backend && npm run test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `frontend/src/components/artifact-explorer/artifact-helpers.test.ts` — covers ARTF-01, ARTF-02, ARTF-03, ARTF-04, ARTF-05
- [ ] `frontend/src/components/artifact-explorer/artifact-helpers.ts` — pure helper functions (lock detection, filter, CSV)
- [ ] `backend/src/services/artifact-loader.test.ts` — covers backend keyset pagination logic

---

## Sources

### Primary (HIGH confidence)
- [GitLab Jobs API](https://docs.gitlab.com/api/jobs/) — response shape, keyset pagination, scope filters, artifact fields
- [@tanstack/react-virtual v3 React Docs](https://tanstack.com/virtual/v3/docs/framework/react/react-virtual) — `useVirtualizer` API, fixed-height pattern
- Project codebase: `backend/src/routes/admin/monitoring.ts` — established SSE hijack pattern and route structure
- Project codebase: `frontend/src/stores/useInstanceHealthStore.ts` — Zustand store patterns (module-level timers, individual selectors)
- Project codebase: `frontend/src/pages/admin/AdminActionFormPage.tsx` — hand-rolled combobox pattern (no radix dependency)

### Secondary (MEDIUM confidence)
- [TanStack Virtual Virtualizer API](https://tanstack.com/virtual/latest/docs/api/virtualizer) — `getTotalSize()`, `getVirtualItems()`, `estimateSize` options
- [shadcn/ui Combobox docs](https://ui.shadcn.com/docs/components/radix/combobox) — Combobox = Popover + Command; not applicable since radix packages not installed
- NDJSON streaming pattern verified against MDN ReadableStream docs and project SSE pattern

### Tertiary (LOW confidence)
- GitLab `X-Total` header behavior on keyset pagination (first page only, accuracy not guaranteed) — from search results, not official docs

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries are either already in the project or explicitly decided in CONTEXT.md
- Architecture: HIGH — patterns derived from existing codebase code (monitoring.ts SSE, health store patterns, AdminActionFormPage combobox)
- GitLab API shape: HIGH — official GitLab API docs verified
- Virtual scrolling: HIGH — official TanStack v3 docs
- Pitfalls: MEDIUM — most verified from project history and official docs; streaming buffer pitfall is well-established

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (GitLab API stable; TanStack stable)

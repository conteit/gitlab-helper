# Project Research Summary

**Project:** GitLab Helper
**Domain:** Self-managed GitLab admin PWA — Instance Monitoring & Artifact Cleanup (v1.4)
**Researched:** 2026-03-13
**Confidence:** HIGH

## Executive Summary

GitLab Helper v1.4 extends an established Fastify v5 + React 19 + SQLite PWA with instance-wide storage monitoring and bulk artifact cleanup capabilities. The feature set follows a well-defined "ambient monitoring → informed action → verified outcome" loop: a persistent Health Bar gives admins constant storage and Sidekiq awareness without disrupting workflow; the Storage Overview dashboard provides ranked triage data; the Artifact Explorer enables scoped, filtered selection; and the Cleanup Execution + Verification cycle handles batched deletion with honest async-lag communication. All of this is additive — the existing pipeline triggering system is untouched.

The recommended approach leans heavily on the existing architecture's constraints and strengths. All GitLab API calls (REST and GraphQL) continue to proxy through the Fastify backend so the admin token never reaches the browser. New client-side state management graduates from React Context to Zustand for the two stores that must outlive component mount cycles — the cleanup state machine spans 7 phases and must persist across navigation. Cleanup history is stored in IndexedDB (local-first, PWA-consistent) rather than SQLite to avoid schema migrations and server storage growth. Five new frontend npm packages cover the new capabilities: `recharts`, `@tanstack/react-virtual`, `zustand`, `idb`, and `graphql-request` (backend only).

The most significant risks are resource exhaustion through uncontrolled polling (a pattern that caused two prior production incidents at v1.2.1 and v1.3.1), silent partial failures in the GraphQL bulk-delete mutation (errors live in the response body, not the HTTP status), and incorrect communication of GitLab's ~90-minute statistics staleness leading admins to believe cleanup failed. Each risk has a known mitigation. The project has strong precedent for getting resource management right; the new polling infrastructure must follow the same centralised lifecycle pattern as the existing `startPipelinePoller`.

---

## Key Findings

### Recommended Stack

The v1.4 milestone adds five frontend packages and one backend package to the existing validated stack. The base stack (Fastify v5, React 19, SQLite/WAL, Drizzle ORM, Tailwind CSS v4, shadcn/ui, Docker Compose, nginx, SSE, session auth, Vite, vite-plugin-pwa) is unchanged.

**New dependencies for v1.4:**
- `recharts` 3.8.0 (frontend): Donut chart and horizontal bar chart via shadcn/ui's Chart component wrapper — the only charting library with first-class shadcn/ui integration; v3 confirmed React 19 compatible.
- `@tanstack/react-virtual` 3.13.22 (frontend): Headless virtual scrolling for the artifact table — chosen over react-virtuoso for full markup control and clean shadcn/ui Table integration. Pass `useFlushSync: false` in React 19.
- `zustand` 5.0.11 (frontend): State management for `instanceHealthStore` and `cleanupStore` — necessary because both stores must survive navigation (cleanup state machine, cached scan results). Built on `useSyncExternalStore`; concurrent-rendering safe.
- `idb` 8.0.3 (frontend): 1.19kB IndexedDB promise wrapper for cleanup history — standard thin wrapper by the original IndexedDB spec contributor.
- `graphql-request` 7.4.0 (backend): Minimal GraphQL HTTP client for the Fastify service layer proxying `bulkDestroyJobArtifacts` mutations to GitLab. Lives in the backend only — the token never reaches the frontend.

CSV export, rate-limit backoff, and paginated storage scanning need no new packages. Custom utilities covering these use cases are under 50 lines each.

### Expected Features

**Must have (table stakes) — v1.4.0:**
- Instance-wide storage breakdown — derived from paginated `GET /api/v4/projects?statistics=true` (the application/statistics endpoint returns only user/project counts, not storage totals).
- Top projects by artifact size — ranked list drives triage; rendered as a clickable horizontal bar chart.
- Sidekiq health status — ambient operational awareness via `GET /api/v4/sidekiq/compound_metrics`; lightweight enough for 30s polling.
- Per-project artifact list with age/size/type filtering — full GraphQL paginated scan, client-side filtering after load.
- Selection + cleanup preview (size before/after) — non-negotiable safety gate before any destructive action.
- Bulk deletion with progress tracking — `bulkDestroyJobArtifacts` in batches of 20 (GitLab hard limit); live log per batch.
- Abort capability — graceful batch stop; already-processed batches are permanent.
- Pre-deletion confirmation modal — count + size summary with CSV export nudge.
- Locked artifact indicators — heuristic exclusion of most recent successful job per (ref, job-name); runtime errors classified as "skipped (locked)" not "error."
- Post-deletion verification with staleness communication — 60s polling with explicit "~90 min refresh cycle" messaging from first poll.
- Cleanup history audit log — IndexedDB with reverse-chronological list, status badges, expandable detail.

**Should have (differentiators) — v1.4.x after validation:**
- Persistent ambient Health Bar (collapsed state) — persistent strip across all routes showing storage gauge, Sidekiq summary, cleanup quick-action.
- Health Bar active cleanup phase display — progress ring during EXECUTING phase; requires Zustand shared across layout and cleanup views.
- Stacked storage gauge by type — breakdown visible in gauge fill (segment colors per type; green/amber/red overall).
- CSV export before deletion — client-side Blob generation; critical for regulated environments.
- "Select all matching filter" — selects all in-memory items matching current filter, not just visible page.
- Configurable batch delay and verification timeout — defaults cover most instances.
- Health Bar expanded state — storage breakdown, top-3 projects, Sidekiq queue detail.

**Defer (v2+):**
- Group-level storage scoping — only needed for 1000+ project instances where a full scan is cost-prohibitive.
- Container registry cleanup — different API model, separate concern, significantly more complexity.
- LFS object cleanup — separate semantics, distinct from job artifacts.
- Scheduled automatic cleanup — unattended destructive operations on a PWA create serious liability; GitLab's built-in artifact expiry policies are the correct solution.

### Architecture Approach

The v1.4 delta is additive: new routes registered under the existing `adminRoutes` plugin at `/api/admin/monitoring/`, a new `graphql()` method on the existing `GitLabClient`, three new admin routes in the React router, a `features/` directory structure separating `instance-health` and `storage-admin` modules, two Zustand stores, and IndexedDB for history persistence. The existing SSE pipeline poller, SQLite schema, auth middleware, Docker Compose setup, and all current admin pages are unchanged. The HealthBar is inserted in `AppLayout` between `<main>` and `<AppFooter>` — it renders outside the router `<Outlet>` so it persists unconditionally across all routes.

**Major components:**
1. `monitoringRoutes` (backend Fastify plugin) — proxy for all new GitLab REST and GraphQL calls; enforces `requireAdmin`; registered at `/api/admin/monitoring/`.
2. `instanceHealthStore` (Zustand) — storage scan results, Sidekiq health, polling state with centralised start/stop lifecycle; shared between HealthBar and StorageOverview.
3. `cleanupStore` (Zustand) — 7-phase cleanup state machine (idle → selecting → confirming → executing → verifying → complete → aborted); shared between ArtifactExplorer, CleanupExecution, CleanupVerification, and HealthBar.
4. `HealthBar` (React component in AppLayout) — persistent monitoring strip; subscribes to both stores.
5. `useArtifactExplorer` hook — GraphQL paginated job/artifact listing; client-side filtering; locked-artifact heuristic.
6. `useCleanupExecutor` hook — batched `bulkDestroyJobArtifacts` with 20-ID limit, rate-limit backoff, abort signal, progress callbacks.
7. `cleanupHistoryDb` (idb wrapper) — append-only IndexedDB store with 500-record cap, quota error handling, and Safari private-mode fallback.

**Key patterns:**
- All GitLab calls proxy through the Fastify backend (token never in browser).
- All polling timers centralised in Zustand store with explicit `start()`/`stop()` lifecycle — mirrors `startPipelinePoller` pattern.
- GraphQL responses always return HTTP 200; errors live in the body — use a dedicated `GitLabGraphQLClient`, never the REST client.
- Client-side filtering on in-memory data (full artifact list cached after GraphQL scan).
- Cleanup history is local-first in IndexedDB, not in SQLite.

### Critical Pitfalls

1. **Multiple polling timers without centralised lifecycle (F1)** — The codebase has two prior resource-exhaustion incidents from unmanaged connections/timers (v1.2.1, v1.3.1). All polling (storage scan every 5 min, Sidekiq every 30s, verification every 60s) must be owned by a single `InstanceHealthStore` with a coordinated tick counter and `destroy()` method registered in AppLayout's `useEffect` cleanup. Never add standalone `setInterval` calls outside the poller module.

2. **GraphQL bulk-delete partial success not surfaced (F3)** — `bulkDestroyJobArtifacts` always returns HTTP 200; errors are in `response.errors` and the mutation's own `errors` field. A developer checking only HTTP status will silently report zero deletions. Additionally, artifact IDs must be converted to Global ID format (`gid://gitlab/Ci::JobArtifact/123`) — integer IDs return errors for every artifact in a batch. Build and unit-test `GitLabGraphQLClient` and `intToGid()` before writing the batch executor.

3. **Statistics staleness misrepresented as real-time (F2)** — GitLab updates `job_artifacts_size` asynchronously every ~90 minutes. There is no public API to trigger on-demand recalculation. The verification UI must prominently distinguish "deletion confirmed" (from `destroyedIds` in the mutation response) from "storage statistics updated" (the slow-converging metric). Show confirmed deletion as a stable green state immediately; statistics polling is secondary and labelled with the ~90-minute caveat from the first poll.

4. **Locked artifacts conflated with errors (F4)** — The locked-artifact heuristic is correct but imperfect. Runtime mutation errors for locked artifacts must be classified as "skipped (locked)" and tracked separately from unexpected errors (`requested / confirmed / skipped_locked / errored`). Never let the error counter grow proportionally with the number of refs in a project.

5. **Storage scan shares rate-limit budget with pipeline poller (F5)** — Both use the same admin token (2000 req/10 min default). Use keyset pagination for the project scan (stable under concurrent inserts), enforce 200ms minimum inter-request delay, and suspend the storage scan during cleanup execution (cleanup generates ~120 GraphQL requests/minute).

---

## Implications for Roadmap

Based on research, suggested phase structure:

### Phase 1: Backend API Proxy and GraphQL Foundation

**Rationale:** All subsequent features are blocked on backend proxy routes and the GraphQL client. The GraphQL client must be built and tested before any cleanup feature touches it — Pitfalls F3 and F4 must be locked down at this layer. Access control (F9) must be in place before any endpoint is tested with real credentials. Getting auth wrong here cannot be retrofitted.

**Delivers:** `monitoringRoutes` Fastify plugin at `/api/admin/monitoring/`; `GitLabClient.graphql()` method; typed REST wrappers (`gitlabAdminApi.ts`); `GitLabGraphQLClient` with body-level error handling; `intToGid()` utility with unit tests; `requireAdmin` on all new routes; audit log entry on cleanup initiation.

**Avoids:** F3 (GraphQL partial success), F4 (locked artifact error classification), F9 (route auth bypass — non-admin session returns 403).

**Research flag:** Skip research-phase — auth and proxy patterns are established in the existing codebase. Backend proxy routes are straightforward pass-throughs.

---

### Phase 2: Zustand State Stores and Polling Infrastructure

**Rationale:** The two Zustand stores and the centralised polling lifecycle must exist before any UI component creates a timer. This is the direct lesson from v1.2.1 and v1.3.1. Build the store contracts and unit-test `start()`/`stop()` lifecycle in isolation before any component wires to them. The suspension protocol (pause storage scan during cleanup execution) must be designed here, not retrofitted in Phase 6.

**Delivers:** `instanceHealthStore` with start/stop/destroy and overlap guard; `cleanupStore` with 7-phase state machine and `persist` middleware to sessionStorage; `useStorageScan` hook (keyset pagination, 200ms inter-request delay, partial-scan indicator on 429); `useSidekiqPolling` hook; storage scan suspension protocol during cleanup execution.

**Uses:** `zustand` 5.0.11 with `persist` middleware.

**Avoids:** F1 (ghost polling timers), F5 (rate limit exhaustion from concurrent scan + cleanup), F8 (Health Bar polling during cleanup execution).

**Research flag:** Skip research-phase — Zustand store design is well-documented. The overlap guard and suspension protocol follow the existing `startPipelinePoller` pattern.

---

### Phase 3: Instance Health Bar

**Rationale:** Once the stores and polling infrastructure exist (Phase 2), the Health Bar is primarily a rendering concern. It must be inserted in AppLayout before any admin monitoring views are built so layout integration is validated at the layout level early. The timer cleanup test also runs here.

**Delivers:** `HealthBar` component in `AppLayout` (collapsed state); storage pressure gauge; Sidekiq status dot; cleanup quick-action button; AppLayout integration (below `<main>`, above `<AppFooter>`); Admin nav item for "Storage & Cleanup."

**Uses:** `instanceHealthStore`, `cleanupStore`.

**Avoids:** F1 (AppLayout unmount clears timers — verified here), F8 (storage scan suspends when `cleanupStore.phase === 'executing'`).

**Research flag:** Skip research-phase — component structure is specified in the architecture doc; layout integration is a low-risk additive change.

---

### Phase 4: Storage Overview Dashboard

**Rationale:** With polling infrastructure and Health Bar in place, the Storage Overview is a read from the cached store. The chart components are the primary new rendering work. This validates the full monitoring side of the "ambient monitoring → informed action" loop before tackling cleanup.

**Delivers:** `StorageOverviewPage` and `StorageOverview` component; donut chart (storage by type) and horizontal bar chart (top 10 projects, clickable); Sidekiq status card; recent cleanups summary; route `/admin/storage`; shadcn/ui Chart component (`npx shadcn add chart`).

**Uses:** `recharts` 3.8.0 via shadcn/ui Chart wrapper; `instanceHealthStore` cached scan results.

**Avoids:** F5 (Overview reuses cached data from Phase 2's rate-limited scanner — no new scan triggered).

**Research flag:** Skip research-phase — recharts + shadcn/ui chart integration is officially documented and confirmed.

---

### Phase 5: Artifact Explorer

**Rationale:** The Artifact Explorer is the most complex UI component. It requires the GraphQL client (Phase 1), virtual scrolling, client-side filtering, locked-artifact heuristic, and the cleanup store state machine (Phase 2). Build it after all dependencies are stable to avoid rework.

**Delivers:** `ArtifactExplorer` and `ArtifactTable` components; project selector; virtual-scrolled artifact table with checkboxes, lock indicators, size/age/ref/type columns; filter panel; "Select all matching" with live size counter; `CleanupPreview` panel; `useArtifactExplorer` hook; locked-artifact heuristic (exclude most recent successful job per ref/job-name); CSV export (Blob + URL.createObjectURL, no new package); route `/admin/storage/explorer`.

**Uses:** `@tanstack/react-virtual` 3.13.22 (with `useFlushSync: false`); `gitlabGraphql.ts` client; `cleanupStore`.

**Avoids:** F4 (locked artifacts greyed out and not selectable), F7 (virtualizer reset on filter change; stable artifact IDs as React keys, not array indices; `useMemo` for filtered array).

**Research flag:** Consider `/gsd:research-phase` for the `useArtifactExplorer` hook design. The virtual scrolling + filter state reset interaction (F7) and locked-artifact heuristic edge cases are genuinely tricky. The hook drives both the Explorer and the Execution phase — getting its interface wrong causes cascading rework.

---

### Phase 6: Cleanup Execution and Verification

**Rationale:** Cleanup execution depends on a complete Artifact Explorer (Phase 5) for selection input, the GraphQL client (Phase 1) for mutations, and the cleanup store (Phase 2) for the state machine. Verification logic must be colocated with execution design — async-staleness communication (F2) must be designed here, not deferred to polish.

**Delivers:** `CleanupConfirmModal` with size summary, irreversibility warning, CSV export nudge; `CleanupExecution` with progress bar, batch counter, live log, abort button; `useCleanupExecutor` hook (20-batch limit, 500ms inter-batch delay, exponential backoff on 429 respecting `Retry-After`, abort signal, four-bucket tracking: requested/confirmed/skipped_locked/errored); `CleanupVerification` with before/expected/actual display, explicit "~90 min refresh" messaging from first poll, "deletion confirmed" as stable green state; `useVerificationPoller` hook (60s interval, auto-stop on 5% convergence threshold or 2 stable polls, hard 15-minute ceiling); Health Bar progress ring during EXECUTING phase.

**Uses:** `cleanupStore` state machine; `gitlabGraphql.ts` for `bulkDestroyJobArtifacts`; custom `withBackoff` utility (inline, no new package).

**Avoids:** F2 (statistics staleness communication — stable green "deleted" state + explicit async caveat from poll 1), F3 (GraphQL error classification — four-bucket tracking), F8 (storage scan suspended during EXECUTING).

**Research flag:** Validate the `bulkDestroyJobArtifacts` error string for locked artifacts against a real GitLab instance before finalising the error classifier. Research flags this at MEDIUM confidence.

---

### Phase 7: Cleanup History (IndexedDB)

**Rationale:** History is written by cleanup execution (Phase 6) but the history view and IndexedDB infrastructure can be validated independently. IndexedDB error handling (F6) must be built from the start — retrofitting defensive error handling around IDB writes is easy to forget.

**Delivers:** `cleanupHistoryDb.ts` (idb wrapper: `openDB`, `addRecord` with max 500-record enforcement, `listRecords` reverse-chronological, `deleteRecord`, `QuotaExceededError` eviction on write failure); `CleanupHistory` component with status badges and expandable detail; `CleanupHistoryPage` at `/admin/storage/history`; Safari private-mode graceful notice; export cleanup report (client-side CSV).

**Uses:** `idb` 8.0.3.

**Avoids:** F6 (SecurityError on IDB open in Safari private mode, QuotaExceededError on write, 7-day Safari eviction notice displayed).

**Research flag:** Skip research-phase — idb patterns are standard. Main risk is forgetting defensive error handling; build it from day one.

---

### Phase Ordering Rationale

- **Backend proxy first (Phase 1):** All features are blocked on the backend routes and GraphQL client. Access control cannot be retrofitted after features exist.
- **Stores + polling second (Phase 2):** Two prior production incidents show unmanaged timers are the highest-likelihood failure mode. Centralise and test the lifecycle before any component creates a timer.
- **Health Bar before dashboard (Phase 3 before 4):** The Health Bar integration in AppLayout is a structural layout change affecting all pages. Validate it in place before adding admin section pages.
- **Explorer before Execution (Phase 5 before 6):** Execution depends on the Explorer's selection output and the locked-artifact heuristic. Build in dependency order.
- **History last (Phase 7):** History is written by Execution but the view and IDB infrastructure are independent. Placing it last reduces risk of mid-execution schema changes.

### Research Flags

Phases needing deeper research during planning:
- **Phase 5 (Artifact Explorer):** The virtual scrolling + filter state reset interaction (Pitfall F7) and locked-artifact heuristic edge cases are genuinely tricky. Consider `/gsd:research-phase` before implementation begins on `useArtifactExplorer`.
- **Phase 6 (Cleanup Execution):** The `bulkDestroyJobArtifacts` error response format and locked-artifact error strings should be validated against a real GitLab instance before the batch executor is finalised. Research flags MEDIUM confidence on error string classification.

Phases with standard patterns (skip research-phase):
- **Phase 1 (Backend proxy):** Follows existing `GitLabClient` and `adminRoutes` plugin patterns exactly.
- **Phase 2 (Zustand stores):** Well-documented Zustand patterns; follows `startPipelinePoller` lifecycle model.
- **Phase 3 (Health Bar):** Additive layout change with clear spec.
- **Phase 4 (Storage Overview):** recharts + shadcn/ui chart is officially documented.
- **Phase 7 (Cleanup History):** idb patterns are standard; main risk is forgetting error handling.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All 5 new packages have verified versions, React 19 compatibility confirmed, shadcn/ui integration official. `graphql-request` rated MEDIUM by researcher but is the established standard for server-side minimal GraphQL. |
| Features | HIGH | Feature set fully specified in `gitlab-monitoring-spec.md`. GitLab REST and GraphQL APIs are stable and well-documented. Complexity assessments grounded in direct codebase inspection. |
| Architecture | HIGH | Based on direct codebase inspection (specific files, specific plugin patterns). All integration points are concrete. No speculative design. |
| Pitfalls | HIGH | 9 critical pitfalls grounded in: prior production incidents in this codebase, official GitLab API docs, OWASP, and MDN storage eviction specs. |

**Overall confidence: HIGH**

### Gaps to Address

- **Locked artifact error string classification:** GitLab's exact error string for a locked artifact deletion attempt should be validated against a real self-managed GitLab instance during Phase 6 implementation. The classification logic must be testable and adjustable without a code deploy (e.g., configurable string patterns).
- **Storage statistics staleness timing:** The ~90-minute refresh cycle is documented in GitLab issues but is not guaranteed to be consistent across all self-managed versions. The verification UI should display "last polled at [time]" rather than a fixed estimate so admins can observe the actual behaviour on their instance.
- **Rate limit headroom on the shared admin token:** The 2000 req/10-min default may be lowered on some self-managed instances. The storage scanner's inter-request delay (200ms) and cleanup batch delay (500ms) are conservative defaults; expose them in the Phase 7 settings panel so admins can tune them.

---

## Sources

### Primary (HIGH confidence)
- `gitlab-monitoring-spec.md` — primary requirements source for all v1.4 features
- `.planning/PROJECT.md` — existing feature inventory and constraints
- `.planning/debug/docker-cpu-exhaustion.md` — internal post-mortem; primary reference for resource exhaustion patterns
- GitLab Projects API: https://docs.gitlab.com/api/projects/ — `statistics=true`, `job_artifacts_size`
- GitLab Sidekiq Metrics API: https://docs.gitlab.com/api/sidekiq_metrics/ — `compound_metrics` endpoint
- GitLab Job Artifacts administration: https://docs.gitlab.com/administration/cicd/job_artifacts/
- GitLab GraphQL API limits: https://docs.gitlab.com/api/graphql/ — always returns HTTP 200; errors in body
- GitLab Automate storage management: https://docs.gitlab.com/user/storage_management_automation/
- shadcn/ui Chart docs: https://ui.shadcn.com/docs/components/components/chart
- shadcn/ui recharts v3 PR #8486: https://github.com/shadcn-ui/ui/pull/8486
- @tanstack/react-virtual npm: https://www.npmjs.com/package/@tanstack/react-virtual (3.13.22)
- zustand GitHub releases: https://github.com/pmndrs/zustand/releases (5.0.11)
- idb npm + GitHub: https://www.npmjs.com/package/idb (8.0.3)
- MDN Storage quotas and eviction: https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- OWASP API Security Top 10 2023 — A05 Broken Function Level Authorization
- GitLab Projects API rate limits: https://docs.gitlab.com/administration/settings/rate_limit_on_projects_api/

### Secondary (MEDIUM confidence)
- GitLab issue #17464: Statistics not updated after artifact deletion — no public API to force recalculate
- GitLab issue #386478: How to recalculate project statistics build artifacts size — Rails console only
- GitLab MR !72406: locked column on ci_job_artifacts — internal; not exposed via public API
- GitLab forum: Cannot delete artifacts (CE) — locked artifact error string classification
- blog issue #1005: Bulk delete GitLab artifacts using GraphQL — 20-item batch limit, Global ID format required
- recharts React 19 compatibility: GitHub issue #4558
- TanStack Virtual React 19: GitHub issue #743
- TanStack Virtual dynamic height stutter: GitHub issues #659, #832

---

*Research completed: 2026-03-13*
*Ready for roadmap: yes*

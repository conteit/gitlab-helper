# Roadmap: GitLab Helper

## Milestones

- ✅ **v1.0 MVP** — Phases 1-5 (shipped 2026-03-02)
- ✅ **v1.1 Hardening** — Phases 6-9 (shipped 2026-03-02)
- 🚧 **v1.4 GitLab Instance Monitoring & Artifact Cleanup** — Phases 10-15 (in progress)

## Phases

<details>
<summary>✅ v1.0 MVP (Phases 1-5) — SHIPPED 2026-03-02</summary>

- [x] Phase 1: Foundation (3/3 plans) — completed 2026-03-01
- [x] Phase 2: Auth and User Lifecycle (5/5 plans) — completed 2026-03-01
- [x] Phase 3: Pipeline Proxy and Admin (6/6 plans) — completed 2026-03-01
- [x] Phase 4: Dashboard and Real-Time (4/4 plans) — completed 2026-03-01
- [x] Phase 5: Gap Closure (3/3 plans) — completed 2026-03-02

</details>

<details>
<summary>✅ v1.1 Hardening (Phases 6-9) — SHIPPED 2026-03-02</summary>

- [x] Phase 6: Admin Permission Bypass (2/2 plans) — completed 2026-03-02
- [x] Phase 7: Version Display (2/2 plans) — completed 2026-03-02
- [x] Phase 8: Production Deployment ZIP (1/1 plan) — completed 2026-03-02
- [x] Phase 9: v1.1 Polish (1/1 plan) — completed 2026-03-02

</details>

### v1.4 GitLab Instance Monitoring & Artifact Cleanup (In Progress)

**Milestone Goal:** Add ambient GitLab instance health monitoring and managed artifact cleanup workflows, enabling admins to monitor storage pressure and Sidekiq load, explore artifacts per project, and execute bulk cleanups with full lifecycle tracking.

- [x] **Phase 10: Backend Proxy & API Foundation** — Fastify monitoring routes, GraphQL client, and SSE/concurrency contracts (completed 2026-03-13)
- [x] **Phase 11: State Stores & Health Bar** — Zustand stores with centralised polling lifecycle and persistent ambient Health Bar (completed 2026-03-13)
- [x] **Phase 12: Storage Overview Dashboard** — Storage breakdown charts, top-projects ranking, and Sidekiq status panel (completed 2026-03-14)
- [x] **Phase 13: Artifact Explorer** — Per-project virtual-scrolled artifact table with filtering, selection, preview, and CSV export (completed 2026-03-14)
- [x] **Phase 14: Cleanup Execution & Verification** — Batched GraphQL deletion with SSE progress, abort, and post-deletion verification (completed 2026-03-14)
- [x] **Phase 15: Cleanup History** — IndexedDB-backed audit log with status badges and Safari private-mode fallback (completed 2026-03-14)

## Phase Details

### Phase 10: Backend Proxy & API Foundation
**Goal**: All GitLab monitoring API calls are proxied securely through the backend with proper auth enforcement, the GraphQL client handles the 200-OK error model correctly, and the SSE/concurrency contracts for cleanup are in place
**Depends on**: Nothing (first v1.4 phase — additive to existing backend)
**Requirements**: API-01, API-02, API-03, API-04
**Success Criteria** (what must be TRUE):
  1. Requests to `/api/admin/monitoring/*` from a non-admin session receive 403; no GitLab credential leaks to the browser in any response
  2. The GraphQL proxy endpoint correctly surfaces body-level errors (GitLab's HTTP 200 error model) as structured error responses — a batch containing an invalid artifact ID does not silently succeed
  3. `intToGid()` converts an integer artifact ID to `gid://gitlab/Ci::JobArtifact/<n>` format and is covered by unit tests
  4. Initiating a second cleanup while one is already active returns a 409 with a clear error message
  5. SSE cleanup progress stream reuses existing SSE infrastructure and delivers batch progress events to the browser
**Plans:** 3/3 plans complete
Plans:
- [ ] 10-01-PLAN.md — GraphQL client extension + GID helpers (TDD)
- [ ] 10-02-PLAN.md — Service classes + monitoring routes + server wiring
- [ ] 10-03-PLAN.md — CleanupExecutor with SSE broadcast + cleanup routes

### Phase 11: State Stores & Health Bar
**Goal**: Admins see a persistent Health Bar above the footer on every page showing live storage pressure and Sidekiq status, with all polling timers owned by a centralised lifecycle that cleans up on unmount
**Depends on**: Phase 10
**Requirements**: HBAR-01, HBAR-02, HBAR-03, HBAR-04, HBAR-05, HBAR-06
**Success Criteria** (what must be TRUE):
  1. The Health Bar is visible on every page (dashboard, admin, and monitoring routes) showing a color-coded storage gauge (green/amber/red) and a Sidekiq status dot
  2. Storage data refreshes in the background every 5 minutes; the "last scanned" timestamp updates and a manual refresh button triggers an immediate scan
  3. Sidekiq data polls every 30 seconds; the status dot changes color in real time when Sidekiq health changes
  4. Expanding the Health Bar reveals storage breakdown by type, top 3 projects by artifact size, Sidekiq queue detail, and any active cleanup operation
  5. Navigating between pages does not spawn duplicate polling timers; DevTools shows a single interval for storage and a single interval for Sidekiq at all times
**Plans:** 4/4 plans complete
Plans:
- [x] 11-01-PLAN.md — Zustand store + pure helper functions with TDD tests
- [x] 11-02-PLAN.md — Health Bar UI components + AppLayout wiring
- [x] 11-03-PLAN.md — Gap closure: fix Sidekiq interface shape + storage gauge absolute display
- [x] 11-04-PLAN.md — Gap closure: fix refresh cooldown, relative time, expand toggle, footer overlap

### Phase 12: Storage Overview Dashboard
**Goal**: Admins can navigate to the Storage & Cleanup section and see a complete storage health overview with charts and Sidekiq status that reads from cached scan data without triggering a new API scan
**Depends on**: Phase 11
**Requirements**: STOR-01, STOR-02, STOR-03, STOR-04, STOR-05
**Success Criteria** (what must be TRUE):
  1. The Storage Overview page renders a donut chart breaking down storage by type (artifacts, repositories, LFS, packages, container registry)
  2. A horizontal bar chart lists the top 10 projects by artifact size; clicking a bar navigates to the Artifact Explorer pre-filtered to that project
  3. When a storage limit is configured on the GitLab instance, the page shows a budget utilization indicator (used vs configured limit)
  4. The Sidekiq status panel shows worker count, queue backlog, and latency pulled from the same polling store as the Health Bar
  5. Recent cleanup operations are summarised with links to full history
**Plans:** 4/4 plans complete
Plans:
- [ ] 12-01-PLAN.md — Backend config endpoint + helper expansion + shared constants
- [ ] 12-02-PLAN.md — StorageDonut component + AdminMonitoringPage + route/nav wiring
- [ ] 12-03-PLAN.md — TopProjectsBar + SidekiqPanel + CleanupSummary
- [ ] 12-04-PLAN.md — Gap closure: donut cross-highlight, horizontal bar fix, grid layout rearrangement

### Phase 13: Artifact Explorer
**Goal**: Admins can select any project, browse its full artifact list with filtering and virtual scrolling, select artifacts for removal with locked ones excluded, preview the space impact, and export the selection as CSV
**Depends on**: Phase 10, Phase 11
**Requirements**: ARTF-01, ARTF-02, ARTF-03, ARTF-04, ARTF-05, ARTF-06
**Success Criteria** (what must be TRUE):
  1. Selecting a project loads all its artifacts via REST pagination; total count and total size are displayed above the table
  2. Filtering by age, size, type, branch/ref, or status updates the visible list instantly; a reset button restores the unfiltered view
  3. Locked artifacts (most recent successful job per ref/job-name) are visually greyed out, show a lock indicator, and cannot be selected; all other artifacts are individually selectable or bulk-selectable via "select all matching filter"
  4. The cleanup preview panel updates live as selections change, showing current size, size of selection, and predicted size after deletion
  5. Clicking "Export CSV" downloads a file containing job ID, artifact name, size, created date, and pipeline ref for every selected artifact
  6. A project with thousands of jobs scrolls smoothly without frame drops (virtual scrolling active)
**Plans:** 4/4 plans complete
Plans:
- [ ] 13-01-PLAN.md — Types + pure helpers (lock detection, filters, CSV, preview) with TDD
- [ ] 13-02-PLAN.md — Backend ArtifactLoader service + NDJSON streaming endpoint
- [ ] 13-03-PLAN.md — Zustand store + ArtifactExplorerPage + virtual-scrolled table + route wiring
- [ ] 13-04-PLAN.md — Filter bar + cleanup preview panel + CSV export + stub cleanup modal

### Phase 14: Cleanup Execution & Verification
**Goal**: Admins can execute a bulk cleanup with a pre-flight confirmation, watch real-time batch progress via SSE, abort mid-run, and then see an honest post-deletion verification view that distinguishes confirmed deletions from the slow-converging GitLab storage statistics
**Depends on**: Phase 10, Phase 11, Phase 13
**Requirements**: CLEN-01, CLEN-02, CLEN-03, CLEN-04, CLEN-05, VRFY-01, VRFY-02, VRFY-03
**Success Criteria** (what must be TRUE):
  1. A confirmation modal shows artifact count, total space to reclaim, and an irreversibility warning before any deletion begins; a "Export CSV first" nudge is visible
  2. During execution the UI shows batch counter, processed/confirmed/skipped/errored counts, elapsed time, and estimated remaining time updated in real time via SSE
  3. Clicking "Abort" stops submission of remaining batches immediately; already-processed batches are not rolled back and the final counts reflect what was actually deleted
  4. On a 429 response the executor pauses with exponential backoff, shows a "rate limited — retrying" message, and resumes automatically; individual artifact errors do not abort the entire run
  5. After execution completes, the verification view shows before/expected/actual storage sizes polling every 60 seconds, with a prominently displayed "GitLab statistics update asynchronously (~90 min)" notice from the first poll; confirmed deletion count is shown as a stable green state regardless of statistics lag
**Plans:** 3/3 plans complete
Plans:
- [ ] 14-01-PLAN.md — Artifact ID data model + useCleanupStore + ConfirmationModal + CleanupPreviewPanel rewire
- [ ] 14-02-PLAN.md — CleanupProgressCard + ArtifactExplorerPage conditional rendering
- [ ] 14-03-PLAN.md — CleanupResultView (verification) + HealthBar progress pill + final page wiring

### Phase 15: Cleanup History
**Goal**: Admins can review a persistent reverse-chronological log of all cleanup operations across sessions, with enough detail to reconstruct what was deleted and whether storage reclaimed as expected, and the log works even in Safari private mode
**Depends on**: Phase 14
**Requirements**: HIST-01, HIST-02, HIST-03
**Success Criteria** (what must be TRUE):
  1. The Cleanup History page lists all past cleanup operations in reverse-chronological order, each with a status badge (verified / partial / unverified)
  2. Each entry displays timestamp, project, artifact counts (requested/confirmed/skipped/failed), storage sizes (before/expected/actual), duration, and verification status
  3. History entries persist across browser sessions and page reloads (IndexedDB); opening the app in a new tab still shows previous cleanups
  4. In Safari private mode the history section shows a graceful notice explaining persistence is unavailable rather than crashing or silently losing data
**Plans:** 3/3 plans complete
Plans:
- [ ] 15-01-PLAN.md — Types + IndexedDB module + pure helpers with TDD tests
- [ ] 15-02-PLAN.md — History tab UI: cards, badges, tab navigation, empty state, export, clear
- [ ] 15-03-PLAN.md — Store write-through + entry point links + CleanupSummary removal + UAT

## Progress

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Foundation | v1.0 | 3/3 | Complete | 2026-03-01 |
| 2. Auth and User Lifecycle | v1.0 | 5/5 | Complete | 2026-03-01 |
| 3. Pipeline Proxy and Admin | v1.0 | 6/6 | Complete | 2026-03-01 |
| 4. Dashboard and Real-Time | v1.0 | 4/4 | Complete | 2026-03-01 |
| 5. Gap Closure | v1.0 | 3/3 | Complete | 2026-03-02 |
| 6. Admin Permission Bypass | v1.1 | 2/2 | Complete | 2026-03-02 |
| 7. Version Display | v1.1 | 2/2 | Complete | 2026-03-02 |
| 8. Production Deployment ZIP | v1.1 | 1/1 | Complete | 2026-03-02 |
| 9. v1.1 Polish | v1.1 | 1/1 | Complete | 2026-03-02 |
| 10. Backend Proxy & API Foundation | v1.4 | 3/3 | Complete | 2026-03-13 |
| 11. State Stores & Health Bar | v1.4 | 4/4 | Complete | 2026-03-13 |
| 12. Storage Overview Dashboard | v1.4 | 4/4 | Complete | 2026-03-14 |
| 13. Artifact Explorer | v1.4 | 4/4 | Complete | 2026-03-14 |
| 14. Cleanup Execution & Verification | v1.4 | 3/3 | Complete | 2026-03-14 |
| 15. Cleanup History | 3/3 | Complete    | 2026-03-14 | - |

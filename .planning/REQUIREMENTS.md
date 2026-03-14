# Requirements: GitLab Helper

**Defined:** 2026-03-13
**Core Value:** Developers can safely trigger specific GitLab pipeline actions without needing elevated GitLab permissions, with full audit trail and access control.

## v1.4 Requirements

Requirements for GitLab Instance Monitoring & Artifact Cleanup milestone.

### Health Bar

- [x] **HBAR-01**: Admin can see a persistent health bar above the footer showing instance storage utilization as a color-coded segmented progress bar (green < 60%, amber 60–80%, red > 80%)
- [x] **HBAR-02**: Admin can see Sidekiq health summary in the health bar (busy/concurrency, backlog count, latency) with color-coded status dot
- [x] **HBAR-03**: Admin can access cleanup quick action from the health bar that shows progress ring when a cleanup is in progress
- [x] **HBAR-04**: Admin can expand the health bar to see storage breakdown by type, top 3 projects by artifact size, Sidekiq queue detail, and active cleanup operations
- [x] **HBAR-05**: Health bar storage data refreshes every 5 minutes in background with manual refresh option and "last scanned" indicator
- [x] **HBAR-06**: Health bar Sidekiq data polls every 30 seconds with lightweight compound metrics endpoint

### Storage Overview

- [x] **STOR-01**: Admin can view a storage overview dashboard with donut chart showing storage breakdown by type (artifacts, repositories, LFS, packages, container registry, etc.)
- [x] **STOR-02**: Admin can view top 10 projects ranked by artifact size as clickable horizontal bar chart that navigates to Artifact Explorer
- [x] **STOR-03**: Admin can see storage budget utilization (used vs configured limit) when a storage limit is configured
- [x] **STOR-04**: Admin can see Sidekiq status panel with worker count, queue backlog, and latency
- [x] **STOR-05**: Admin can see recent cleanup operations summary with links to full history

### Artifact Explorer

- [x] **ARTF-01**: Admin can select a project and view all its artifacts with total count and size
- [x] **ARTF-02**: Admin can filter artifacts by age, size, type, branch/ref, and status with a reset button
- [x] **ARTF-03**: Admin can select individual artifacts or "select all matching filter" for bulk operations, with locked artifacts visually distinguished and non-selectable
- [x] **ARTF-04**: Admin can see a cleanup preview panel showing current size, selected for removal, and predicted size after cleanup
- [x] **ARTF-05**: Admin can export selected artifact list as CSV before deletion (job ID, artifact name, size, created date, pipeline ref)
- [x] **ARTF-06**: Artifact list uses virtual scrolling for projects with thousands of jobs

### Cleanup Execution

- [x] **CLEN-01**: Admin can initiate cleanup with a pre-flight confirmation modal showing artifact count, space to reclaim, and irreversibility warning
- [x] **CLEN-02**: Cleanup uses GraphQL `bulkDestroyJobArtifacts` mutation in batches of 20 with configurable inter-batch delay (default 500ms)
- [x] **CLEN-03**: Admin can see real-time cleanup progress via SSE (batch count, processed/confirmed/errors, elapsed time, estimated remaining)
- [x] **CLEN-04**: Admin can abort remaining batches during cleanup execution without rolling back completed deletions
- [x] **CLEN-05**: Cleanup handles rate limiting with exponential backoff on 429 responses and continues past individual artifact errors

### Cleanup Verification

- [x] **VRFY-01**: After cleanup completes, admin can see verification view polling project storage statistics every 60 seconds showing before/expected/actual size convergence
- [x] **VRFY-02**: Verification auto-stops when actual size reaches within 5% of expected, two consecutive polls show no change, or 15 minutes elapse
- [x] **VRFY-03**: Verification communicates that GitLab statistics update asynchronously (~90 minutes) and actual values may lag

### Cleanup History

- [x] **HIST-01**: Admin can view reverse-chronological list of all cleanup operations with status badges (verified, partial, unverified)
- [x] **HIST-02**: Each history entry shows timestamp, project, artifact count (requested/confirmed/skipped/failed), size (before/expected/actual), duration, and verification status
- [x] **HIST-03**: Cleanup history persists in IndexedDB across sessions with graceful fallback for Safari private mode

### API Integration

- [x] **API-01**: Backend proxies all GitLab API calls (REST for statistics/Sidekiq, GraphQL for artifacts/deletion) through the existing admin token — no GitLab credentials exposed to frontend
- [x] **API-02**: Backend provides GraphQL proxy endpoint for artifact listing and bulk deletion mutations with proper error handling (GraphQL 200-OK error model)
- [x] **API-03**: Only one cleanup operation can be active at a time; concurrent cleanup attempts are blocked
- [x] **API-04**: Cleanup execution progress streams to frontend via SSE (reusing existing SSE infrastructure), while Sidekiq and storage metrics use frontend polling

## Future Requirements

### Monitoring Enhancements

- **MON-01**: Sparkline chart showing Sidekiq backlog trend over time
- **MON-02**: Configurable alert thresholds for storage and Sidekiq metrics
- **MON-03**: Namespace/group filtering for storage scan on large instances (1000+ projects)

### Cleanup Enhancements

- **CLN-01**: Scheduled automatic cleanup rules (e.g., delete artifacts older than 90 days)
- **CLN-02**: Cleanup dry-run mode showing what would be deleted without executing
- **CLN-03**: Cross-project cleanup queue (select from multiple projects, execute sequentially)

## Out of Scope

| Feature | Reason |
|---------|--------|
| Cross-project batch deletion | GraphQL `bulkDestroyJobArtifacts` is scoped to single `projectId` — no API support |
| Automatic cleanup scheduling | High complexity, risk of unintended data loss — admin-initiated only for v1.4 |
| Container registry cleanup | Different API surface and lifecycle — separate feature |
| Statistics recalculation trigger | No public GitLab API exists for this |
| Rollback/undo deletions | Artifact deletion is irreversible by design |
| Server-side cleanup history | IndexedDB local-first approach matches existing PWA philosophy; avoids SQLite schema changes |
| Job log viewing from artifact explorer | Out of scope per v1.0 decision — link to GitLab for details |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| API-01 | Phase 10 | Complete |
| API-02 | Phase 10 | Complete |
| API-03 | Phase 10 | Complete |
| API-04 | Phase 10 | Complete |
| HBAR-01 | Phase 11 | Complete |
| HBAR-02 | Phase 11 | Complete |
| HBAR-03 | Phase 11 | Complete |
| HBAR-04 | Phase 11 | Complete |
| HBAR-05 | Phase 11 | Complete |
| HBAR-06 | Phase 11 | Complete |
| STOR-01 | Phase 12 | Complete |
| STOR-02 | Phase 12 | Complete |
| STOR-03 | Phase 12 | Complete |
| STOR-04 | Phase 12 | Complete |
| STOR-05 | Phase 12 | Complete |
| ARTF-01 | Phase 13 | Complete |
| ARTF-02 | Phase 13 | Complete |
| ARTF-03 | Phase 13 | Complete |
| ARTF-04 | Phase 13 | Complete |
| ARTF-05 | Phase 13 | Complete |
| ARTF-06 | Phase 13 | Complete |
| CLEN-01 | Phase 14 | Complete |
| CLEN-02 | Phase 14 | Complete |
| CLEN-03 | Phase 14 | Complete |
| CLEN-04 | Phase 14 | Complete |
| CLEN-05 | Phase 14 | Complete |
| VRFY-01 | Phase 14 | Complete |
| VRFY-02 | Phase 14 | Complete |
| VRFY-03 | Phase 14 | Complete |
| HIST-01 | Phase 15 | Complete |
| HIST-02 | Phase 15 | Complete |
| HIST-03 | Phase 15 | Complete |

**Coverage:**
- v1.4 requirements: 32 total
- Mapped to phases: 32
- Unmapped: 0 ✓

---
*Requirements defined: 2026-03-13*
*Last updated: 2026-03-13 after roadmap creation — all 32 requirements mapped to phases 10-15*

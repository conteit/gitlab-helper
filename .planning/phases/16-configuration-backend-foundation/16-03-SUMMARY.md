---
phase: 16-configuration-backend-foundation
plan: 03
subsystem: api
tags: [fastify, drizzle, sqlite, vitest, services, mr-monitoring, dependency-dashboard, write-lock]

# Dependency graph
requires:
  - phase: 16-configuration-backend-foundation-01
    provides: mrMonitoringSettings and mrMonitoredProjects Drizzle schema tables, GitLabClient with put()
  - phase: 16-configuration-backend-foundation-02
    provides: requireMrMonitoring middleware for preHandler access control
provides:
  - MrService: aggregates MRs across union of action-derived and explicit monitored projects with Renovate classification
  - DependencyDashboardService: safe write path with per-issue write lock, re-read inside lock, 900K ceiling, audit log
  - /api/mr Fastify plugin with GET /summary, GET /projects/:id/mrs, PUT /dependency-dashboard
  - server.ts registers mrRoutes at /api/mr prefix when gitLabClient is available
affects:
  - Phase 17 (MR monitoring frontend that consumes /api/mr endpoints)
  - Phase 18 (Approvals panel and Dependency Dashboard panel)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Per-issue write lock using Promise chain: withIssueLock serializes concurrent writes by keying on "${projectId}:${issueIid}"
    - Re-read before write: DependencyDashboardService always re-reads issue body from GitLab inside the lock before PUT
    - Union dedup pattern: getMonitoredProjectIds merges action-derived and explicit project rows, with mrMonitoredProjects taking precedence for overlapping IDs
    - Trigger resolution chain: project override > global default > null; trigger_disabled=1 short-circuits to null

key-files:
  created:
    - backend/src/services/mr-service.ts
    - backend/src/services/mr-service.test.ts
    - backend/src/services/dependency-dashboard-service.ts
    - backend/src/services/dependency-dashboard-service.test.ts
    - backend/src/routes/mr/index.ts
  modified:
    - backend/src/server.ts

key-decisions:
  - "MrService.getMonitoredProjectIds(): explicit mrMonitoredProjects rows override action-derived defaults for dependency_dashboard_iid and trigger fields when the same project_id appears in both tables"
  - "DependencyDashboardService write lock: Promise chain pattern (each caller chains onto the previous lock's promise) ensures no interleaving without external concurrency libraries"
  - "Checkbox pattern matched per MR IID: regex targets '(#IID)' suffix to avoid false positives on similar IIDs (e.g., 10 vs 101)"
  - "BodySizeLimitError is a named export so the route handler can instanceof-check it for a 422 response without coupling to string comparison"
  - "mrRoutes registered only inside if (gitLabClient) block in server.ts — identical pattern to other service-dependent route plugins"

patterns-established:
  - "Service error handling: GitLabApiError maps to upstream status code, BodySizeLimitError maps to 422, all others map to 502"
  - "Route plugin pattern: named opts type with gitLabClient + service instances, preHandler hook inside plugin for scoped middleware"
  - "TDD flow: write failing tests first (RED — import errors), then minimal implementation (GREEN — all tests pass), then commit as single feat"

requirements-completed: [CONF-01, CONF-03, CONF-04, ACCS-01]

# Metrics
duration: 5min
completed: 2026-03-27
---

# Phase 16 Plan 03: MR Service, Dependency Dashboard Service, and /api/mr Plugin Summary

**MrService aggregating open MRs across union of action-derived and explicitly-added projects with Renovate classification, DependencyDashboardService with serialized write-lock and 900K safety guard, and three /api/mr Fastify endpoints gated by requireMrMonitoring**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-03-27T15:57:05Z
- **Completed:** 2026-03-27T16:00:30Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- MrService resolves monitored projects as a deduplicated union of action-derived and explicitly added projects, classifies MRs as Renovate vs standard using renovate_bot_usernames JSON column, and implements the override > global > null trigger resolution chain
- DependencyDashboardService serializes concurrent writes to the same issue via a per-issue Promise chain lock, always re-reads the issue body from GitLab inside the lock, enforces a 900K char ceiling, and writes an audit log entry for every successful unlock
- /api/mr Fastify plugin registers three endpoints with requireMrMonitoring preHandler and maps BodySizeLimitError to 422; server.ts registers the plugin under /api/mr when gitLabClient is present
- 17 new unit tests pass alongside all 129 existing tests (146 total); TypeScript compiles cleanly

## Task Commits

Each task was committed atomically:

1. **Task 1: MrService and DependencyDashboardService with unit tests** - `67c0185` (feat)
2. **Task 2: /api/mr Fastify plugin and server.ts registration** - `14aa0a3` (feat)

**Plan metadata:** (docs commit — pending final state update)

_Note: TDD task (Task 1) had test (RED) → implementation (GREEN) flow; committed as single feat commit._

## Files Created/Modified

- `backend/src/services/mr-service.ts` - MrService class: getMonitoredProjectIds, getSummary, getProjectMrs, resolveEffectiveTriggerAction
- `backend/src/services/mr-service.test.ts` - 11 unit tests covering union dedup, Renovate classification, trigger resolution chain
- `backend/src/services/dependency-dashboard-service.ts` - DependencyDashboardService class: unlock with withIssueLock, re-read, 900K guard, audit log; BodySizeLimitError export
- `backend/src/services/dependency-dashboard-service.test.ts` - 6 unit tests covering re-read ordering, checkbox ticking, 900K rejection, audit log, concurrency serialization
- `backend/src/routes/mr/index.ts` - mrRoutes Fastify plugin: preHandler hook, GET /summary, GET /projects/:id/mrs, PUT /dependency-dashboard with Zod validation
- `backend/src/server.ts` - Imports MrService, DependencyDashboardService, mrRoutes; registers /api/mr plugin inside gitLabClient guard

## Decisions Made

- Explicit mrMonitoredProjects rows override action-derived defaults for trigger/dependency fields when the same project_id appears in both tables — this is the most explicit wins principle
- Promise chain lock pattern chosen for DependencyDashboardService: each caller chains onto the previous lock's release promise, ensuring serialization without external concurrency libraries
- BodySizeLimitError exported as a named class so route handler can instanceof-check without brittle string matching
- Checkbox regex targets `(#IID)` suffix, not bare IID, to prevent false matches on similar IIDs

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None — all services and routes implemented cleanly on first pass.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All three /api/mr endpoints are live and gated by requireMrMonitoring middleware
- MrService and DependencyDashboardService are ready for Phase 17 and 18 frontend consumption
- GET /api/mr/summary provides the data shape needed for the MR monitoring dashboard
- PUT /api/mr/dependency-dashboard implements the safety-critical write path required by Phase 18
- Phase 16 is fully complete — all 3 plans shipped

---
*Phase: 16-configuration-backend-foundation*
*Completed: 2026-03-27*

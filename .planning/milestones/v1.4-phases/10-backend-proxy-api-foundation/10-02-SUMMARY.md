---
phase: 10-backend-proxy-api-foundation
plan: 02
subsystem: api
tags: [gitlab, rest, fastify, typescript, monitoring, sidekiq, storage]

# Dependency graph
requires:
  - phase: 10-01
    provides: GitLabClient.get<T>() method used by both service classes
provides:
  - StorageScanner class wrapping GitLab REST project stats endpoints
  - SidekiqMonitor class wrapping GitLab /sidekiq/compound_metrics endpoint
  - 3 REST proxy routes under /api/admin/monitoring/* (sidekiq, storage/projects, storage/projects/:id)
  - CleanupExecutor stub for Plan 03 to replace
  - Admin plugin extended with monitoring sub-plugin registration
  - Server wiring: services instantiated alongside gitLabClient, cleaned up in onClose
affects: [10-03, phase-11, phase-12, phase-13]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Thin service wrapper: service class calls GitLabClient.get(), route calls service, no business logic in either"
    - "Conditional service instantiation: services only exist when gitLabClient is available"
    - "Consistent route error handling: GitLabApiError passes through status (if 4xx-5xx), unknown errors return 502"
    - "Optional opts wiring: admin plugin accepts optional service fields, registers sub-plugin only when all three are present"

key-files:
  created:
    - backend/src/services/sidekiq-monitor.ts
    - backend/src/services/storage-scanner.ts
    - backend/src/services/cleanup-executor.ts
    - backend/src/routes/admin/monitoring.ts
  modified:
    - backend/src/routes/admin/index.ts
    - backend/src/server.ts

key-decisions:
  - "CleanupExecutor stub created now so server.ts wiring compiles — Plan 03 replaces with full batch implementation"
  - "Monitoring plugin registered conditionally (all 3 services must be non-undefined) — avoids partial registration when gitLabClient is absent"
  - "storageScanner.getAllProjects() fetches single page (100 projects, ordered by storage_size desc) — Phase 12 adds pagination"

patterns-established:
  - "Service wrapper pattern: constructor(private readonly gitLabClient: GitLabClient), single method per GitLab endpoint"
  - "Route error guard: if (err instanceof GitLabApiError) pass status through (bounded to 4xx-5xx range), else 502 with generic message"

requirements-completed: [API-01]

# Metrics
duration: 2min
completed: 2026-03-13
---

# Phase 10 Plan 02: Monitoring Routes and Service Wiring Summary

**Three REST proxy routes under /api/admin/monitoring/* backed by StorageScanner and SidekiqMonitor service classes, with all services instantiated in buildServer() and cleaned up via onClose hook**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-13T20:15:43Z
- **Completed:** 2026-03-13T20:17:35Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- SidekiqMonitor and StorageScanner thin wrapper classes with exported typed interfaces (SidekiqCompoundMetrics, ProjectWithStats, ProjectStatistics)
- 3 REST monitoring routes: GET /sidekiq, GET /storage/projects, GET /storage/projects/:id with consistent GitLabApiError handling
- CleanupExecutor stub committed for server wiring completeness — Plan 03 replaces with full implementation
- Admin plugin opts extended with optional service fields; monitoring sub-plugin registered conditionally
- buildServer() instantiates all 3 services when gitLabClient is present; cleanupExecutor.abort() called in onClose
- All 80 existing tests still pass, TypeScript compiles with no errors

## Task Commits

Each task was committed atomically:

1. **Task 1: StorageScanner and SidekiqMonitor service classes** - `b9e2775` (feat)
2. **Task 2: Monitoring routes plugin + admin/server wiring** - `4decf92` (feat)

## Files Created/Modified

- `backend/src/services/sidekiq-monitor.ts` - SidekiqMonitor class + SidekiqCompoundMetrics/SidekiqProcess/SidekiqJobs interfaces
- `backend/src/services/storage-scanner.ts` - StorageScanner class + ProjectWithStats/ProjectStatistics interfaces
- `backend/src/services/cleanup-executor.ts` - Minimal stub with no-op abort() for Plan 03
- `backend/src/routes/admin/monitoring.ts` - monitoringRoutes Fastify plugin with 3 route handlers
- `backend/src/routes/admin/index.ts` - Opts type extended; monitoringRoutes registered at /monitoring prefix
- `backend/src/server.ts` - StorageScanner/SidekiqMonitor/CleanupExecutor instantiation + onClose cleanup

## Decisions Made

- CleanupExecutor stub created in this plan so server.ts compiles and the lifecycle wiring is complete end-to-end. Plan 03 will overwrite with full batch cleanup logic.
- Monitoring sub-plugin registers only when all three services (storageScanner, sidekiqMonitor, cleanupExecutor) are non-undefined — prevents partial registration when GitLab is not configured.
- getAllProjects() fetches one page of 100 projects ordered by storage_size desc — Phase 12 will add cursor-based pagination and caching.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Routes under /api/admin/monitoring/* are live and inherit requireAdmin from the admin plugin
- Plan 03 can replace cleanup-executor.ts stub with the full implementation; server wiring is already in place
- Phase 12 can extend StorageScanner.getAllProjects() with pagination without changing the route or admin wiring

---
*Phase: 10-backend-proxy-api-foundation*
*Completed: 2026-03-13*

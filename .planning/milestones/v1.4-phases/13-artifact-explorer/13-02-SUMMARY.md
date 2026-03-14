---
phase: 13-artifact-explorer
plan: 02
subsystem: api
tags: [fastify, ndjson, streaming, keyset-pagination, vitest, tdd]

# Dependency graph
requires:
  - phase: 10-backend-proxy-api-foundation
    provides: GitLabClient with get() method, MonitoringRouteOpts pattern, reply.hijack() SSE endpoint pattern
provides:
  - ArtifactLoader service class with async generator keyset-paginated job fetching
  - GET /api/admin/monitoring/artifacts/:projectId NDJSON streaming endpoint
  - GitLabJob and GitLabJobArtifact TypeScript interfaces (backend)
affects:
  - 13-03-frontend-artifact-explorer-ui
  - 14-cleanup-batch-executor

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Async generator for lazy keyset-paginated GitLab API consumption
    - reply.hijack() NDJSON streaming with batch/done/error message envelope
    - TDD red-green cycle for service-layer pagination logic

key-files:
  created:
    - backend/src/services/artifact-loader.ts
    - backend/src/services/artifact-loader.test.ts
  modified:
    - backend/src/routes/admin/monitoring.ts
    - backend/src/routes/admin/index.ts
    - backend/src/server.ts

key-decisions:
  - "ArtifactLoader.getProjectJobs uses async generator (not callback/event emitter) — caller controls backpressure naturally"
  - "artifactLoader is optional in MonitoringRouteOpts and adminRoutes opts — returns 501 when absent rather than blocking route registration"
  - "Pagination stops when batch length < 100 (not by checking response headers) — avoids extra request on exact page boundary edge case (one extra round trip at most)"
  - "Empty batches (all artifacts filtered) do not yield but pagination still continues — all-filtered page may precede pages with artifacts"

patterns-established:
  - "NDJSON streaming: writeHead 200 + Content-Type application/x-ndjson + Transfer-Encoding chunked + reply.hijack() + raw.end() in finally"
  - "Optional service in opts: undefined check returns 501 Not Implemented rather than 500"

requirements-completed: [ARTF-01, ARTF-06]

# Metrics
duration: 7min
completed: 2026-03-14
---

# Phase 13 Plan 02: Backend Artifact Loader & NDJSON Streaming Endpoint Summary

**ArtifactLoader async generator with keyset pagination (id_before cursor), filtering, and NDJSON streaming endpoint at GET /api/admin/monitoring/artifacts/:projectId**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-14T08:05:44Z
- **Completed:** 2026-03-14T08:12:00Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- ArtifactLoader service class with async generator that pages through GitLab jobs API using keyset pagination (id_before cursor), filters jobs with no artifacts, and propagates GitLabApiError
- NDJSON streaming endpoint at GET /api/admin/monitoring/artifacts/:projectId using reply.hijack() pattern, emitting batch/done/error messages
- Full TDD cycle with 6 tests covering single-page, multi-page, filtering, empty-batch-continuation, error propagation, and empty-response scenarios
- ArtifactLoader wired through server.ts -> adminRoutes -> monitoringRoutes opts chain alongside existing monitoring services

## Task Commits

Each task was committed atomically:

1. **Task 1 (TDD RED): Failing tests for ArtifactLoader** - `ed8bc38` (test)
2. **Task 1 (TDD GREEN): ArtifactLoader implementation** - `4ab055d` (feat)
3. **Task 2: NDJSON endpoint + server wiring** - `099a939` (feat)

## Files Created/Modified

- `backend/src/services/artifact-loader.ts` - ArtifactLoader class, GitLabJob + GitLabJobArtifact interfaces
- `backend/src/services/artifact-loader.test.ts` - 6 Vitest unit tests for keyset pagination and filtering
- `backend/src/routes/admin/monitoring.ts` - Added artifactLoader to opts interface, new /artifacts/:projectId NDJSON route
- `backend/src/routes/admin/index.ts` - Added ArtifactLoader import and optional opts field, passed through to monitoringRoutes
- `backend/src/server.ts` - Instantiates ArtifactLoader alongside other monitoring services, passes to adminRoutes

## Decisions Made

- ArtifactLoader.getProjectJobs uses async generator rather than callback or event emitter — the caller controls backpressure naturally and the pattern composes cleanly with for-await-of in the route handler
- `artifactLoader` is optional in both opts interfaces — returns 501 Not Implemented when absent, matching the existing pattern of optional service availability rather than blocking route registration
- Empty batches (all artifacts filtered out) do not yield but pagination still continues using the unfiltered page length to determine if more pages exist
- Pagination terminates when `jobs.length < 100` (not by checking Link headers) — simple, correct, at worst one extra request on a page-boundary edge case

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Backend streaming endpoint is ready for frontend consumption (Plan 13-03)
- NDJSON format: `{ type: 'batch', jobs: GitLabJob[] }` lines, terminated by `{ type: 'done', totalFetched: number }`
- GitLabJob interface in artifact-loader.ts can be imported by frontend types or kept separate (frontend has its own mirrored type)

## Self-Check: PASSED

- artifact-loader.ts: FOUND
- artifact-loader.test.ts: FOUND
- 13-02-SUMMARY.md: FOUND
- Commit ed8bc38 (TDD RED): FOUND
- Commit 4ab055d (TDD GREEN): FOUND
- Commit 099a939 (NDJSON wiring): FOUND

---
*Phase: 13-artifact-explorer*
*Completed: 2026-03-14*

---
phase: 10-backend-proxy-api-foundation
plan: "03"
subsystem: api
tags: [cleanup, sse, graphql, concurrency, fastify, vitest]

# Dependency graph
requires:
  - phase: 10-02
    provides: monitoring plugin stub with CleanupExecutor placeholder and 3 routes

provides:
  - CleanupExecutor class with concurrency guard, batch GraphQL deletion, SSE broadcasting, and abort support
  - POST /cleanup/start route with input validation and 409 concurrency response
  - POST /cleanup/abort route
  - GET /cleanup/stream SSE route with named event protocol

affects: [phase-14-frontend, phase-11-frontend-instance-health]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - CleanupExecutor maintains its own SSE client Set independent of pipeline-poller
    - Named SSE events (event: batch:progress\ndata: ...) vs anonymous data events in actions.ts
    - Exponential backoff for 429 rate limiting (1s, 2s, 4s, 8s, 30s max)
    - Fire-and-forget executor.start() with .catch() error logging in route handler
    - TDD RED/GREEN for concurrency-guard and lifecycle behaviour

key-files:
  created:
    - backend/src/services/cleanup-executor.ts
    - backend/src/services/cleanup-executor.test.ts
  modified:
    - backend/src/routes/admin/monitoring.ts

key-decisions:
  - "CleanupExecutor.start() throws 'Cleanup already active' — route handler catches and returns 409 with structured context (not a boolean return)"
  - "Individual batch errors increment totalErrored and continue; only 429 triggers retry logic — entire run never aborted by non-rate-limit errors"
  - "Flaky abort test fixed by using a controlled Promise resolution rather than setTimeout(5ms) timing"

patterns-established:
  - "SSE client close() pattern: CleanupExecutor calls close() on all clients after terminal event; client.close() calls raw.end() — executor-driven stream termination"
  - "Broadcast eviction: sendEvent returning false removes client from Set mid-broadcast (no separate eviction pass)"

requirements-completed: [API-03, API-04]

# Metrics
duration: 3min
completed: 2026-03-13
---

# Phase 10 Plan 03: CleanupExecutor and Cleanup Routes Summary

**CleanupExecutor with concurrency guard, batched bulkDestroyJobArtifacts GraphQL, exponential-backoff rate limiting, SSE named-event broadcasting, and 3 cleanup routes completing the monitoring plugin**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-13T20:19:42Z
- **Completed:** 2026-03-13T20:22:35Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- CleanupExecutor service with full batch loop, concurrency guard (throws on double-start), and always-cleared finally block
- 15 unit tests covering concurrency, lifecycle, abort, SSE subscribe/unsubscribe/eviction, and 429 exponential backoff
- 3 cleanup routes added to monitoring plugin (POST start, POST abort, GET stream) completing 6-route inventory
- TypeScript compiles cleanly; all 95 backend tests pass

## Task Commits

Each task was committed atomically:

1. **Test(RED): CleanupExecutor failing tests** - `6531161` (test)
2. **Task 1: CleanupExecutor implementation** - `3bd7143` (feat)
3. **Task 2: Cleanup routes** - `cdc8eba` (feat)

_Note: TDD tasks have separate test (RED) and implementation (GREEN) commits_

## Files Created/Modified

- `backend/src/services/cleanup-executor.ts` - Full CleanupExecutor class replacing Plan 02 stub
- `backend/src/services/cleanup-executor.test.ts` - 15 unit tests covering all behavioural contracts
- `backend/src/routes/admin/monitoring.ts` - Added POST /cleanup/start, POST /cleanup/abort, GET /cleanup/stream

## Decisions Made

- `start()` throws `Error('Cleanup already active')` rather than returning an error code — route handler catches and maps to 409 with structured context
- Individual batch errors count as `totalErrored` and loop continues — entire cleanup run is never aborted by non-rate-limit errors
- Abort test refactored from timing-based (setTimeout 5ms) to controlled Promise resolution to eliminate flakiness

## Deviations from Plan

None — plan executed exactly as written. One test fix was part of the TDD GREEN phase (flaky timing in abort test updated before committing).

## Issues Encountered

One test in the abort suite was timing-sensitive (`setTimeout(5ms)` race condition). Fixed deterministically by making the first GraphQL mock block until an explicit `resolve()` call — allowing abort to be set before the batch completes.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Full cleanup execution backend contract delivered. Phase 14 (frontend) can drive CleanupExecutor via the 3 routes.
- SSE named-event contract established: `batch:progress`, `batch:error`, `rate:limited`, `cleanup:complete`, `cleanup:aborted`
- Blocker note carried forward: locked-artifact error string from GitLab GraphQL response needs validation against a real self-managed instance before the batch executor is finalised (Phase 14 concern)

---
*Phase: 10-backend-proxy-api-foundation*
*Completed: 2026-03-13*

## Self-Check: PASSED

All created files verified on disk. All task commits verified in git history.

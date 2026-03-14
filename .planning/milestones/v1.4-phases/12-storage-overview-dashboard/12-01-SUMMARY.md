---
phase: 12-storage-overview-dashboard
plan: 01
subsystem: ui, api
tags: [react, typescript, fastify, vitest, zustand, storage, docker-compose]

# Dependency graph
requires:
  - phase: 11-state-stores-health-bar
    provides: health-helpers.ts with buildStorageSnapshot, HealthBarExpanded with inline TYPE_LABELS
provides:
  - Shared TYPE_LABELS and SEGMENT_COLORS constants in frontend/src/lib/storage-labels.ts
  - buildStorageSnapshot returning top 10 projects (expanded from top 3)
  - GET /api/admin/monitoring/config endpoint returning storageLimitBytes
  - STORAGE_LIMIT_GB env var in docker-compose.yml
affects: [12-02, 12-03, future storage dashboard plans]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Shared display constants extracted to lib/ module for cross-component reuse
    - Backend config endpoint pattern: pure env-var-to-response, no external calls, null for unset

key-files:
  created:
    - frontend/src/lib/storage-labels.ts
  modified:
    - frontend/src/stores/health-helpers.ts
    - frontend/src/stores/health-helpers.test.ts
    - frontend/src/components/health-bar/HealthBarExpanded.tsx
    - backend/src/routes/admin/monitoring.ts
    - docker-compose.yml

key-decisions:
  - "TYPE_LABELS extracted to frontend/src/lib/storage-labels.ts so StorageOverviewDashboard (plan 02/03) can import it without coupling to HealthBarExpanded"
  - "SEGMENT_COLORS defined in storage-labels.ts alongside TYPE_LABELS — colocated for cohesion, available for chart/donut rendering in later plans"
  - "GET /config returns storageLimitBytes null (not 0) when STORAGE_LIMIT_GB is absent — null allows frontend to distinguish 'not configured' from 'zero limit'"

patterns-established:
  - "Shared constants pattern: storage display metadata lives in lib/storage-labels.ts, not in individual components"
  - "Config endpoint pattern: env-var pass-through with null sentinel for unset optional config"

requirements-completed: [STOR-02, STOR-03]

# Metrics
duration: 3min
completed: 2026-03-14
---

# Phase 12 Plan 01: Data Layer and Backend Infrastructure Summary

**Shared TYPE_LABELS/SEGMENT_COLORS module, top-10 project expansion in buildStorageSnapshot, and GET /monitoring/config endpoint exposing STORAGE_LIMIT_GB**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-14T05:32:04Z
- **Completed:** 2026-03-14T05:34:48Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Created `frontend/src/lib/storage-labels.ts` with TYPE_LABELS (9 storage types) and SEGMENT_COLORS (11 colors including other/free) for use by HealthBarExpanded and future dashboard components
- Expanded `buildStorageSnapshot` from top-3 to top-10 projects, with updated tests (renamed existing test, added 12-project limit test) — all 39 tests pass
- Added GET `/api/admin/monitoring/config` as first route in monitoringRoutes, returning `{ storageLimitBytes: number | null }` based on STORAGE_LIMIT_GB env var
- Added `STORAGE_LIMIT_GB` to docker-compose.yml backend environment with empty default

## Task Commits

Each task was committed atomically:

1. **Task 1: Extract TYPE_LABELS to shared module and expand buildStorageSnapshot to top 10** - `5336cee` (feat)
2. **Task 2: Add backend config endpoint and STORAGE_LIMIT_GB env var** - `8089cbd` (feat)

**Plan metadata:** (docs commit below)

_Note: Task 1 followed TDD — RED tests confirmed .slice(0,3) fails new assertions; GREEN from .slice(0,10) fix_

## Files Created/Modified
- `frontend/src/lib/storage-labels.ts` - New shared module: TYPE_LABELS and SEGMENT_COLORS exports
- `frontend/src/stores/health-helpers.ts` - Changed .slice(0, 3) to .slice(0, 10), updated JSDoc
- `frontend/src/stores/health-helpers.test.ts` - Renamed top-3 test, added top-10 limit test (12 projects)
- `frontend/src/components/health-bar/HealthBarExpanded.tsx` - Removed inline TYPE_LABELS, imports from storage-labels
- `backend/src/routes/admin/monitoring.ts` - Added GET /config route (first route in plugin)
- `docker-compose.yml` - Added STORAGE_LIMIT_GB to backend environment

## Decisions Made
- TYPE_LABELS extracted to `lib/storage-labels.ts` rather than remaining in HealthBarExpanded — allows StorageOverviewDashboard to reuse without importing from a component
- SEGMENT_COLORS colocated in storage-labels.ts — needed for donut chart rendering in plan 03
- GET /config returns `null` (not 0) for unset STORAGE_LIMIT_GB — null lets frontend distinguish "not configured" from a configured zero limit

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Plan 02 can import TYPE_LABELS and SEGMENT_COLORS from `frontend/src/lib/storage-labels.ts`
- Plan 02 can call GET /api/admin/monitoring/config to get storageLimitBytes for dashboard header
- buildStorageSnapshot now returns up to 10 topProjects, ready for the full project list in the dashboard
- STORAGE_LIMIT_GB is wired through docker-compose — operators can set it without code changes

---
*Phase: 12-storage-overview-dashboard*
*Completed: 2026-03-14*

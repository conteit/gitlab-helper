---
phase: 16-configuration-backend-foundation
plan: 02
subsystem: api
tags: [fastify, drizzle, sqlite, zod, middleware, access-control, admin-routes]

# Dependency graph
requires:
  - phase: 16-configuration-backend-foundation-01
    provides: mrMonitoringSettings and mrMonitoredProjects Drizzle schema tables
provides:
  - requireMrMonitoring middleware gating non-admin access by mr_monitoring_settings.enabled flag
  - Admin CRUD routes at /api/admin/mr-settings for settings and monitored projects
  - admin/index.ts updated to register mr-settings sub-plugin
affects:
  - 16-03 (mr routes that will use requireMrMonitoring middleware)
  - any frontend component for MR monitoring configuration

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Middleware chaining: requireMrMonitoring calls requireAuth first, then checks enabled flag with admin bypass
    - Singleton settings row: id=1 pattern for global config with enabled/disabled toggle
    - Boolean-to-integer conversion for SQLite: `enabled ? 1 : 0` on write, `enabled === 1` on read
    - JSON serialization for array columns: renovate_bot_usernames stored as JSON text

key-files:
  created:
    - backend/src/middleware/require-mr-monitoring.ts
    - backend/src/middleware/require-mr-monitoring.test.ts
    - backend/src/routes/admin/mr-settings.ts
    - backend/src/routes/admin/mr-settings.test.ts
  modified:
    - backend/src/routes/admin/index.ts

key-decisions:
  - "Admin bypass in requireMrMonitoring: is_admin check runs before DB query to avoid unnecessary reads"
  - "Zod validates jira_base_url as z.string().url().nullable().optional() — accepts URL string or null, rejects non-URL strings"
  - "renovate_bot_usernames serialized with JSON.stringify on write, parsed on read — DB stores raw JSON text"
  - "DELETE /projects/:id returns 404 based on result.changes === 0 (no rows affected), not a pre-check SELECT"

patterns-established:
  - "Middleware pattern: call requireAuth, check reply.sent, then domain-specific guard logic"
  - "Admin route pattern: Zod schema → safeParse → 400 on failure → transform → DB write → audit log → response"
  - "returning().all() used for INSERT/UPDATE to get back the persisted row immediately"

requirements-completed: [ACCS-01, CONF-01, CONF-02, CONF-03, CONF-04]

# Metrics
duration: 20min
completed: 2026-03-27
---

# Phase 16 Plan 02: MR Monitoring Access Control Middleware and Admin Settings API Summary

**requireMrMonitoring middleware gating non-admin access by enabled flag, plus Zod-validated admin CRUD routes at /api/admin/mr-settings for all CONF-01..04 settings and monitored project management**

## Performance

- **Duration:** ~20 min
- **Started:** 2026-03-27T15:52:00Z
- **Completed:** 2026-03-27T15:54:35Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- requireMrMonitoring middleware blocks non-admin users when MR monitoring is disabled; admin users always bypass
- Admin CRUD routes for GET/PUT singleton settings and POST/DELETE monitored projects with full Zod validation
- admin/index.ts registers mr-settings sub-plugin at /api/admin/mr-settings
- 22 unit tests total (5 middleware + 17 route) covering all access control and validation scenarios
- All 129 tests in the backend test suite pass

## Task Commits

Each task was committed atomically:

1. **Task 1: requireMrMonitoring middleware with unit tests** - `e195122` (feat)
2. **Task 2: Admin MR settings CRUD routes with registration and tests** - `4db1569` (feat)

**Plan metadata:** (docs commit — pending final state update)

_Note: TDD tasks had test (RED) → implementation (GREEN) flow; committed as single feat commit per task._

## Files Created/Modified

- `backend/src/middleware/require-mr-monitoring.ts` - Access control middleware; calls requireAuth, bypasses admin, checks mrMonitoringSettings.enabled
- `backend/src/middleware/require-mr-monitoring.test.ts` - 5 unit tests: 401 unauthenticated, admin bypass (disabled/enabled), non-admin blocked (disabled), non-admin pass (enabled)
- `backend/src/routes/admin/mr-settings.ts` - Admin CRUD: GET returns settings+projects, PUT updates settings with Zod, POST adds project (201), DELETE removes by id (204/404)
- `backend/src/routes/admin/mr-settings.test.ts` - 17 unit tests covering validation logic, boolean/integer conversions, JSON serialization, export verification
- `backend/src/routes/admin/index.ts` - Added mrSettingsAdminRoutes import and registration at /mr-settings prefix

## Decisions Made

- Admin bypass runs before the DB query in requireMrMonitoring (avoids unnecessary reads for frequent admin access)
- Zod uses `z.string().url().nullable().optional()` for jira_base_url — accepts valid URL or null, rejects invalid strings
- renovate_bot_usernames stored as JSON text in SQLite, serialized/parsed at API boundary
- DELETE uses `result.changes === 0` to detect missing rows rather than a pre-flight SELECT, saving a round-trip

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Schema tables were already present from a prior session**

- **Found during:** Pre-task setup check
- **Issue:** The `mrMonitoringSettings` and `mrMonitoredProjects` tables in `backend/src/db/schema.ts` (Plan 01's deliverable) were already present in the committed state, even though no Plan 01 SUMMARY.md exists
- **Fix:** Verified tables existed, proceeded without re-adding them
- **Files modified:** None
- **Verification:** Tests ran successfully with existing schema
- **Committed in:** N/A (no change needed)

---

**Total deviations:** 1 (non-blocking discovery, no action required)
**Impact on plan:** None — schema was already in the correct state.

## Issues Encountered

None — plan executed exactly as written once the schema prerequisite was confirmed present.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- requireMrMonitoring middleware is ready to be imported by Plan 03's /api/mr Fastify plugin as a preHandler hook
- Admin settings API is complete: CONF-01..04 fields all have validated CRUD endpoints
- All tests green, clean baseline for Plan 03

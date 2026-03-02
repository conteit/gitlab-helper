---
phase: 03-pipeline-proxy-and-admin
plan: 01
subsystem: database, api, middleware
tags: [sqlite, drizzle, fastify, typescript, gitlab-api, fetch]

# Dependency graph
requires:
  - phase: 02-auth-and-user-lifecycle
    provides: requireAuth middleware, session type declarations, users/actions schema

provides:
  - SQLite migration 0004_phase3.sql adding usage stats and soft delete columns
  - GitLabClient class with PRIVATE-TOKEN header injection via native fetch
  - requireAdmin middleware that guards admin-only routes
  - Optional gitlab.base_url config section in AppConfig schema

affects:
  - 03-02-actions-crud
  - 03-03-pipeline-proxy
  - 03-04-admin-routes
  - 03-05-frontend-wiring

# Tech tracking
tech-stack:
  added: []
  patterns:
    - GitLabClient uses native fetch (no additional HTTP library dependency)
    - requireAdmin composes requireAuth — middleware chain via reply.sent guard

key-files:
  created:
    - backend/src/db/migrations/0004_phase3.sql
    - backend/src/gitlab/client.ts
    - backend/src/middleware/require-admin.ts
    - backend/src/middleware/require-admin.test.ts
  modified:
    - backend/src/db/schema.ts
    - backend/src/config/schema.ts
    - config.yaml.example

key-decisions:
  - "GitLabClient uses native fetch (Node 18+) — no additional HTTP library needed"
  - "requireAdmin composes requireAuth via reply.sent guard — single responsibility, no code duplication"
  - "gitlab config section is optional so existing configs without GitLab section continue to parse (dev mode)"

patterns-established:
  - "Middleware composition pattern: call upstream middleware, check reply.sent before continuing"
  - "GitLabApiError captures HTTP status code for upstream error handling"

requirements-completed:
  - PIPE-05
  - ADMN-03

# Metrics
duration: 2min
completed: 2026-03-01
---

# Phase 03 Plan 01: Backend Foundation Summary

**SQLite migration adding usage stats/soft delete, GitLab API client with PRIVATE-TOKEN injection, and requireAdmin middleware composing requireAuth**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-01T16:01:13Z
- **Completed:** 2026-03-01T16:03:15Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments
- Migration 0004_phase3.sql adds 6 columns: 5 to actions (last_triggered_at, last_triggered_by, trigger_count, last_status, is_active) and 1 to users (is_active)
- GitLabClient class with get/post methods that inject PRIVATE-TOKEN header, prepend /api/v4, and throw GitLabApiError on non-OK responses
- requireAdmin middleware calls requireAuth first, then checks is_admin — 3 tests pass covering 401/403/pass scenarios
- Config schema extended with optional gitlab.base_url field — backward compatible with existing configs

## Task Commits

Each task was committed atomically:

1. **Task 1: Schema migration and config extension** - `bb532ec` (feat)
2. **Task 2 RED: requireAdmin tests (failing)** - `f0151c7` (test)
3. **Task 2 GREEN: GitLab client and requireAdmin impl** - `e9763eb` (feat)

**Plan metadata:** (docs commit — see final_commit step)

_Note: TDD tasks may have multiple commits (test -> feat -> refactor)_

## Files Created/Modified
- `backend/src/db/migrations/0004_phase3.sql` - Phase 3 schema migration with 6 ALTER TABLE statements
- `backend/src/db/schema.ts` - Added is_active to users, added 5 usage stats columns to actions
- `backend/src/config/schema.ts` - Added optional gitlab object with base_url field
- `config.yaml.example` - Added gitlab section with base_url example
- `backend/src/gitlab/client.ts` - GitLabClient with get/post, GitLabApiError class
- `backend/src/middleware/require-admin.ts` - requireAdmin composing requireAuth
- `backend/src/middleware/require-admin.test.ts` - 3 unit tests for requireAdmin

## Decisions Made
- GitLabClient uses native fetch (Node 18+) — avoids axios/got dependency, keeps bundle lean
- requireAdmin composes requireAuth via reply.sent guard — follows single responsibility, avoids code duplication
- gitlab config section is optional so dev setups without a GitLab instance don't need config changes

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plan 02 (actions CRUD) can import schema columns and requireAdmin immediately
- Plan 03 (pipeline proxy) can import GitLabClient directly
- Plan 04 (admin routes) can import requireAdmin as a preHandler
- All 6 migration columns available when 0004_phase3.sql runs against the database

---
*Phase: 03-pipeline-proxy-and-admin*
*Completed: 2026-03-01*

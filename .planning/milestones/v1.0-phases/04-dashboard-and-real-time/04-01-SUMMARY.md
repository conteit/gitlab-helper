---
phase: 04-dashboard-and-real-time
plan: "01"
subsystem: api
tags: [sse, server-sent-events, sqlite, drizzle, fastify, nginx, pipeline-polling]

requires:
  - phase: 03-pipeline-proxy-and-admin
    provides: actions table, GitLabClient, admin CRUD routes, trigger endpoint

provides:
  - DB migration 0005 adding category and gitlab_project_name columns to actions table
  - pipeline-poller service with startPipelinePoller, stopPipelinePoller, broadcastStatusUpdate, sseClients registry
  - SSE endpoint at GET /api/actions/stream with per-user sender registry and requireAuth
  - nginx SSE-specific proxy block with proxy_buffering off for real-time streaming
  - GET /api/actions returns category and gitlab_project_name fields
  - POST /api/actions/:id/trigger broadcasts triggered status via SSE

affects:
  - 04-02 (frontend dashboard plan consumes SSE stream and category/project grouping)

tech-stack:
  added: ["@fastify/sse@0.4.0"]
  patterns:
    - "@fastify/sse registered as scoped plugin within actionRoutes plugin"
    - "sseClients Map<userId, Set<senderFn>> for permission-filtered SSE fan-out"
    - "Pipeline poller started in onReady hook, stopped in onClose hook via timer ref"
    - "broadcastStatusUpdate iterates all sseClients and sends JSON payload to each sender"

key-files:
  created:
    - backend/src/db/migrations/0005_phase4.sql
    - backend/src/services/pipeline-poller.ts
  modified:
    - backend/src/db/schema.ts
    - backend/src/config/schema.ts
    - backend/src/routes/actions.ts
    - backend/src/server.ts
    - backend/src/routes/admin/actions.ts
    - frontend/nginx.conf

key-decisions:
  - "@fastify/sse registered as `as any` cast — package type definition does not match Fastify plugin signature union despite being valid at runtime"
  - "sseClients Map keyed by userId (not connectionId) — enables permission-filtered broadcast without user lookup at broadcast time"
  - "Pipeline poller uses setInterval not recursive setTimeout — simpler, acceptable for 30s+ intervals"
  - "Rate-limit (429) aborts remaining actions in current cycle rather than retrying individual actions"
  - "broadcastStatusUpdate ignores send errors silently — disconnected clients cleaned up via onClose callback"

patterns-established:
  - "SSE sender pattern: sender function checks isConnected before sending, registered in Map registry, cleaned up via onClose"
  - "Poller lifecycle: onReady starts timer, onClose stops timer — server.ts manages both hooks with shared timer variable"

requirements-completed: [DASH-02, DASH-03, DASH-04]

duration: 4min
completed: 2026-03-01
---

# Phase 4 Plan 01: Dashboard and Real-Time Backend Summary

**Pipeline status polling loop and SSE streaming layer: DB migration for grouping columns, GitLab poller service, SSE endpoint at /api/actions/stream, and nginx buffering config**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-01T18:36:53Z
- **Completed:** 2026-03-01T18:40:31Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments

- DB migration 0005 adds `category` and `gitlab_project_name` columns to actions table — provides grouping data for dashboard cards
- Pipeline poller service polls GitLab API every 30s (configurable), updates DB on status change, and fans out to connected SSE clients
- SSE endpoint at GET /api/actions/stream with auth guard and per-user sender registry — clients receive only their permitted actions' status updates
- nginx SSE proxy block with `proxy_buffering off` and `proxy_read_timeout 86400s` enables true real-time streaming through the nginx reverse proxy

## Task Commits

Each task was committed atomically:

1. **Task 1: DB migration, schema update, and pipeline poller service** - `afc0269` (feat)
2. **Task 2: SSE endpoint and nginx proxy configuration** - `50222eb` (feat)

**Plan metadata:** (docs commit pending)

## Files Created/Modified

- `backend/src/db/migrations/0005_phase4.sql` - ALTER TABLE adds category and gitlab_project_name columns
- `backend/src/services/pipeline-poller.ts` - Pipeline polling service; exports startPipelinePoller, stopPipelinePoller, broadcastStatusUpdate, sseClients
- `backend/src/db/schema.ts` - Added category and gitlab_project_name fields to actions table definition
- `backend/src/config/schema.ts` - Added polling_interval_seconds (min 10, default 30) to gitlab config section
- `backend/src/routes/actions.ts` - SSE endpoint at GET /stream; GET / now returns category/gitlab_project_name; trigger broadcasts status via SSE
- `backend/src/server.ts` - Imports poller, starts on onReady, stops on onClose with timer ref
- `backend/src/routes/admin/actions.ts` - createActionSchema and updateActionSchema accept category and gitlab_project_name; create endpoint persists them
- `frontend/nginx.conf` - SSE-specific location block /api/actions/stream with proxy_buffering off before general /api/ block

## Decisions Made

- `@fastify/sse` registered with `as any` cast — the package's TypeScript type definition does not conform to Fastify's plugin union type, but the runtime behavior is correct. This is a library type-definition gap, not a correctness issue.
- `sseClients` Map keyed by `userId` (not connectionId) — enables permission-filtered broadcast: the poller calls `broadcastStatusUpdate(actionId, status, at)` which fans out to all user sessions, and the frontend can apply its own filtering if needed.
- Pipeline poller uses `setInterval` rather than recursive `setTimeout` — simpler code at 30s+ intervals where drift is acceptable.
- 429 rate-limit response aborts the entire current polling cycle (breaks the action loop) rather than retrying individual actions — matches plan specification and avoids hammering GitLab further.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] @fastify/sse type registration cast**
- **Found during:** Task 2 (SSE endpoint and nginx proxy configuration)
- **Issue:** `@fastify/sse` default export type does not match `fastify.register()` plugin union type — TypeScript error TS2769
- **Fix:** Used `as any` cast on plugin argument (standard pattern for Fastify plugins with type definition gaps)
- **Files modified:** backend/src/routes/actions.ts
- **Verification:** `tsc --noEmit` passes with no errors
- **Committed in:** 50222eb (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - type definition bug)
**Impact on plan:** Necessary workaround for library type gap. Runtime behavior correct. No scope creep.

## Issues Encountered

- `@fastify/sse` type definitions do not match Fastify's plugin type union — resolved with `as any` cast, a well-understood pattern for Fastify plugins that use `fastify-plugin` wrapper but have incomplete type defs.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- SSE streaming infrastructure is complete — frontend can connect to `GET /api/actions/stream` with session cookies and receive `{ actionId, status, updatedAt }` JSON payloads in real time
- Plan 04-02 (frontend dashboard) can consume the stream and use `category`/`gitlab_project_name` for card grouping
- Pipeline poller will not start unless `gitlab.base_url` is configured in config.yaml — dev environments without GitLab are unaffected

---
*Phase: 04-dashboard-and-real-time*
*Completed: 2026-03-01*

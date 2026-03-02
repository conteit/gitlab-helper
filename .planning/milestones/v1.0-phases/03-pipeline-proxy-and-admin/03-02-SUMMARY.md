---
phase: 03-pipeline-proxy-and-admin
plan: 02
subsystem: api
tags: [fastify, drizzle, sqlite, zod, gitlab, proxy, audit-log]

# Dependency graph
requires:
  - phase: 03-01
    provides: GitLabClient, requireAdmin middleware, actions/userActionPermissions/auditLog schema

provides:
  - Admin action CRUD at /api/admin/actions (list, get, create, update, delete)
  - GitLab discovery proxy at /api/admin/gitlab (projects search, schedules, manual jobs)
  - User trigger endpoint at POST /api/actions/:id/trigger with permission enforcement
  - User permitted actions list at GET /api/actions
  - Audit log on every trigger (success and failure)
  - Plugin-level auth guards (requireAdmin on /api/admin/*, requireAuth on /api/actions/*)

affects: [03-03, 03-04, 04-frontend]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Fastify plugin-level hooks for route group auth (addHook preHandler inside register)
    - Zod validation with .superRefine for cross-field conditional requirements
    - Permission check BEFORE any external API call (security: no info leakage on denied)
    - Audit log on every trigger regardless of outcome (success/failure recorded)
    - Manual job multi-step: create pipeline → find job by name → play (with 409 retry semantics)
    - GitLab proxy: error pass-through with GitLabApiError status, 502 for network failures

key-files:
  created:
    - backend/src/routes/admin/index.ts
    - backend/src/routes/admin/actions.ts
    - backend/src/routes/admin/gitlab-proxy.ts
    - backend/src/routes/actions.ts
  modified:
    - backend/src/server.ts
    - backend/src/index.ts

key-decisions:
  - "adminRoutes plugin applies requireAdmin as preHandler hook — all sub-routes auto-guarded without per-route decoration"
  - "Permission check (userActionPermissions query) happens BEFORE GitLab API call — prevents any info leakage on 403"
  - "Manual job trigger is multi-step: create pipeline, find job by name, play — 409 returned if job not yet visible (retry semantics)"
  - "gitLabClient passed as optional to buildServer — undefined when no gitlab config, routes registered but return 503"
  - "GitLab proxy strips unnecessary fields from GitLab responses — clients receive minimal DTOs"
  - "Manual jobs deduplicated by name (keep first/latest seen) — multiple pipeline runs create duplicate job entries in GitLab API"

patterns-established:
  - "Fastify plugin options pattern: opts: { gitLabClient: GitLabClient | undefined } threaded through register()"
  - "Audit log insert pattern: { user_id, action: 'noun.verb', detail: JSON.stringify({...}) }"
  - "GitLab proxy error pattern: GitLabApiError → pass status through; other errors → 502"

requirements-completed: [PIPE-01, PIPE-02, PIPE-03, ADMN-01, ADMN-02]

# Metrics
duration: 3min
completed: 2026-03-01
---

# Phase 3 Plan 02: Admin CRUD, GitLab Proxy, and User Trigger Endpoint Summary

**Admin action CRUD (5 routes) + GitLab discovery proxy (3 routes) + server-side permission-enforced trigger endpoint with full audit logging**

## Performance

- **Duration:** ~3 min
- **Started:** 2026-03-01T16:06:13Z
- **Completed:** 2026-03-01T16:08:32Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments
- Admin action CRUD at /api/admin/actions with Zod validation (type-conditional field requirements), audit logging, and cascade delete of permissions
- GitLab discovery proxy at /api/admin/gitlab for project search, pipeline schedules, and deduplicated manual jobs
- User-facing trigger endpoint POST /api/actions/:id/trigger: server-side permission check → GitLab API call → audit log → usage stat update
- Manual job multi-step trigger flow with 409 retry semantics when job not yet visible in new pipeline
- GET /api/actions for user's permitted active actions with usage stats (for Phase 4 dashboard)
- Full server wiring: adminRoutes at /api/admin, actionRoutes at /api/actions, GitLabClient created in index.ts

## Task Commits

1. **Task 1: Admin action CRUD routes and GitLab discovery proxy** - `776bed4` (feat)
2. **Task 2: User-facing trigger proxy and server wiring** - `b34d1f0` (feat)

## Files Created/Modified
- `backend/src/routes/admin/index.ts` - Admin plugin with requireAdmin preHandler hook; registers actionAdminRoutes and gitlabProxyRoutes
- `backend/src/routes/admin/actions.ts` - Action CRUD (GET list, GET :id, POST, PATCH :id, DELETE :id) with Zod validation and audit log
- `backend/src/routes/admin/gitlab-proxy.ts` - GitLab discovery proxy for projects, schedules, manual jobs (deduped by name)
- `backend/src/routes/actions.ts` - User trigger proxy with permission check, GitLab call, audit log, usage stats; GET /api/actions list
- `backend/src/server.ts` - Added adminRoutes and actionRoutes registration; added gitLabClient parameter to buildServer
- `backend/src/index.ts` - Create GitLabClient from config.gitlab.base_url + loadGitLabToken(); pass to buildServer

## Decisions Made
- adminRoutes applies `requireAdmin` as plugin-level `addHook('preHandler', ...)` — every sub-route automatically requires admin without per-route decoration
- Permission check queries `userActionPermissions` BEFORE any GitLab API call — no information leakage on denied requests
- Manual job trigger is multi-step (create pipeline → find job by name → play); returns 409 if job not yet visible so client can retry
- `gitLabClient` is optional in `buildServer` signature — undefined when no `gitlab.base_url` in config, routes still registered but return 503 on use
- GitLab proxy strips unnecessary fields — clients get minimal DTOs (id, name, path, namespace_full_path for projects)
- Manual jobs deduplicated by first-seen name (GitLab returns newest-first, so first occurrence = latest run)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Admin CRUD and trigger proxy are complete; Phase 3 Plans 03-04 can implement frontend admin UI and user dashboard consuming these endpoints
- GET /api/actions already provides the data contract Phase 4 dashboard needs
- Audit log is fully populated; Phase 4 audit log viewer can query directly from the auditLog table

---
*Phase: 03-pipeline-proxy-and-admin*
*Completed: 2026-03-01*

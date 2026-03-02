---
phase: 05-gap-closure
plan: "01"
subsystem: backend
tags: [sse, permissions, security, api]
dependency_graph:
  requires: []
  provides: [permission-filtered-sse, notifyPermissionsChanged, categories-endpoint]
  affects: [backend/src/services/pipeline-poller.ts, backend/src/routes/actions.ts, backend/src/routes/admin/permissions.ts, backend/src/routes/admin/actions.ts]
tech_stack:
  added: []
  patterns: [SseClient interface with isAdmin+permittedActionIds, filter-at-broadcast pattern, notify-on-mutation pattern]
key_files:
  created: []
  modified:
    - backend/src/services/pipeline-poller.ts
    - backend/src/routes/actions.ts
    - backend/src/routes/admin/permissions.ts
    - backend/src/routes/admin/actions.ts
decisions:
  - "SseClient interface carries isAdmin boolean so admin clients bypass filter without separate lookup"
  - "permittedActionIds loaded at SSE connect time — avoids per-broadcast DB query overhead"
  - "notifyPermissionsChanged mutates client.permittedActionIds in-place — future broadcasts immediately use updated set"
  - "refreshUserSsePermissions called synchronously after audit log insert — fire-and-forget is acceptable (user may not be connected)"
  - "GET /categories registered before /:id to prevent Fastify param collision"
metrics:
  duration: "2 min"
  completed_date: "2026-03-02"
  tasks_completed: 2
  files_modified: 4
---

# Phase 05 Plan 01: SSE Permission Filtering and Categories Endpoint Summary

**One-liner:** Permission-filtered SSE broadcasts via SseClient interface with isAdmin/permittedActionIds fields, plus GET /api/admin/actions/categories for frontend combobox.

## What Was Built

### Task 1: SSE Permission Filtering

Closed the SSE permission leak where `broadcastStatusUpdate` sent status events to ALL connected users regardless of per-action permissions.

**pipeline-poller.ts changes:**
- Added `SseClient` interface: `{ send, isAdmin, permittedActionIds }`
- Changed `sseClients` from `Map<number, Set<sender fn>>` to `Map<number, Set<SseClient>>`
- Updated `broadcastStatusUpdate` to skip clients that are neither admin nor have the action in their `permittedActionIds`
- Added `notifyPermissionsChanged(userId, newPermittedIds)` export — updates client permission sets in-place and sends `{"type":"permissions-changed"}` event

**actions.ts changes:**
- Imports `SseClient` type from pipeline-poller
- SSE `/stream` handler now loads `permittedActionIds` from DB at connection time (or empty set for admins)
- Creates `SseClient` object and registers it (instead of raw sender function)
- Cleanup handler removes the `SseClient` object on disconnect

**permissions.ts changes:**
- Imports `notifyPermissionsChanged` from pipeline-poller
- Added `refreshUserSsePermissions(userId)` helper — re-queries DB for current permissions and calls `notifyPermissionsChanged`
- Called after grant (POST), revoke (DELETE), and bulk (POST /bulk) operations

### Task 2: GET /api/admin/actions/categories Endpoint

Added a new endpoint to support the frontend category combobox:

```
GET /api/admin/actions/categories
Response: ["CI/CD", "Deployment", "Testing"]  (sorted, distinct, non-null/non-empty)
```

- Uses `selectDistinct` with `isNotNull` filter
- Registered **before** `/:id` route to prevent Fastify param collision
- Added `isNotNull` to the drizzle-orm import

## Verification

- TypeScript: `tsc --noEmit` passes with no errors
- Docker: `docker compose build backend` succeeds

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check

### Created files exist
- No new files created — all changes are to existing files.

### Modified files verified
- `backend/src/services/pipeline-poller.ts` — SseClient interface, updated sseClients type, filtered broadcastStatusUpdate, notifyPermissionsChanged export
- `backend/src/routes/actions.ts` — SseClient registration, permittedActionIds loading
- `backend/src/routes/admin/permissions.ts` — notifyPermissionsChanged import, refreshUserSsePermissions helper, calls after mutations
- `backend/src/routes/admin/actions.ts` — /categories route with isNotNull filter

### Commits
- 903f460: feat(05-01): permission-filtered SSE broadcasts and notifyPermissionsChanged
- 4248f35: feat(05-01): add GET /api/admin/actions/categories endpoint

## Self-Check: PASSED

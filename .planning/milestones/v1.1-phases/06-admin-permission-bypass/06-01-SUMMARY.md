---
phase: "06-admin-permission-bypass"
plan: "01"
subsystem: "backend"
tags: ["admin", "permission-bypass", "session-invalidation", "auth"]
dependency_graph:
  requires: []
  provides:
    - "Admin bypass for GET /api/actions (all actions including inactive)"
    - "Admin bypass for POST /api/actions/:id/trigger (no permission row required)"
    - "Self-demotion guard on PATCH /api/admin/users/:id"
    - "Session invalidation on admin demotion via sessionStore.destroyByUserId"
    - "Admin user filtering from GET /api/admin/permissions/action/:actionId"
  affects:
    - "frontend/src/pages/DashboardPage.tsx (receives is_active field for muted cards)"
    - "frontend/src/pages/admin/AdminPermissionsPage.tsx (admin users no longer in list)"
tech_stack:
  added: []
  patterns:
    - "isAdmin = Boolean(request.session.is_admin) session flag check"
    - "Action existence + is_active check before permission/admin bypass"
    - "Session invalidation reuses sessionStore.destroyByUserId pattern"
key_files:
  created:
    - path: "backend/src/routes/actions.test.ts"
      purpose: "Behavior tests for admin bypass in GET and POST trigger endpoints"
    - path: "backend/src/routes/admin/users.test.ts"
      purpose: "Behavior tests for self-demotion guard and session invalidation"
    - path: "backend/src/routes/admin/permissions.test.ts"
      purpose: "Behavior tests for admin user filtering in action permission list"
  modified:
    - path: "backend/src/routes/actions.ts"
      purpose: "Admin bypass: GET returns all actions; POST trigger skips permission row for admin"
    - path: "backend/src/routes/admin/users.ts"
      purpose: "Self-demotion guard + session invalidation on demotion"
    - path: "backend/src/routes/admin/permissions.ts"
      purpose: "Filter admin users from action permission list (is_admin=0 WHERE clause)"
decisions:
  - "Admin GET /api/actions uses separate query branch (no inner join) rather than conditional WHERE — cleaner and avoids complex OR with NULL join"
  - "Action existence + is_active check runs BEFORE admin bypass in POST trigger — inactive actions cannot be triggered by anyone including admins"
  - "Session invalidation on demotion placed alongside existing deactivation invalidation block for consistency"
  - "Self-demotion guard placed before config-protected guard to fail fast on most common operator error"
metrics:
  duration: "3 minutes"
  completed_date: "2026-03-02"
  tasks_completed: 2
  files_modified: 3
  files_created: 3
requirements_completed:
  - id: ADMIN-01
    evidence: "Admin GET /api/actions returns all actions via separate query branch (no permission join)"
  - id: ADMIN-02
    evidence: "Admin GET /api/actions returns both active and inactive actions (no is_active filter)"
  - id: ADMIN-03
    evidence: "Session invalidation via sessionStore.destroyByUserId on demotion + self-demotion guard"
---

# Phase 6 Plan 01: Admin Permission Bypass Backend Summary

**One-liner:** Admin session flag bypasses permission join for actions GET/trigger with session destruction on demotion and admin filtering from permission lists.

## What Was Built

### Task 1: Admin bypass in GET /api/actions and POST /api/actions/:id/trigger

**GET /api/actions** (`backend/src/routes/actions.ts`):
- Added `const isAdmin = Boolean(request.session.is_admin)` at handler start
- Admin branch: `db.select(selectedColumns).from(actions).all()` — no inner join on `userActionPermissions`, no `is_active` filter. Returns ALL actions including inactive
- Non-admin branch: unchanged — inner join + `is_active = 1` filter
- Both branches return identical column shape (same `selectedColumns` object)

**POST /api/actions/:id/trigger** (`backend/src/routes/actions.ts`):
- Restructured order: load action FIRST, check `is_active`, THEN branch on admin vs non-admin
- Admin path: skips permission row check entirely, falls through to GitLab trigger
- Non-admin path: permission row check unchanged (403 if missing)
- `is_active !== 1` returns 404 for BOTH admin and non-admin — admin bypass does not allow triggering inactive actions

### Task 2: Self-demotion guard, session invalidation, admin filtering

**PATCH /api/admin/users/:id** (`backend/src/routes/admin/users.ts`):
- Added self-demotion guard BEFORE config-protected check:
  ```typescript
  if (is_admin === false && userId === request.session.user_id) {
    return reply.status(400).send({ error: 'Cannot remove your own admin role' });
  }
  ```
- Added session invalidation on demotion (after DB update, alongside existing deactivation block):
  ```typescript
  if (is_admin === false) {
    sessionStore.destroyByUserId(userId);
  }
  ```
  Uses target `userId` (not `request.session.user_id`) — performing admin's session is untouched

**GET /api/admin/permissions/action/:actionId** (`backend/src/routes/admin/permissions.ts`):
- Added `ne` import from drizzle-orm (using `eq(users.is_admin, 0)` in AND clause)
- WHERE clause extended to `and(eq(userActionPermissions.action_id, actionId), eq(users.is_admin, 0))`
- Admin users excluded from individual permission rows — frontend will show "All admin users" group entry instead

## Verification

All 8 verification criteria met:

1. Admin GET /api/actions returns both active and inactive actions — admin branch returns all without filter
2. Admin POST /api/actions/:id/trigger succeeds without permission row — permission check skipped for admin
3. Admin POST /api/actions/:id/trigger returns 404 for inactive action — is_active check runs before admin bypass
4. Non-admin GET /api/actions unchanged — non-admin branch uses existing inner join + is_active=1
5. Non-admin POST trigger without permission returns 403 — non-admin path unchanged
6. Self-demotion returns 400 — guard at line 107 in users.ts
7. Demoting another user destroys their sessions — `sessionStore.destroyByUserId(userId)` called when `is_admin === false`
8. GET /api/admin/permissions/action/:actionId excludes admin users — `eq(users.is_admin, 0)` WHERE filter

## Test Results

58 tests passing across 8 test files (13 new tests added in this plan).

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check

- [x] `backend/src/routes/actions.ts` — modified
- [x] `backend/src/routes/admin/users.ts` — modified
- [x] `backend/src/routes/admin/permissions.ts` — modified
- [x] `backend/src/routes/actions.test.ts` — created
- [x] `backend/src/routes/admin/users.test.ts` — created
- [x] `backend/src/routes/admin/permissions.test.ts` — created
- [x] Commit b97941c: feat(06-01): add admin bypass to actions GET and POST trigger
- [x] Commit a6c8dea: feat(06-01): add self-demotion guard, session invalidation, and admin filtering

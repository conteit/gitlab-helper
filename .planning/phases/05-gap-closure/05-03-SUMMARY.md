---
phase: 05-gap-closure
plan: 03
subsystem: frontend-admin
tags: [admin, permissions, password-reset, sse, ui]
dependency_graph:
  requires: ["05-01", "05-02"]
  provides: ["admin-password-reset-ui", "action-permission-panel", "sse-permissions-changed"]
  affects: ["frontend/src/pages/admin/AdminUsersPage.tsx", "frontend/src/pages/admin/AdminActionsPage.tsx", "frontend/src/hooks/useActionStream.ts", "frontend/src/pages/DashboardPage.tsx"]
tech_stack:
  added: []
  patterns: ["modal-dialog", "flatMap-table-rows", "ref-stable-callback", "optimistic-ui"]
key_files:
  created: []
  modified:
    - frontend/src/pages/admin/AdminUsersPage.tsx
    - frontend/src/pages/admin/AdminActionsPage.tsx
    - frontend/src/hooks/useActionStream.ts
    - frontend/src/pages/DashboardPage.tsx
decisions:
  - "ResetPasswordDialog uses clipboard API with graceful fallback — shows generated password inline if clipboard unavailable"
  - "ActionPermissionPanel uses flatMap pattern (same as AdminUsersPage PermissionPanel) for table row injection"
  - "Permission count on AdminActionsPage tracked locally — set when panel opens, updated optimistically on toggle; no backend change needed"
  - "useActionStream onPermissionsChanged follows same ref pattern as onUpdate — one EventSource per mount, callback always current"
  - "Bulk grant/revoke on ActionPermissionPanel uses sequential per-row fetches (acceptable at admin-only volume)"
metrics:
  duration: 10
  completed_date: "2026-03-02"
  tasks: 2
  files_modified: 4
---

# Phase 5 Plan 03: Admin Frontend UX Gaps Summary

**One-liner:** Admin password reset dialog with clipboard copy, high-contrast status badges, permission panels with search on both admin pages, and SSE permissions-changed handler wired to dashboard refetch.

## What Was Built

### Task 1: AdminUsersPage Enhancements (commit 535e0c6)

**Password Reset Dialog (`ResetPasswordDialog`):**
- Modal dialog rendered via fixed-position overlay when admin clicks Key icon on a local user row
- Key icon button only visible for `auth_source === 'local'` users — LDAP users excluded
- Two reset modes:
  - Generate (random): calls `POST /api/auth/reset-password/:id` with `{ mode: 'random' }`, copies `temporary_password` to clipboard via `navigator.clipboard.writeText`. If clipboard fails, shows password inline in a `<code>` block with "copy manually" instruction
  - Manual reset: password text input (`type="text"` so admin sees what they type), disabled submit if empty, calls same endpoint with `{ mode: 'manual', password }`
- Loading state disables all buttons during API call
- Success auto-closes dialog after brief delay

**Badge Contrast Fix:**
- `success` variant: `bg-green-100 text-green-800` → `bg-green-600 text-white`
- `danger` variant: `bg-red-100 text-red-800` → `bg-red-600 text-white`
- Verified these variants are only used for Active/Inactive status on this page; no other usages broken

**Permission Panel Search:**
- Added `permSearch` state and `<input placeholder="Search actions...">` above checkbox list
- Filters displayed actions case-insensitively; shows "No actions match your search" when empty
- Search cleared when panel closes

**Permission Count Live Update:**
- Already in place via `onPermissionCountChange` callback using `setUsers(prev => prev.map(...))`
- Confirmed working: count increments/decrements on each checkbox toggle without full refetch

### Task 2: AdminActionsPage PermissionPanel + SSE (commit e2eeb82)

**ActionPermissionPanel Component:**
- Expandable per-action row using `flatMap` pattern (consistent with AdminUsersPage)
- On mount: fetches `GET /api/admin/users` and `GET /api/admin/permissions/action/:actionId` in parallel
- Renders all users as checkboxes; inactive users shown with `opacity-60` and "(inactive)" label, but still checkable (supports pre-assignment before reactivation)
- Search filter: `<input placeholder="Search users...">` filters by username and display_name
- Select All / Deselect All buttons (sequential per-row fetches)
- Optimistic checkbox toggle: updates local `grantedIds` Set immediately, calls `onCountChange(+1/-1)` to update parent table row count

**Users Column:**
- New "Users" column added to AdminActionsPage table
- Displays permission count after panel opens (via `onCountSet` callback setting it from API response)
- Shows "—" (em dash) until panel has been opened for that action

**useActionStream.ts — permissions-changed handler:**
- Added optional second parameter: `onPermissionsChanged?: () => void`
- Captured via `onPermissionsChangedRef` (same ref pattern as `onUpdateRef`) — no new EventSource created
- `onmessage` handler: checks `data.type === 'permissions-changed'` first, calls callback and returns; otherwise processes as `StatusUpdateEvent`

**DashboardPage.tsx — wiring:**
- `handlePermissionsChanged` callback defined with `useCallback` — calls `fetch('/api/actions')` and `setActions(data)` to refresh user's visible action list
- Passed as second argument to `useActionStream`
- When admin grants/revokes a connected user's permissions, dashboard updates automatically without page refresh

## Deviations from Plan

None - plan executed exactly as written.

## Self-Check

- [x] frontend/src/pages/admin/AdminUsersPage.tsx — modified (commit 535e0c6)
- [x] frontend/src/pages/admin/AdminActionsPage.tsx — modified (commit e2eeb82)
- [x] frontend/src/hooks/useActionStream.ts — modified (commit e2eeb82)
- [x] frontend/src/pages/DashboardPage.tsx — modified (commit e2eeb82)
- [x] TypeScript compiles with no errors (confirmed twice via `tsc --noEmit`)

## Self-Check: PASSED

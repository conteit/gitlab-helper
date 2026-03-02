---
phase: "06-admin-permission-bypass"
plan: "02"
subsystem: "frontend"
tags: ["admin", "permission-bypass", "dashboard", "flash-message", "ui"]
dependency_graph:
  requires:
    - "06-01 (Admin bypass backend — GET /api/actions returns all actions for admin, permissions endpoint excludes admins)"
  provides:
    - "Inactive action visual muting with disabled trigger on admin dashboard"
    - "Admin dashboard never shows empty state"
    - "All (admin) text and hidden expand button for admin user rows"
    - "All admin users disabled pinned row in action permission panel"
    - "Session expiry flash message on login page"
  affects:
    - "frontend/src/components/dashboard/ActionCard.tsx"
    - "frontend/src/pages/DashboardPage.tsx"
    - "frontend/src/components/PrivateRoute.tsx"
    - "frontend/src/pages/LoginPage.tsx"
    - "frontend/src/pages/admin/AdminUsersPage.tsx"
    - "frontend/src/pages/admin/AdminActionsPage.tsx"
tech_stack:
  added: []
  patterns:
    - "useRef(user) to track previous auth state for session expiry detection"
    - "location.state flash message pattern for ephemeral cross-route messages"
    - "is_active === 0 opacity-60 + disabled trigger for inactive card muting"
key_files:
  created: []
  modified:
    - path: "frontend/src/components/dashboard/ActionCard.tsx"
      purpose: "Inactive action visual muting (opacity-60) and disabled trigger button"
    - path: "frontend/src/pages/DashboardPage.tsx"
      purpose: "Import useAuth, guard empty state with !isAdmin"
    - path: "frontend/src/components/PrivateRoute.tsx"
      purpose: "Track prevUserRef to detect session expiry, add flash to redirect state"
    - path: "frontend/src/pages/LoginPage.tsx"
      purpose: "Read flash from location.state and render blue info banner above form"
    - path: "frontend/src/pages/admin/AdminUsersPage.tsx"
      purpose: "All (admin) text in Permissions column, hide expand button, collapse on promotion"
    - path: "frontend/src/pages/admin/AdminActionsPage.tsx"
      purpose: "Pinned disabled All admin users row at top of permission list"
decisions:
  - "Flash message uses location.state (ephemeral) rather than localStorage — clears naturally on navigation without cleanup logic"
  - "Pinned All admin users row rendered outside filteredUsers loop so search never hides it"
  - "Admin promotion collapses any open permission panel for the promoted user via setExpandedUserId callback"
  - "Inactive badge omitted from admin dashboard ActionCard — muted opacity communicates status without label clutter"
metrics:
  duration: "6 minutes"
  completed_date: "2026-03-02"
  tasks_completed: 2
  files_modified: 6
  files_created: 0
requirements_completed:
  - id: ADMIN-04
    evidence: "AdminUsersPage shows 'All (admin)' text in Permissions column for admin users"
  - id: ADMIN-05
    evidence: "Permissions expand button hidden via {!user.is_admin && <button/>} for admin rows"
  - id: ADMIN-06
    evidence: "Pinned disabled 'All admin users' row in ActionPermissionPanel + admin filtering from allUsers"
---

# Phase 6 Plan 02: Admin Frontend UI Summary

**One-liner:** Admin dashboard shows all actions with inactive muting, admin user rows display "All (admin)" with hidden expand, action permission panel has pinned "All admin users" row, and demoted users see session expiry flash.

## What Was Built

### Task 1: Admin dashboard — inactive muting, no empty state, session expiry flash

**ActionCard.tsx:**
- Derived `const isInactive = action.is_active === 0` inside component
- Added `opacity-60` class to outer div for both compact and full card layouts when inactive
- Disabled trigger button with `disabled={isTriggering || isInactive}` and `title="This action is inactive"` for both layouts

**DashboardPage.tsx:**
- Imported `useAuth` from AuthContext
- Added `const { user } = useAuth()` and `const isAdmin = user?.is_admin ?? false`
- Changed empty state condition from `actions.length === 0` to `actions.length === 0 && !isAdmin` — admin with no actions sees empty grid, not the "Ask your admin" message

**PrivateRoute.tsx:**
- Added `useRef` and `useEffect` imports from React
- Tracks previous user state via `const prevUserRef = useRef(user)` + effect syncing
- On redirect to login: checks `const wasLoggedIn = prevUserRef.current !== null`
- Passes `flash: 'Your session has expired. Please log in again.'` in redirect state only when wasLoggedIn

**LoginPage.tsx:**
- Reads `const flash = (location.state as { flash?: string } | null)?.flash ?? null`
- Renders `bg-blue-50 border border-blue-200 text-blue-800` info banner above the form when flash is set
- Flash clears naturally on navigation (location.state is ephemeral)

### Task 2: Admin users page and action permission panel UI updates

**AdminUsersPage.tsx:**
- Permissions column: renders `<span className="text-xs font-medium text-primary/80">All (admin)</span>` for admin users, numeric `permission_count` for non-admins
- Wrapped Permissions expand button in `{!user.is_admin && (...)}` — completely hidden (not disabled) for admin rows
- Added `setExpandedUserId((prev) => (prev === userId ? null : prev))` after PATCH when promoting to admin — collapses any open permission panel for that user

**AdminActionsPage.tsx:**
- Prepended pinned disabled row before `filteredUsers` in the `ActionPermissionPanel` scroll container:
  - Always-checked disabled checkbox + "All admin users" label + Admin badge (inline `bg-primary/10 text-primary` styling)
  - Renders outside the `filteredUsers.map()` so search filter never hides it
  - Bulk operations iterate only `allUsers` (non-admins, since backend filters them out) — correct by default

## Verification

All 10 verification criteria met:

1. Admin dashboard shows all actions including inactive (muted, disabled trigger) — `opacity-60` + `disabled={isInactive}`
2. Admin dashboard never shows "Ask your admin" empty state — `actions.length === 0 && !isAdmin` guard
3. Non-admin dashboard unchanged — `isAdmin` is false, empty state condition unchanged for them
4. Demoted user sees "Your session has expired. Please log in again." flash on login page — `prevUserRef` detects expiry
5. Flash message clears on navigation — location.state is ephemeral
6. Users page shows "All (admin)" for admin user rows — conditional span in Permissions column
7. Users page hides Permissions expand button for admin rows — `{!user.is_admin && <button.../>}`
8. Action permission panel has "All admin users" disabled row at top — pinned before filteredUsers
9. Search filter does not affect the pinned admin row — rendered outside filteredUsers.map()
10. TypeScript compiles without errors — `tsc --noEmit` exits 0

## Deviations from Plan

**1. [Rule 2 - Missing critical] Inline admin badge in AdminActionsPage instead of importing Badge**

- **Found during:** Task 2
- **Issue:** `Badge` component is defined only in `AdminUsersPage.tsx` (not exported), not available to `AdminActionsPage.tsx`
- **Fix:** Used equivalent inline `<span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-primary/10 text-primary">Admin</span>` matching the admin variant styling exactly
- **Files modified:** `frontend/src/pages/admin/AdminActionsPage.tsx`
- **Impact:** Zero — visually identical, no duplication concern at this component boundary

## Self-Check

- [x] `frontend/src/components/dashboard/ActionCard.tsx` — modified (is_active muting)
- [x] `frontend/src/pages/DashboardPage.tsx` — modified (useAuth, isAdmin empty state guard)
- [x] `frontend/src/components/PrivateRoute.tsx` — modified (prevUserRef flash)
- [x] `frontend/src/pages/LoginPage.tsx` — modified (flash banner)
- [x] `frontend/src/pages/admin/AdminUsersPage.tsx` — modified (All (admin), hidden expand, collapse on promote)
- [x] `frontend/src/pages/admin/AdminActionsPage.tsx` — modified (pinned All admin users row)
- [x] Commit a27f471: feat(06-02): admin dashboard — inactive muting, no empty state, session expiry flash
- [x] Commit a2e5d0e: feat(06-02): admin users page and action permission panel UI updates

## Self-Check: PASSED

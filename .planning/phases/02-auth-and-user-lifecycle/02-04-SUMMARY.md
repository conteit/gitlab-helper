---
phase: 02-auth-and-user-lifecycle
plan: 04
subsystem: ui
tags: [react, tailwind, react-router, lucide-react, typescript]

# Dependency graph
requires:
  - phase: 02-auth-and-user-lifecycle
    plan: 03
    provides: AuthContext (useAuth, AuthProvider), PrivateRoute guard, React Router v7 setup, LoginPage, RegisterPage

provides:
  - AppLayout component with sticky header and UserMenu for all protected pages
  - UserMenu dropdown with conditional Change Password link (local users only) and logout
  - ChangePasswordPage handling both forced (must_change_password) and voluntary flows
  - DashboardPage with zero-permission empty state
  - Route tree: PrivateRoute > AppLayout > DashboardPage / ChangePasswordPage

affects:
  - Phase 3+ (user sees full navigation chrome on all protected pages)
  - Phase 4 (DashboardPage will be enhanced with action cards)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Click-outside handler via useRef + mousedown event listener for dropdown menus"
    - "Forced password change interstitial via PrivateRoute redirect + hidden cancel link"
    - "Conditional UI based on auth_source (local vs ldap)"

key-files:
  created:
    - frontend/src/components/layout/AppLayout.tsx
    - frontend/src/components/layout/UserMenu.tsx
    - frontend/src/pages/ChangePasswordPage.tsx
    - frontend/src/pages/DashboardPage.tsx
  modified:
    - frontend/src/App.tsx

key-decisions:
  - "UserMenu uses relative-positioned div with click-outside handler instead of Radix dropdown — simpler, no new dependency"
  - "AppLayout inserted as a nested route under PrivateRoute so header is only shown on protected pages"
  - "ChangePasswordPage reads user.must_change_password from AuthContext to determine forced vs voluntary mode"

patterns-established:
  - "Layout component as nested route: PrivateRoute > AppLayout > page content via Outlet nesting"
  - "Conditional nav items based on auth_source — LDAP users see no Change Password link"
  - "refetch() called after successful password change to update AuthContext state"

requirements-completed: [AUTH-02, AUTH-03, AUTH-05, AUTH-08]

# Metrics
duration: 7min
completed: 2026-03-01
---

# Phase 2 Plan 04: Frontend App Shell Summary

**React app shell with sticky header, user dropdown (logout + conditional change-password), forced password change interstitial, and zero-permission dashboard empty state**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-01T11:34:36Z
- **Completed:** 2026-03-01T11:41:00Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- AppLayout and UserMenu provide consistent navigation chrome on all protected pages with click-outside dropdown
- UserMenu conditionally shows "Change Password" link only for local users (hidden for LDAP) using auth_source from AuthContext
- ChangePasswordPage handles both forced flow (banner, no cancel, auto-navigate on success) and voluntary flow (success message, cancel link)
- DashboardPage shows zero-permission empty state with Inbox icon and "Ask your admin to grant you access" message
- App.tsx route tree correctly nests PrivateRoute > AppLayout > page routes via Outlet

## Task Commits

Each task was committed atomically:

1. **Task 1: AppLayout with header and UserMenu dropdown** - `64adb7a` (feat)
2. **Task 2: ChangePasswordPage, DashboardPage empty state, and route wiring** - `c7102a0` (feat)

## Files Created/Modified
- `frontend/src/components/layout/AppLayout.tsx` - Sticky header with app name link and UserMenu, full-height flex layout with Outlet
- `frontend/src/components/layout/UserMenu.tsx` - Dropdown with username display, conditional Change Password link, logout button, click-outside close
- `frontend/src/pages/ChangePasswordPage.tsx` - Password change form with current/new/confirm fields, forced vs voluntary modes
- `frontend/src/pages/DashboardPage.tsx` - Zero-permission empty state with Inbox icon and friendly message
- `frontend/src/App.tsx` - Updated route tree: PrivateRoute > AppLayout > DashboardPage / ChangePasswordPage

## Decisions Made
- UserMenu uses a relative-positioned div with a click-outside mousedown listener rather than a Radix UI dropdown component — keeps it simple with no new dependency
- AppLayout is a nested route under PrivateRoute (not a top-level wrapper) so the header is only shown on authenticated pages
- ChangePasswordPage checks user.must_change_password from AuthContext to switch between forced and voluntary modes — no extra URL params needed

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Frontend auth experience is complete: login, register, logout, forced password change, voluntary password change
- DashboardPage empty state is ready; will be enhanced in Phase 4 with action cards
- All protected routes have consistent navigation chrome via AppLayout

---
*Phase: 02-auth-and-user-lifecycle*
*Completed: 2026-03-01*

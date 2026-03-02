---
phase: 03-pipeline-proxy-and-admin
plan: "04"
subsystem: ui
tags: [react, react-router, tailwind, lucide, admin, rbac]

# Dependency graph
requires:
  - phase: 03-02
    provides: Backend admin CRUD routes for actions, GitLab discovery proxy, user trigger endpoint

provides:
  - Admin route guard (AdminRoute) redirecting non-admins to /
  - Admin area layout with left sidebar navigation (Actions, Users, Audit Log)
  - Admin link in AppLayout header for admin users only
  - Actions list page with usage stats, type/status badges, relative timestamps, edit/delete
  - Action create/edit form with debounced GitLab project search, schedule/job picker, test trigger
  - Placeholder AdminUsersPage and AdminAuditLogPage ready for Plan 05

affects: [03-05, 03-06]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - AdminRoute wraps admin pages inside PrivateRoute > AppLayout for layered auth guard
    - Debounced search hook (useDebounce) for GitLab project autocomplete
    - Relative timestamps via Intl.RelativeTimeFormat with absolute ISO on hover title
    - Controlled dropdown with outside-click detection using useRef + document.addEventListener

key-files:
  created:
    - frontend/src/components/AdminRoute.tsx
    - frontend/src/pages/admin/AdminLayout.tsx
    - frontend/src/pages/admin/AdminActionsPage.tsx
    - frontend/src/pages/admin/AdminActionFormPage.tsx
    - frontend/src/pages/admin/AdminUsersPage.tsx
    - frontend/src/pages/admin/AdminAuditLogPage.tsx
  modified:
    - frontend/src/App.tsx
    - frontend/src/components/layout/AppLayout.tsx

key-decisions:
  - "AdminRoute checks isLoading before redirecting — avoids flash redirect while auth state resolves"
  - "AdminLayout uses fixed sidebar on lg screens with hamburger toggle on mobile via Tailwind responsive classes"
  - "Admin header link uses Shield icon with muted text styling — visible but not primary CTA"
  - "ProjectSearch clears selected project on text edit — prevents stale project ID after user changes input"
  - "Test trigger button only rendered in edit mode (when action already has an ID) — POST /api/actions/:id/trigger"
  - "Job deduplication by name in AdminActionFormPage — GitLab returns multiple job records per name across refs"

patterns-established:
  - "Pattern 1: Admin route guard composes after PrivateRoute — same layering as PrivateRoute itself"
  - "Pattern 2: Placeholder pages created at final import path so future plans replace content without touching App.tsx"

requirements-completed: [ADMN-01, ADMN-02, PIPE-05]

# Metrics
duration: 4min
completed: 2026-03-01
---

# Phase 3 Plan 04: Admin Frontend — Layout, Actions List, and Action Form Summary

**React admin area with route guard, sidebar nav, action CRUD table with usage stats, and action form with debounced GitLab project/schedule/job discovery**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-01T16:11:14Z
- **Completed:** 2026-03-01T16:14:45Z
- **Tasks:** 2
- **Files modified:** 8

## Accomplishments
- AdminRoute guard redirects non-admin users to `/` — composes cleanly inside PrivateRoute > AppLayout
- AdminLayout with responsive left sidebar (fixed on lg, hamburger on mobile) and Shield-accented header
- AppLayout updated with conditional Admin link (Shield icon) visible only when `user.is_admin`
- Actions list page with type badges (Schedule/Manual Job), status badges, relative timestamps with absolute on hover, edit/delete controls
- Action form handles both create (POST) and edit (PATCH) with GitLab project autocomplete (debounced 300ms), schedule/job pickers auto-loading on project selection, and test trigger button in edit mode

## Task Commits

Each task was committed atomically:

1. **Task 1: Admin route guard, layout, and routing setup** - `59918a8` (feat)
2. **Task 2: Admin actions list and action form with GitLab discovery** - `ba74090` (feat)

**Plan metadata:** (pending)

## Files Created/Modified
- `frontend/src/components/AdminRoute.tsx` - Admin-only route guard, redirects non-admin users to /
- `frontend/src/pages/admin/AdminLayout.tsx` - Left sidebar with Actions/Users/Audit Log nav, mobile hamburger toggle
- `frontend/src/pages/admin/AdminActionsPage.tsx` - Actions table with usage stats, badges, relative timestamps, edit/delete
- `frontend/src/pages/admin/AdminActionFormPage.tsx` - Create/edit form with project search, GitLab discovery, test trigger
- `frontend/src/pages/admin/AdminUsersPage.tsx` - Placeholder for Plan 05 (auto-upgraded by linter to fuller impl)
- `frontend/src/pages/admin/AdminAuditLogPage.tsx` - Placeholder for Plan 05
- `frontend/src/App.tsx` - Admin route group added inside PrivateRoute > AppLayout
- `frontend/src/components/layout/AppLayout.tsx` - Admin header link added for admin users

## Decisions Made
- AdminRoute checks `isLoading` before redirecting to avoid flash-redirect while auth resolves
- Admin sidebar uses `border-t-2 border-t-primary` plus Shield icon as subtle admin accent — not jarring
- ProjectSearch clears `gitlab_project_id` when user edits text — prevents stale ID mismatch
- Jobs deduplicated by name (GitLab returns multiple job records per name across different pipeline runs)
- Test trigger only available in edit mode (action must be saved first to have an ID for `POST /api/actions/:id/trigger`)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Admin area frontend complete — route guard, sidebar navigation, action list, and form all wired in
- AdminUsersPage and AdminAuditLogPage are placeholder stubs ready for Plan 05 to fill in
- All routes registered in App.tsx — Plan 05 only needs to replace stub content
- TypeScript compiles cleanly with no errors

---
*Phase: 03-pipeline-proxy-and-admin*
*Completed: 2026-03-01*

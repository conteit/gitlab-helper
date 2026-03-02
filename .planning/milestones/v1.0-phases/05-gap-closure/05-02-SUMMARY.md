---
phase: 05-gap-closure
plan: "02"
subsystem: ui
tags: [react, pwa, vite, workbox, combobox, typescript]

# Dependency graph
requires:
  - phase: 05-gap-closure plan 01
    provides: GET /api/admin/actions/categories endpoint

provides:
  - PWA navigateFallback correctly set to /offline.html for true offline support
  - Deduplicated relativeTime utility — single shared import in AdminActionsPage
  - CategoryCombobox component on action create/edit form with live suggestions

affects:
  - dashboard PWA offline experience
  - admin action form UX
  - code quality (no duplicate utility functions)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - CategoryCombobox follows ProjectSearch pattern (ref+useEffect click-outside, absolute dropdown, local filter over pre-fetched list)
    - Shared lib/relative-time.ts used by all components — no local duplicates

key-files:
  created: []
  modified:
    - frontend/vite.config.ts
    - frontend/src/pages/admin/AdminActionsPage.tsx
    - frontend/src/pages/admin/AdminActionFormPage.tsx

key-decisions:
  - "CategoryCombobox defined inline in AdminActionFormPage.tsx (same file as ProjectSearch) — no new file needed"
  - "Fetch categories on combobox mount, not on each keystroke — pre-fetched list locally filtered (simpler than debounced API)"
  - "Shared relativeTime (lib/relative-time.ts) accepts string only — call site in AdminActionsPage already null-guarded via ternary"

patterns-established:
  - "Combobox pattern: pre-fetch all options on mount, filter locally on input, absolute <ul> dropdown, click-outside ref handler"

requirements-completed:
  - DASH-04
  - DASH-06

# Metrics
duration: 8min
completed: 2026-03-02
---

# Phase 05 Plan 02: Frontend Gap Closure — Offline Fallback, relativeTime Dedup, Category Combobox Summary

**PWA offline.html navigateFallback fix, relativeTime deduplication, and searchable category combobox with API-backed suggestions on admin action form**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-03-02T00:00:00Z
- **Completed:** 2026-03-02T00:08:00Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- Fixed PWA `navigateFallback` from `/index.html` to `/offline.html` — browser now serves the real offline page when navigating while offline instead of a broken app shell
- Removed 17-line duplicate `relativeTime()` function from AdminActionsPage and replaced with import from shared `lib/relative-time.ts`
- Built `CategoryCombobox` component inline in AdminActionFormPage — fetches existing categories from `GET /api/admin/actions/categories` on mount, shows filtered dropdown suggestions as admin types, allows free-text new category entry

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix PWA navigateFallback and deduplicate relativeTime** - `537c2c6` (fix)
2. **Task 2: Category combobox on AdminActionFormPage** - `063f38f` (feat)

**Plan metadata:** (docs commit to follow)

## Files Created/Modified

- `frontend/vite.config.ts` - Changed `navigateFallback: '/index.html'` to `navigateFallback: '/offline.html'`
- `frontend/src/pages/admin/AdminActionsPage.tsx` - Removed local `relativeTime()` function, added `import { relativeTime } from '../../lib/relative-time'`
- `frontend/src/pages/admin/AdminActionFormPage.tsx` - Added `CategoryCombobox` component + `categories` state + fetch effect + replaced plain `<input>` category field

## Decisions Made

- `CategoryCombobox` defined inline in same file as `ProjectSearch` — keeps related UI patterns co-located, no new file needed
- Pre-fetch all category suggestions on mount (not debounced per keystroke) — category list is small and stable, local filtering is simpler and avoids API latency on typing
- Call site for `relativeTime` in AdminActionsPage already null-guarded via ternary `action.last_triggered_at ? relativeTime(...) : 'Never'` — no code change needed at call site

## Deviations from Plan

None — plan executed exactly as written. The `/api/admin/actions/categories` backend endpoint was already implemented in 05-01, confirming the dependency chain was correct.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- DASH-04 (category combobox) and DASH-06 (PWA offline fallback) are now complete
- Admins can create/edit actions with category suggestions from existing data
- Offline navigation correctly shows offline.html content
- Code deduplication complete — single shared relativeTime utility

---
*Phase: 05-gap-closure*
*Completed: 2026-03-02*

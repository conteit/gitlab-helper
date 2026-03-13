---
phase: 11-state-stores-health-bar
plan: "02"
subsystem: ui
tags: [react, zustand, tailwind, lucide, health-bar, polling]

requires:
  - phase: 11-01
    provides: useInstanceHealthStore with startPolling/stopPolling, health-helpers with StorageSnapshot/SidekiqSnapshot types

provides:
  - HealthBar fixed bottom status bar with role-scoped rendering
  - StorageGauge color-coded progress bar with last-scanned timestamp and manual refresh
  - SidekiqDot admin-only worker status dot with tooltip
  - CleanupButton with active cleanup spinner and admin navigation
  - HealthBarExpanded overlay panel with storage breakdown, top-3 projects, Sidekiq detail
  - HealthBarSkeleton shimmer loading placeholder
  - AppLayout polling lifecycle mount (startPolling on mount, stopPolling on unmount)
  - formatBytes utility for human-readable byte display

affects:
  - Phase 13 (cleanup flow — CleanupButton navigation target)
  - Phase 14 (artifact cleanup — CleanupButton and HealthBarExpanded active cleanup section)

tech-stack:
  added: []
  patterns:
    - "Individual Zustand selectors per field (not object selectors) to avoid v5 re-render issue"
    - "Polling lifecycle owned exclusively by AppLayout useEffect — single control point prevents duplicate timers"
    - "Fixed bottom health bar with pb-14 on main to prevent content overlap"
    - "Role-scoped rendering via useAuth().user.is_admin — admin sees Sidekiq dot and expand toggle, non-admin sees compact bar"
    - "Click-outside via document mousedown listener against panel ref"

key-files:
  created:
    - frontend/src/components/health-bar/HealthBar.tsx
    - frontend/src/components/health-bar/StorageGauge.tsx
    - frontend/src/components/health-bar/SidekiqDot.tsx
    - frontend/src/components/health-bar/CleanupButton.tsx
    - frontend/src/components/health-bar/HealthBarExpanded.tsx
    - frontend/src/components/health-bar/HealthBarSkeleton.tsx
    - frontend/src/lib/format-bytes.ts
  modified:
    - frontend/src/components/layout/AppLayout.tsx

key-decisions:
  - "HealthBar uses individual Zustand selectors per field (not object selectors) to avoid Zustand v5 subscription re-render issue"
  - "Polling lifecycle lives in AppLayout useEffect only — not in HealthBar — so there is a single mount/unmount control point per session"
  - "Non-admin CleanupButton is disabled with 'Coming soon' tooltip — cleanup flow deferred to Phase 13/14 per locked decision"
  - "Admin StorageGauge click navigates to /admin/monitoring — non-admin gauge is static (no navigation)"

patterns-established:
  - "Health bar component pattern: each sub-component subscribes directly to the store via individual selectors"
  - "Role gates in JSX: {isAdmin && <AdminOnlyComponent />} pattern used consistently"

requirements-completed: [HBAR-01, HBAR-02, HBAR-03, HBAR-04, HBAR-05, HBAR-06]

duration: 4min
completed: 2026-03-13
---

# Phase 11 Plan 02: Health Bar UI Summary

**Fixed bottom Health Bar with role-scoped Zustand store rendering, polling lifecycle in AppLayout, and 6 sub-components covering storage gauge, Sidekiq dot, cleanup button, and expanded overlay panel**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-03-13T21:25:18Z
- **Completed:** 2026-03-13T21:29:00Z
- **Tasks:** 2
- **Files modified:** 8 (7 created, 1 modified)

## Accomplishments
- 6 Health Bar components built — HealthBar, StorageGauge, SidekiqDot, CleanupButton, HealthBarExpanded, HealthBarSkeleton — all type-safe and role-scoped
- AppLayout wired with single polling lifecycle: startPolling(isAdmin) on mount, stopPolling on unmount, preventing the duplicate-timer bug from v1.2.1/v1.3.1
- StorageGauge shows color-coded utilization (green/amber/red), last-scanned relative timestamp, manual refresh with 30s cooldown
- HealthBarExpanded overlay panel with storage breakdown by type, top-3 projects, Sidekiq worker/backlog/latency detail, click-outside and Escape close
- Non-admin users see live storage gauge (not grey/Unavailable) — uses store's isAdmin-aware refreshStorage path

## Task Commits

Each task was committed atomically:

1. **Task 1: Health Bar component suite** - `2bdef6a` (feat)
2. **Task 2: AppLayout wiring + polling lifecycle mount** - `c0a15fb` (feat)

**Plan metadata:** (final docs commit — see below)

## Files Created/Modified
- `frontend/src/components/health-bar/HealthBar.tsx` - Top-level orchestrator with role-scoped rendering and expand toggle
- `frontend/src/components/health-bar/StorageGauge.tsx` - Color-coded storage progress bar with last-scanned label and refresh button
- `frontend/src/components/health-bar/SidekiqDot.tsx` - Admin-only status dot with worker/backlog/latency tooltip
- `frontend/src/components/health-bar/CleanupButton.tsx` - Active cleanup spinner or action button (admin nav / non-admin disabled)
- `frontend/src/components/health-bar/HealthBarExpanded.tsx` - Overlay panel with storage breakdown, top projects, Sidekiq detail, click-outside and Escape close
- `frontend/src/components/health-bar/HealthBarSkeleton.tsx` - Shimmer loading placeholder for initial load
- `frontend/src/lib/format-bytes.ts` - Human-readable byte formatting utility
- `frontend/src/components/layout/AppLayout.tsx` - Added polling lifecycle useEffect, HealthBar render, pb-14 on main

## Decisions Made
- Individual Zustand selectors used throughout (no object selectors) — avoids Zustand v5 re-render issue
- Polling lifecycle exclusively in AppLayout — keeps single control point per session for idempotency
- Non-admin CleanupButton disabled with "Coming soon" — deferred per locked decision to Phase 13/14
- formatBytes placed in `frontend/src/lib/format-bytes.ts` for reuse in cleanup UI later

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Health Bar is complete and functional; ready for Phase 12 (admin monitoring page) or Phase 13 (cleanup flow)
- CleanupButton's `/admin/monitoring` navigation target will be the Phase 13/14 entry point
- No blockers

## Self-Check: PASSED

All created files confirmed present. Both task commits (2bdef6a, c0a15fb) verified in git log. TypeScript: 0 errors. Frontend tests: 31/31 passed. Backend tests: 95/95 passed.

---
*Phase: 11-state-stores-health-bar*
*Completed: 2026-03-13*

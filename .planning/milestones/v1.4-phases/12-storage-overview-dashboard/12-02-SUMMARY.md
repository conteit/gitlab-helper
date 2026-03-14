---
phase: 12-storage-overview-dashboard
plan: 02
subsystem: ui
tags: [react, typescript, vitest, zustand, svg, storage, tailwind]

# Dependency graph
requires:
  - phase: 12-storage-overview-dashboard
    plan: 01
    provides: TYPE_LABELS, SEGMENT_COLORS from storage-labels.ts; GET /api/admin/monitoring/config endpoint
  - phase: 11-state-stores-health-bar
    provides: useInstanceHealthStore with StorageSnapshot; formatBytes utility
provides:
  - SVG donut chart component (StorageDonut) with 2% segment merge, free segment, center text, legend
  - AdminMonitoringPage shell with config fetch and placeholder sections
  - /admin/monitoring route registered in App router
  - "Storage" nav item in AdminLayout sidebar with HardDrive icon
affects: [12-03, future monitoring plans]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - SVG donut chart using stroke-dasharray/dashoffset starting at 12 o'clock (CIRCUMFERENCE/4 offset)
    - Pure exported computation function (computeDonutSegments) alongside React component for TDD-friendly testing
    - 2% threshold for small-segment merging into "other"; free segment only when limitBytes > totalBytes

key-files:
  created:
    - frontend/src/components/monitoring/StorageDonut.tsx
    - frontend/src/components/monitoring/StorageDonut.test.ts
    - frontend/src/pages/admin/AdminMonitoringPage.tsx
  modified:
    - frontend/src/pages/admin/AdminLayout.tsx
    - frontend/src/App.tsx

key-decisions:
  - "computeDonutSegments exported as named pure function so tests don't need DOM rendering — Vitest tests run fast without jsdom component mount"
  - "Legend shows all individual byType entries (not merged) for information fidelity; donut visually merges small segments into other"
  - "AdminMonitoringPage uses individual Zustand selectors per Phase 11 convention to avoid v5 re-render issue"

patterns-established:
  - "SVG donut pattern: pure computation function + React component in same file, pure function exported for unit tests"
  - "Placeholder section pattern: <section> with aria-labelledby heading and 'Coming soon' text for Plan 03 fill-in"

requirements-completed: [STOR-01, STOR-03]

# Metrics
duration: 3min
completed: 2026-03-14
---

# Phase 12 Plan 02: StorageDonut Component, AdminMonitoringPage Shell, and Route Wiring Summary

**SVG donut chart with 2% segment merge + free segment, wired to /admin/monitoring route via AdminLayout sidebar**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-14T05:36:48Z
- **Completed:** 2026-03-14T05:39:10Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Created `StorageDonut` SVG component with pure `computeDonutSegments` function — merges segments below 2% into "other", adds "free" segment when limit > usage, computes stroke-dasharray values starting at 12 o'clock
- TDD: all 7 unit tests pass covering zero-byte filtering, 2% merging, free segment conditions, dashArray sum, and all-zero guard
- Created `AdminMonitoringPage` that fetches config endpoint on mount, reads store with individual selectors, renders StorageDonut plus placeholder sections for TopProjects/Sidekiq/Cleanup (Plan 03)
- Added `HardDrive` "Storage" nav item to AdminLayout sidebar and registered `/admin/monitoring` route in App.tsx

## Task Commits

Each task was committed atomically:

1. **Task 1: StorageDonut component with segment computation and tests** - `9fde7d5` (feat)
2. **Task 2: AdminMonitoringPage and route + nav wiring** - `e72c5a7` (feat)

**Plan metadata:** (docs commit below)

_Note: Task 1 followed TDD — RED from missing module import, GREEN after implementing computeDonutSegments_

## Files Created/Modified
- `frontend/src/components/monitoring/StorageDonut.tsx` - SVG donut component + exported computeDonutSegments pure function
- `frontend/src/components/monitoring/StorageDonut.test.ts` - 7 unit tests for computeDonutSegments
- `frontend/src/pages/admin/AdminMonitoringPage.tsx` - Page shell with config fetch, StorageDonut, placeholder sections
- `frontend/src/pages/admin/AdminLayout.tsx` - Added HardDrive import + Storage nav item
- `frontend/src/App.tsx` - Added AdminMonitoringPage import + /admin/monitoring route

## Decisions Made
- Exported `computeDonutSegments` as a named pure function to enable Vitest unit testing without DOM — avoids React Testing Library overhead for pure math
- Legend deliberately shows all individual byType entries (unsorted above threshold), not the merged donut segments — gives full information even when small types are visually merged
- Individual Zustand selectors in AdminMonitoringPage (same pattern as Phase 11 HealthBar components) to avoid v5 re-render issue with object selectors

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Plan 03 can add TopProjectsBar inside the existing placeholder section in AdminMonitoringPage
- Plan 03 can add SidekiqPanel and CleanupSummary into their placeholder sections
- StorageDonut is fully functional and will update as the health store polls new data
- /admin/monitoring is accessible via the sidebar — admins can navigate there immediately

---
*Phase: 12-storage-overview-dashboard*
*Completed: 2026-03-14*

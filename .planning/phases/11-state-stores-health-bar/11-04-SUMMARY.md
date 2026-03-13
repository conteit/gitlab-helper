---
phase: 11-state-stores-health-bar
plan: "04"
subsystem: ui
tags: [react, hooks, zustand, health-bar, cooldown, relative-time]

requires:
  - phase: 11-state-stores-health-bar
    provides: "HealthBar components, StorageGauge, HealthBarExpanded, useRelativeTime hook, AppFooter"

provides:
  - "useRelativeTime that continuously updates via counter-in-deps timeout chain"
  - "StorageGauge refresh cooldown that re-enables button exactly at 30s via state timer"
  - "HealthBarExpanded click-outside that excludes the toggle button (ref-based exclusion)"
  - "AppFooter with pb-14 so version label is not hidden behind fixed health bar"

affects:
  - 11-state-stores-health-bar
  - 12-cleanup-ui

tech-stack:
  added: []
  patterns:
    - "Counter-in-deps pattern for self-scheduling timeouts (useState counter replaces stable setter in deps)"
    - "State-based cooldown via useEffect timer avoids stale computed values in render"
    - "Ref-based click-outside exclusion to prevent mousedown/click race on toggle buttons"

key-files:
  created: []
  modified:
    - frontend/src/hooks/useRelativeTime.ts
    - frontend/src/components/health-bar/StorageGauge.tsx
    - frontend/src/components/health-bar/HealthBar.tsx
    - frontend/src/components/health-bar/HealthBarExpanded.tsx
    - frontend/src/components/layout/AppFooter.tsx

key-decisions:
  - "useRelativeTime: counter state in deps (not setter) so each timeout schedules the next — setter is stable ref and never re-triggered the effect"
  - "StorageGauge cooldown: useState + useEffect timer rather than static Date.now() computation — static value never triggers re-render when 30s expires"
  - "HealthBarExpanded click-outside: toggleRef prop excludes toggle button so mousedown doesn't close panel before button click fires"
  - "AppFooter pb-14: footer padding clears fixed health bar without changing AppLayout sibling structure"

patterns-established:
  - "Self-scheduling timeout hook: use a counter state value in deps, not the setter (setter is always stable)"
  - "Cooldown UX: always use a state + timer, never compute from Date.now() at render time"

requirements-completed: [HBAR-04, HBAR-05]

duration: 2min
completed: 2026-03-13
---

# Phase 11 Plan 04: UI Interaction Bug Fixes Summary

**Fixed four UAT-reported interaction regressions: frozen relative time, permanent refresh cooldown, expand toggle re-opening panel, and footer hidden behind health bar**

## Performance

- **Duration:** ~2 min
- **Started:** 2026-03-13T23:28:12Z
- **Completed:** 2026-03-13T23:29:49Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- Fixed `useRelativeTime` hook: counter value in deps instead of stable setter ref — now schedules a self-perpetuating chain of timeouts that keeps relative time live-updating
- Fixed `StorageGauge` refresh cooldown: replaced static `Date.now()` comparison with `useState` + `useEffect` timer that fires a re-render exactly when 30s expires
- Fixed expand toggle/click-outside race: `HealthBar` creates `toggleRef`, passes it to `HealthBarExpanded`; click-outside handler excludes toggle button from check so mousedown no longer closes panel before click fires
- Fixed footer overlap: `AppFooter` gains `pb-14` so version label is not obscured by the fixed health bar (AppLayout sibling structure unchanged per CONTEXT.md locked decision)

## Task Commits

1. **Task 1: Fix useRelativeTime hook and StorageGauge refresh cooldown** - `6ded9ae` (fix)
2. **Task 2: Fix expand toggle, click-outside conflict, and footer overlap** - `7fe98d9` (fix)

## Files Created/Modified

- `frontend/src/hooks/useRelativeTime.ts` - Counter state in deps instead of setter ref; comment updated
- `frontend/src/components/health-bar/StorageGauge.tsx` - Added useState/useEffect imports; replaced static isOnCooldown with state-based timer
- `frontend/src/components/health-bar/HealthBar.tsx` - Added useRef import; toggleRef created and passed to HealthBarExpanded; ref attached to toggle button
- `frontend/src/components/health-bar/HealthBarExpanded.tsx` - Added toggleRef to props interface; click-outside handler excludes toggle button
- `frontend/src/components/layout/AppFooter.tsx` - Added pb-14 to footer element

## Decisions Made

- Counter state in deps (not setter): React's `useState` setter is always the same stable reference across renders, so putting it in deps doesn't re-run the effect. Using the counter value means each tick updates state, which changes the dep, which re-runs the effect and schedules the next timeout.
- State-based cooldown: Static `Date.now() - lastRefreshAttempt < 30_000` is computed at render time. With no state change after that render, React never re-renders to re-check, leaving the button permanently disabled. A `useEffect` with a `setTimeout` drives a state change precisely when needed.
- Ref exclusion for toggle: The standard fix for mousedown-before-click races in panels with toggle buttons is to pass the toggle ref and check it in the outside-click handler. No architectural change needed.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- All four UAT failures from tests 3, 5, and 8 are now resolved
- Phase 11 gap-closure plans (03 and 04) complete — Health Bar feature is production-ready
- Ready for Phase 12 (Cleanup UI) or re-running UAT against the full set of tests

---
*Phase: 11-state-stores-health-bar*
*Completed: 2026-03-13*

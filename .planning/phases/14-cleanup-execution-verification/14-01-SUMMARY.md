---
phase: 14-cleanup-execution-verification
plan: 01
subsystem: ui
tags: [zustand, react, typescript, sse, vitest, cleanup, artifacts]

# Dependency graph
requires:
  - phase: 13-artifact-explorer
    provides: GitLabArtifact type, useArtifactStore with selectedJobIds, CleanupPreviewPanel stub
  - phase: 11-state-stores-health-bar
    provides: useInstanceHealthStore.setActiveCleanup, module-level timer pattern
  - phase: 10-backend-proxy-api-foundation
    provides: cleanup-executor SSE event shapes, cleanup route contracts

provides:
  - GitLabJobArtifact (backend) and GitLabArtifact (frontend) with id field for GraphQL deletion
  - useCleanupStore Zustand store with full cleanup state machine (idle/confirming/running/complete/aborted)
  - SSE consumer wired to /api/admin/monitoring/cleanup/stream
  - shouldStopVerification and getNextPollIntervalMs exported pure helpers with 21 tests
  - ConfirmationModal component with all locked-decision requirements
  - CleanupPreviewPanel rewired to use ConfirmationModal instead of stub

affects:
  - 14-02 (cleanup progress view reads useCleanupStore.phase and progress)
  - 14-03 (verification panel reads useCleanupStore.verification)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Module-level refs pattern for SSE source and timers outside Zustand state"
    - "Open SSE before POST to avoid missing early events"
    - "CSV export on confirm (not on Start Cleanup) to avoid double-export on cancel+retry"
    - "shouldStopVerification / getNextPollIntervalMs exported as pure functions for testability"

key-files:
  created:
    - frontend/src/stores/useCleanupStore.ts
    - frontend/src/stores/useCleanupStore.test.ts
    - frontend/src/components/cleanup/ConfirmationModal.tsx
  modified:
    - backend/src/services/artifact-loader.ts
    - frontend/src/components/artifact-explorer/artifact-types.ts
    - frontend/src/components/artifact-explorer/CleanupPreviewPanel.tsx

key-decisions:
  - "CSV export fires on ConfirmationModal confirm click (not on Start Cleanup) to avoid double-export if user cancels and retries"
  - "SSE EventSource opened before POST /cleanup/start to avoid race condition with early batch:progress events"
  - "ConfirmationModal reads artifactCount/totalBytes from reactive Zustand selectors, not getState() snapshot"
  - "CleanupPreviewPanel hides when phase is running/complete/aborted — those phases own the UI"

patterns-established:
  - "SSE-before-POST ordering: open EventSource stream before triggering the action that generates events"
  - "Pure helper export pattern: shouldStopVerification/getNextPollIntervalMs exported from store file for Vitest testing without DOM"

requirements-completed: [CLEN-01, CLEN-02, CLEN-05]

# Metrics
duration: 4min
completed: 2026-03-14
---

# Phase 14 Plan 01: Cleanup Data Model + Store + ConfirmationModal Summary

**Artifact ID field added to backend and frontend types; useCleanupStore state machine with SSE consumer and verification polling; ConfirmationModal with destructive confirmation UI replacing Phase 13 stub**

## Performance

- **Duration:** ~4 min
- **Started:** 2026-03-14T12:45:02Z
- **Completed:** 2026-03-14T12:48:17Z
- **Tasks:** 2
- **Files modified:** 6

## Accomplishments

- Added `id: number` to `GitLabJobArtifact` (backend) and `GitLabArtifact` (frontend) — artifact IDs now flow end-to-end for GraphQL deletion
- Created `useCleanupStore` with full 5-phase state machine, SSE event consumer, verification polling with decreasing frequency, and `reset()` that invalidates artifact cache
- Exported `shouldStopVerification` and `getNextPollIntervalMs` as tested pure functions with 21 passing tests covering all edge cases including `expected=0` division-by-zero guard
- Built `ConfirmationModal` with project name, artifact count, total size, irreversibility warning, dynamic delete button label, accessibility attributes, Escape key and backdrop-click dismissal
- Rewired `CleanupPreviewPanel` to open `ConfirmationModal` via `useCleanupStore` — stub modal code fully removed

## Task Commits

Each task was committed atomically:

1. **Task 1: Extend artifact data model with IDs + create useCleanupStore with tested pure helpers** - `9b0b87a` (feat)
2. **Task 2: Build ConfirmationModal and rewire CleanupPreviewPanel** - `ff84768` (feat)

## Files Created/Modified

- `backend/src/services/artifact-loader.ts` — Added `id: number` to `GitLabJobArtifact` interface
- `frontend/src/components/artifact-explorer/artifact-types.ts` — Added `id: number` to `GitLabArtifact` interface
- `frontend/src/stores/useCleanupStore.ts` — New: Zustand store with cleanup state machine, SSE consumer, verification polling, pure helpers
- `frontend/src/stores/useCleanupStore.test.ts` — New: 21 tests for `shouldStopVerification` and `getNextPollIntervalMs`
- `frontend/src/components/cleanup/ConfirmationModal.tsx` — New: Pre-flight confirmation dialog
- `frontend/src/components/artifact-explorer/CleanupPreviewPanel.tsx` — Rewired to use `useCleanupStore` and `ConfirmationModal`

## Decisions Made

- CSV export fires on ConfirmationModal confirm (not on "Start Cleanup" click) per Phase 14 research pitfall #5 — avoids exporting twice if user cancels and retries
- SSE EventSource opened before POST /cleanup/start to avoid race condition with early `batch:progress` events
- `ConfirmationModal` reads `artifactCount` and `totalBytes` via reactive Zustand selectors (not `getState()` snapshot) for correct re-render behavior
- `CleanupPreviewPanel` hides the sticky bar when cleanup phase is `running`/`complete`/`aborted` — those states own the full UI

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Cleanup data model and state machine are established — Plan 14-02 can build the progress view reading `useCleanupStore.phase` and `useCleanupStore.progress`
- ConfirmationModal opens correctly when `cleanupPhase === 'confirming'`; `confirmCleanup()` action wires SSE and POSTs to backend
- All 115 frontend tests pass with no regressions

---
*Phase: 14-cleanup-execution-verification*
*Completed: 2026-03-14*

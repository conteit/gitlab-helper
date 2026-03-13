---
phase: 11-state-stores-health-bar
plan: "01"
subsystem: frontend-store,backend-api
tags: [zustand, health-bar, polling, storage, sidekiq, tdd]
dependency_graph:
  requires: []
  provides:
    - frontend/src/stores/useInstanceHealthStore.ts
    - frontend/src/stores/health-helpers.ts
    - backend/src/routes/monitoring-summary.ts
  affects:
    - backend/src/server.ts
tech_stack:
  added:
    - zustand v5 (frontend state management)
    - vitest v3 (frontend testing)
    - jsdom (test environment)
  patterns:
    - Module-level timer handles outside Zustand state (prevents re-renders and duplicate intervals)
    - Role-aware endpoint selection (admin vs non-admin fetch paths)
    - TDD red-green-refactor for pure helper functions
key_files:
  created:
    - frontend/src/stores/useInstanceHealthStore.ts
    - frontend/src/stores/health-helpers.ts
    - frontend/src/stores/health-helpers.test.ts
    - frontend/vitest.config.ts
    - backend/src/routes/monitoring-summary.ts
  modified:
    - backend/src/server.ts
    - frontend/package.json
decisions:
  - "Module-level timer handles prevent Zustand re-renders on interval set/clear — mirrors fix for v1.2.1/v1.3.1 incidents"
  - "buildStorageSummarySnapshot sets status=green (usedPercent=0) for non-admin path since no disk quota is tracked"
  - "refreshStorage cooldown uses lastRefreshAttempt epoch ms in state rather than a separate ref"
metrics:
  duration_seconds: 240
  completed_date: "2026-03-13"
  tasks_completed: 3
  files_created: 5
  files_modified: 2
---

# Phase 11 Plan 01: Instance Health Store & Storage Summary Endpoint Summary

**One-liner:** Zustand health store with idempotent polling lifecycle, role-aware storage fetch endpoints, and pure tested helpers using josdom/vitest.

## What Was Built

### Task 1: Backend storage summary endpoint for non-admin users
Created `backend/src/routes/monitoring-summary.ts` providing `GET /api/monitoring/storage-summary` — accessible to any authenticated user (not admin-only). Returns `{ totalBytes, projectCount, lastScannedAt }` aggregate. Registered in `server.ts` before action routes. Protects using `requireAuth` rather than `requireAdmin`.

### Task 2: Frontend Vitest setup + pure helper functions with tests (TDD)
Installed vitest and jsdom. Created `frontend/vitest.config.ts` with jsdom environment. Implemented pure helper functions in `health-helpers.ts`:
- `getStorageStatus`: green <60%, amber 60-79.9%, red >=80%
- `getSidekiqStatus`: red if backlog >1000 or latency >60s; amber if backlog >100 or load >80%; else green
- `buildStorageSnapshot`: aggregates admin project list — totalBytes, byType sums, top 3 by artifact size
- `buildSidekiqSnapshot`: sums busyWorkers/totalConcurrency from processes, backlog/maxLatency from queues
- `buildStorageSummarySnapshot`: non-admin path — totalBytes only, empty byType/topProjects

All 31 tests pass.

### Task 3: Zustand store with centralised polling lifecycle
Installed zustand v5. Created `useInstanceHealthStore` with:
- Module-level `_storageTimer`/`_sidekiqTimer` (NOT in reactive state) to prevent re-renders
- `startPolling(isAdmin)` with idempotency guard: `if (_storageTimer !== null || _sidekiqTimer !== null) return`
- Role-aware `refreshStorage`: admin path fetches full project list; non-admin fetches summary
- `refreshStorage` skip logic: `activeCleanup !== null` (cleanup suspension) and 30s cooldown
- `refreshSidekiq` only called when isAdmin — non-admins never poll Sidekiq
- `stopPolling` clears both intervals and nulls handles

## Deviations from Plan

None — plan executed exactly as written.

## Verification Results

- `frontend/vitest run`: 31/31 tests pass
- `frontend/tsc --noEmit`: 0 errors
- `backend/tsc --noEmit`: 0 errors
- `backend/vitest run`: 95/95 tests pass

## Self-Check: PASSED

Files confirmed present:
- FOUND: frontend/src/stores/useInstanceHealthStore.ts
- FOUND: frontend/src/stores/health-helpers.ts
- FOUND: frontend/src/stores/health-helpers.test.ts
- FOUND: frontend/vitest.config.ts
- FOUND: backend/src/routes/monitoring-summary.ts

Commits confirmed:
- e4ddc3f — feat(11-01): add non-admin storage summary endpoint
- 35405a4 — test(11-01): add failing tests for health helper functions
- d4a817b — feat(11-01): implement health helper pure functions
- fbba991 — feat(11-01): implement useInstanceHealthStore Zustand store

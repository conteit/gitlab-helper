---
phase: 11-state-stores-health-bar
plan: "03"
subsystem: frontend-health-bar
tags: [bug-fix, sidekiq, storage-gauge, data-layer]
dependency_graph:
  requires: []
  provides: [flat-sidekiq-interface, absolute-storage-status]
  affects: [health-bar-display, sidekiq-dot, storage-gauge]
tech_stack:
  added: []
  patterns: [absolute-threshold-status, flat-api-shape-matching]
key_files:
  created: []
  modified:
    - frontend/src/stores/health-helpers.ts
    - frontend/src/stores/health-helpers.test.ts
    - frontend/src/components/health-bar/StorageGauge.tsx
    - backend/src/services/sidekiq-monitor.ts
decisions:
  - "SidekiqProcess interface flattened to match GitLab /sidekiq/compound_metrics flat process objects (no nested .process wrapper)"
  - "Storage gauge uses absolute byte thresholds (green <50GB, amber 50-100GB, red >=100GB) since GitLab self-managed has no disk quota API"
  - "StorageGauge bar is always full-width colored bar — status color encodes usage tier, no invisible 0% bar"
  - "getStorageStatus kept unchanged for future Phase 12 quota-based display"
metrics:
  duration: "~2 minutes"
  completed_date: "2026-03-13"
  tasks_completed: 2
  tasks_total: 2
  files_changed: 4
---

# Phase 11 Plan 03: Fix Storage Gauge and Sidekiq Interface Summary

**One-liner:** Fixed Sidekiq dot showing "Unavailable" by flattening SidekiqProcess interface, and replaced invisible 0% storage bar with always-visible colored absolute-usage gauge.

## Tasks Completed

| # | Task | Commit | Key Files |
|---|------|--------|-----------|
| 1 | Flatten SidekiqProcess interface and fix buildSidekiqSnapshot | 1c572ed | sidekiq-monitor.ts, health-helpers.ts, health-helpers.test.ts |
| 2 | Redesign storage gauge for absolute usage display | 4c6930b | health-helpers.ts, health-helpers.test.ts, StorageGauge.tsx |

## What Was Built

### Task 1: SidekiqProcess Interface Flattening

The `SidekiqProcess` interface had a wrong nested `.process` wrapper in both backend and frontend that did not match GitLab's actual `/sidekiq/compound_metrics` API response. GitLab returns flat process objects directly in the `processes` array, not objects with a `.process` key.

- Flattened `SidekiqProcess` in `backend/src/services/sidekiq-monitor.ts`
- Flattened `SidekiqProcess` in `frontend/src/stores/health-helpers.ts`
- Updated `buildSidekiqSnapshot` to access `proc.busy` and `proc.concurrency` directly
- Updated test fixtures in `health-helpers.test.ts` to use flat process shape

### Task 2: Absolute-Usage Storage Gauge

GitLab self-managed instances have no disk quota API, so `usedPercent` was always 0, making the percentage-based progress bar invisible (0px wide). Replaced with an absolute-threshold approach:

- Added `getAbsoluteStorageStatus(totalBytes: number): HealthStatus` with tiers: green < 50GB, amber 50–100GB, red >= 100GB
- Updated `buildStorageSnapshot` and `buildStorageSummarySnapshot` to use the new function
- Redesigned `StorageGauge` bar to be full-width always-colored (no percentage width math)
- Removed percentage label from gauge (no quota to display meaningfully)
- Added 7 new tests for `getAbsoluteStorageStatus` covering all threshold boundaries

## Verification

- Frontend: 38 tests passed (was 31; +7 new tests for getAbsoluteStorageStatus)
- Backend: 95 tests passed
- `npx tsc --noEmit` passes in both frontend and backend

## Deviations from Plan

None — plan executed exactly as written.

## Self-Check: PASSED

All modified files exist. Both task commits (1c572ed, 4c6930b) verified in git log.

---
status: resolved
trigger: "StorageGauge should use STORAGE_LIMIT_GB to show proportional storage usage"
created: 2026-03-14T00:00:00.000Z
updated: 2026-03-14T00:00:01.000Z
---

## Current Focus

hypothesis: storageLimitBytes is not in the health store, so StorageGauge cannot use it for proportional display
test: read all relevant files, verify the gap, implement fix
expecting: after fix, StorageGauge renders proportional fill when storageLimitBytes is known
next_action: implement fix across health-helpers, store, and StorageGauge

## Symptoms

expected: When STORAGE_LIMIT_GB is configured, StorageGauge should show proportional fill (e.g., 20% used = 20% bar filled) with percentage-based colors (green <60%, amber 60-80%, red >=80%). When NOT configured, keep current absolute threshold behavior.
actual: StorageGauge always renders a full-width bar (`w-full`) with color from `getAbsoluteStorageStatus()` hardcoded thresholds. No proportional gauge. `storageLimitBytes` is only fetched in AdminMonitoringPage and passed to StorageDonut — not available in the health store or StorageGauge.
errors: None — this is a missing feature/enhancement, not a crash.
reproduction: Set STORAGE_LIMIT_GB=500 in docker-compose.yml, observe HealthBar shows full red bar for any usage >=100GB regardless of 500GB limit.
timeline: Has always been this way. StorageDonut (Phase 12) was the first consumer of STORAGE_LIMIT_GB.

## Eliminated

- hypothesis: storageLimitBytes is already in the store somewhere
  evidence: read useInstanceHealthStore.ts — no storageLimitBytes field anywhere in state or actions
  timestamp: 2026-03-14T00:00:00.000Z

## Evidence

- timestamp: 2026-03-14T00:00:00.000Z
  checked: StorageGauge.tsx
  found: Uses `storage.status` directly (set by build helpers), bar always `w-full`, comment says "no quota available"
  implication: Fix must either pass storageLimitBytes as prop or read it from store

- timestamp: 2026-03-14T00:00:00.000Z
  checked: health-helpers.ts
  found: buildStorageSnapshot and buildStorageSummarySnapshot hardcode usedPercent=0 and call getAbsoluteStorageStatus. getStorageStatus(percent) exists but unused by builders.
  implication: builders need an optional storageLimitBytes param; when provided, compute usedPercent and use getStorageStatus

- timestamp: 2026-03-14T00:00:00.000Z
  checked: useInstanceHealthStore.ts
  found: No storageLimitBytes in state. refreshStorage() does not fetch /api/admin/monitoring/config. startPolling initializes both storage and sidekiq polling.
  implication: Need to add storageLimitBytes to store state, fetch it once at startPolling time (or on first storage refresh), and pass it to build helpers

- timestamp: 2026-03-14T00:00:00.000Z
  checked: backend/src/routes/admin/monitoring.ts
  found: GET /config is under admin prefix (admin-only route). Non-admin users cannot fetch it.
  implication: storageLimitBytes fetch should only happen in admin path; non-admin falls back to absolute thresholds

- timestamp: 2026-03-14T00:00:00.000Z
  checked: AdminMonitoringPage.tsx
  found: Fetches /api/admin/monitoring/config locally on mount, stores in component state, passes to StorageDonut
  implication: After adding storageLimitBytes to store, AdminMonitoringPage can read from store instead of fetching again

## Resolution

root_cause: storageLimitBytes is not stored globally — it exists only in AdminMonitoringPage component state, making it unavailable to StorageGauge. The health store builders always use absolute byte thresholds and hardcode usedPercent=0.

fix: |
  1. Added storageLimitBytes: number | null to InstanceHealthState in the store (default null)
  2. Fetch /api/admin/monitoring/config in startPolling (admin path only) to populate storageLimitBytes
  3. Updated buildStorageSnapshot and buildStorageSummarySnapshot to accept optional storageLimitBytes; compute usedPercent and use getStorageStatus when limit is known, fall back to getAbsoluteStorageStatus when null
  4. Pass storageLimitBytes from store state to the build helpers in refreshStorage
  5. StorageGauge reads storageLimitBytes from store; renders proportional bar width (inline style) and "used / total" label when limit is configured; falls back to full-width bar otherwise
  6. AdminMonitoringPage removed duplicate /api/admin/monitoring/config fetch — now reads storageLimitBytes from the store

verification: |
  - 51/51 unit tests pass (13 new tests added for storageLimitBytes behavior)
  - TypeScript type-check: 0 errors
  - Backward compatible: no limit configured = identical behavior to before

files_changed:
  - frontend/src/stores/health-helpers.ts
  - frontend/src/stores/health-helpers.test.ts
  - frontend/src/stores/useInstanceHealthStore.ts
  - frontend/src/components/health-bar/StorageGauge.tsx
  - frontend/src/pages/admin/AdminMonitoringPage.tsx

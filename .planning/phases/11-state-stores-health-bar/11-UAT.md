---
status: resolved
phase: 11-state-stores-health-bar
source: [11-01-SUMMARY.md, 11-02-SUMMARY.md]
started: 2026-03-13T22:00:00Z
updated: 2026-03-13T23:30:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Cold Start Smoke Test
expected: Kill any running server/service. Start the application from scratch. Server boots without errors, database/seeds complete, and a health check or homepage load returns live data.
result: pass

### 2. Storage Summary Endpoint (Non-Admin)
expected: As a non-admin authenticated user, GET /api/monitoring/storage-summary returns JSON with totalBytes, projectCount, and lastScannedAt fields. No 403 error — the endpoint is accessible without admin privileges.
result: pass

### 3. Health Bar Visible on Page Load
expected: After logging in, a fixed bottom bar appears at the bottom of the screen. It shows a storage gauge with a colored progress bar. Page content does not overlap or hide behind the bar (padding applied).
result: issue
reported: "version label is hidden by the health bar, and I don't see any colored progress bar, just a solid gray one"
severity: major

### 4. Storage Gauge Color Coding
expected: The storage gauge shows green when usage is below 60%, amber between 60-80%, and red at 80%+. A "last scanned" relative timestamp is displayed next to the gauge.
result: issue
reported: "no percentage displayed, it's like we have no information about how much disk space is left (or the total?)"
severity: major

### 5. Manual Storage Refresh
expected: Clicking the refresh button on the storage gauge triggers a data reload. The button has a 30-second cooldown — clicking again within 30s does nothing (button appears disabled or non-responsive).
result: issue
reported: "relative time is blocked at 10 seconds ago. If I press the button I don't see any data reload or icon animation. Just hover effect is available"
severity: major

### 6. Sidekiq Dot (Admin Only)
expected: As an admin user, a small colored status dot appears in the health bar showing Sidekiq worker status. Hovering over it shows a tooltip with worker count, backlog, and latency. As a non-admin user, this dot is NOT visible.
result: issue
reported: "Sidekiq is readable. the dot is gray. tooltip says unavailable. non-admin user doesn't see Sidekiq (correct)"
severity: major

### 7. Cleanup Button Behavior
expected: As an admin, a cleanup button is visible in the health bar. Clicking it navigates to /admin/monitoring. As a non-admin, the button is disabled and shows a "Coming soon" tooltip on hover.
result: pass

### 8. Expanded Health Panel
expected: As an admin, clicking an expand toggle in the health bar opens an overlay panel showing: storage breakdown by type, top-3 projects by artifact size, and Sidekiq worker/backlog/latency details. Clicking outside the panel or pressing Escape closes it.
result: issue
reported: "everything works, but a second press on expand button should collapse the panel"
severity: minor

### 9. Non-Admin Live Storage Data
expected: As a non-admin user, the storage gauge shows live data (actual byte usage) — NOT a grey "Unavailable" placeholder. The data comes from the non-admin storage summary endpoint.
result: pass

### 10. Polling Lifecycle
expected: After login, health data starts polling automatically (storage updates periodically). Navigating away or logging out stops polling (no continued network requests visible in DevTools Network tab).
result: issue
reported: "I don't see a polling. storage-summary fetched once on load but no recurring requests. relative time updates cosmetically but no actual data refresh"
severity: major

## Summary

total: 10
passed: 4
issues: 6
pending: 0
skipped: 0

## Gaps

- truth: "Storage gauge shows colored progress bar (green/amber/red based on usage)"
  status: resolved
  reason: "User reported: version label hidden by health bar, no colored progress bar, just solid gray"
  severity: major
  test: 3
  root_cause: "Two issues: (1) usedPercent hardcoded to 0 in both buildStorageSnapshot and buildStorageSummarySnapshot because GitLab API has no total capacity/quota — bar width is 0%, colored bar invisible. (2) AppFooter sits outside <main> which has pb-14, so footer/version label is behind fixed HealthBar."
  artifacts:
    - path: "frontend/src/stores/health-helpers.ts"
      issue: "Lines 163-164 and 216-220: usedPercent hardcoded to 0"
    - path: "frontend/src/components/health-bar/StorageGauge.tsx"
      issue: "Line 80: bar width 0% when usedPercent is 0; line 103: percentage hidden by > 0 guard"
    - path: "frontend/src/components/layout/AppLayout.tsx"
      issue: "pb-14 on <main> but AppFooter is a sibling outside main"
  missing:
    - "Redesign gauge for absolute usage display (no percentage) since no quota exists"
    - "Add pb-14 or mb-14 to AppFooter or outer container to clear fixed HealthBar"

- truth: "Storage gauge shows percentage with color coding and last-scanned timestamp"
  status: resolved
  reason: "User reported: no percentage displayed, no info about total disk space or capacity"
  severity: major
  test: 4
  root_cause: "Same as test 3 — usedPercent is 0 because GitLab API provides no total disk capacity. getStorageStatus(0) returns 'green' but bar width is 0%. Percentage display gated by usedPercent > 0."
  artifacts:
    - path: "frontend/src/stores/health-helpers.ts"
      issue: "usedPercent hardcoded to 0, no quota available from GitLab"
  missing:
    - "Show absolute storage usage with meaningful visual representation instead of empty percentage bar"

- truth: "Refresh button triggers data reload with 30s cooldown"
  status: resolved
  reason: "User reported: button click does nothing, no reload or animation, relative time stuck at 10 seconds ago"
  severity: major
  test: 5
  root_cause: "Two bugs: (1) isOnCooldown in StorageGauge.tsx computed once at render time — after initial fetch sets lastRefreshAttempt, isOnCooldown stays true forever since no re-render is triggered when 30s expires. Button stays permanently disabled. (2) useRelativeTime hook has wrong useEffect deps — includes setter function (stable ref) instead of state value, so timer fires once then stops."
  artifacts:
    - path: "frontend/src/components/health-bar/StorageGauge.tsx"
      issue: "Lines 34-35: isOnCooldown is stale — computed once, no timer to force re-render after 30s"
    - path: "frontend/src/hooks/useRelativeTime.ts"
      issue: "Lines 15-31: useEffect deps include tick setter (stable ref) instead of counter value, timer fires once"
  missing:
    - "Add useEffect + setTimeout to clear cooldown after 30s, or use state-based cooldown flag"
    - "Fix useRelativeTime deps to include counter value, not setter"

- truth: "Sidekiq dot shows colored status with worker/backlog/latency tooltip"
  status: resolved
  reason: "User reported: dot is gray, tooltip says unavailable, no actual worker data shown"
  severity: major
  test: 6
  root_cause: "SidekiqProcess interface in both backend and frontend has wrong shape — expects nested { process: { pid, busy, concurrency } } wrapper but GitLab /sidekiq/compound_metrics returns flat objects. Accessing proc.process.busy throws TypeError, caught silently, sets sidekiqError='Unavailable'."
  artifacts:
    - path: "frontend/src/stores/health-helpers.ts"
      issue: "Lines 30-39: SidekiqProcess interface has wrong nested .process wrapper"
    - path: "backend/src/services/sidekiq-monitor.ts"
      issue: "Lines 8-17: Same wrong SidekiqProcess interface shape"
    - path: "frontend/src/stores/health-helpers.ts"
      issue: "Lines 181-182: buildSidekiqSnapshot accesses proc.process.busy which throws on flat objects"
  missing:
    - "Flatten SidekiqProcess interface to match GitLab API response (remove .process wrapper)"
    - "Update buildSidekiqSnapshot to access proc.busy and proc.concurrency directly"

- truth: "Expand toggle button acts as toggle (second press collapses panel)"
  status: resolved
  reason: "User reported: second press on expand button should collapse the panel"
  severity: minor
  test: 8
  root_cause: "Event ordering conflict: click-outside handler uses mousedown (fires before click). When clicking toggle button while panel is open: mousedown propagates to document -> onClose() sets expanded=false -> then click fires toggle -> reads isExpanded as false -> sets expanded=true. Net effect: panel closes then immediately re-opens."
  artifacts:
    - path: "frontend/src/components/health-bar/HealthBarExpanded.tsx"
      issue: "Lines 52-60: click-outside mousedown handler doesn't exclude the toggle button ref"
    - path: "frontend/src/components/health-bar/HealthBar.tsx"
      issue: "Line 48: toggle button is outside panelRef, treated as 'outside' click"
  missing:
    - "Pass toggle button ref to HealthBarExpanded and exclude it from click-outside check"

- truth: "Health data polls automatically after login with periodic network requests"
  status: resolved
  reason: "User reported: no polling visible, storage-summary fetched once on load only, no recurring requests"
  severity: minor
  test: 10
  root_cause: "NOT A BUG — polling interval is 5 minutes (STORAGE_POLL_INTERVAL_MS = 5 * 60 * 1000). User did not wait long enough. Combined with frozen relative time (test 5 bug) and stale cooldown, it appears broken. Polling is actually working correctly."
  artifacts:
    - path: "frontend/src/stores/useInstanceHealthStore.ts"
      issue: "5-min interval is correct but appears broken due to other bugs masking activity"
  missing: []

---
status: complete
phase: 11-state-stores-health-bar
source: [11-01-SUMMARY.md, 11-02-SUMMARY.md, 11-03-SUMMARY.md, 11-04-SUMMARY.md]
started: 2026-03-14T03:10:00Z
updated: 2026-03-14T03:25:00Z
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
expected: After logging in, a fixed bottom bar appears at the bottom of the screen. It shows a storage gauge with a colored progress bar and version label on the right (merged status bar). Page content does not overlap or hide behind the bar.
result: pass

### 4. Storage Gauge Color Coding
expected: The storage gauge shows a colored bar (green below 60%, amber 60-80%, red 80%+) representing usage. A total storage size is displayed. A "last scanned" relative timestamp is shown next to the gauge.
result: pass
note: User suggested labeling as "X GB used" and showing space-left info in expanded panel — captured as todo.

### 5. Manual Storage Refresh
expected: Clicking the refresh button on the storage gauge triggers a data reload. The button has a 30-second cooldown — clicking again within 30s shows the button as disabled/non-responsive.
result: pass

### 6. Sidekiq Dot (Admin Only)
expected: As an admin user, a small colored status dot appears in the health bar showing Sidekiq worker status. Hovering over it shows a tooltip with worker count, backlog, and latency. As a non-admin user, the Sidekiq dot is NOT visible.
result: pass

### 7. Cleanup Button Behavior
expected: As an admin, a cleanup button is visible in the health bar. Clicking it navigates to /admin/monitoring. As a non-admin, the button is disabled and shows a "Coming soon" tooltip on hover.
result: pass

### 8. Expanded Health Panel
expected: As an admin, clicking the expand toggle in the health bar opens an overlay panel. Clicking the toggle again collapses it. Clicking outside or pressing Escape also closes it.
result: pass
note: User suggested reworking panel as a visual dashboard with charts — captured as todo.

### 9. Non-Admin Live Storage Data
expected: As a non-admin user, the storage gauge shows live data (actual byte usage) — NOT a grey "Unavailable" placeholder.
result: pass

### 10. Polling Lifecycle
expected: After login, health data starts polling automatically. Navigating away or logging out stops polling. Polling interval is 5 minutes.
result: pass

## Summary

total: 10
passed: 10
issues: 0
pending: 0
skipped: 0

## Gaps

[none]

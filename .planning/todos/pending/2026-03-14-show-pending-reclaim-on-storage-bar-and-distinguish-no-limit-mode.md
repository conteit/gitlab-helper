---
created: 2026-03-14T18:29:37.014Z
title: Show pending reclaim on storage bar and distinguish no-limit mode
area: ui
files:
  - frontend/src/components/health-bar/StorageGauge.tsx
  - frontend/src/stores/useCleanupStore.ts
  - frontend/src/stores/useInstanceHealthStore.ts
---

## Problem

Two issues with the HealthBar storage bar:

1. **No reclaim preview**: When jobs have been deleted (cleanedJobIds exist), the storage bar doesn't show how much space is pending reclaim. The user has no visual indication of the cleanup impact on the bar itself.

2. **No-limit mode indistinguishable**: When `STORAGE_LIMIT_GB` is not configured, the bar renders as a solid full-width color based on absolute thresholds (green/amber/red). There's no visual distinction between "80% of quota used" and "we don't know the quota" — both could look the same. The user cannot tell whether the bar represents a real percentage or just an absolute value.

## Solution

1. **Pending reclaim segment**: Show a striped/hatched segment on the storage bar representing `cleanedBytes` that will be reclaimed once GitLab stats update. Position it as a "subtracted" portion from the current usage — e.g., the bar shows current usage with a lighter/striped portion at the end representing the pending reclaim.

2. **No-limit visual distinction**: When `STORAGE_LIMIT_GB` is missing (no quota configured), render the bar with alternating diagonal stripes (like construction hazard lines) or a repeating pattern overlay to signal "this is not a real percentage — limit unknown". Similar to the visual language of "pay attention / undefined boundary" patterns. The solid color still conveys the absolute threshold level (green/amber/red), but the pattern overlay signals uncertainty about the proportion.

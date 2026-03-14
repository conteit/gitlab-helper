---
created: 2026-03-14T11:05:53.747Z
title: Rework artifact explorer data fetching and loading UX
area: ui
files:
  - backend/src/services/artifact-loader.ts
  - frontend/src/stores/useArtifactStore.ts
  - frontend/src/pages/admin/ArtifactExplorerPage.tsx
  - frontend/src/components/artifact-explorer/ArtifactTable.tsx
---

## Problem

The artifact explorer fetches ALL success/failed jobs via GitLab's REST Jobs API and filters client-side for those with artifacts. For projects with 40k+ jobs but only ~60 with artifacts, this means ~400 API pages are fetched for 60 results. The loading UX shows a growing job count (e.g. "Total: 60 jobs") while thousands more are being scanned invisibly, which is confusing — users don't understand why loading takes so long for a small result set.

GitLab's Jobs API has no `scope=artifacts` filter (returns error), so server-side filtering isn't possible with the current REST approach.

Additionally, all job sizes show as 0B — the `artifacts[].size` field from GitLab's Jobs API is often 0, and `artifacts_file.size` may also be unreliable. Need to investigate whether a different API or endpoint provides accurate size data.

## Solution

1. **Early termination heuristic** — stop fetching after N consecutive pages (e.g. 10) with zero artifacts found, since older jobs without artifacts won't suddenly have them
2. **"Scanned vs found" loading UX** — show "Found 60 with artifacts / 5,000 jobs scanned" so users understand the scanning process
3. **Investigate GitLab GraphQL API** — may allow more targeted queries for jobs with artifacts, avoiding the scan-everything approach
4. **Fix 0B sizes** — investigate actual GitLab API response to determine why sizes are 0 and find the correct source for artifact size data

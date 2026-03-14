---
created: 2026-03-14T18:13:36.954Z
title: Swap locked and cleaned counts between summary line and table rows
area: ui
files:
  - frontend/src/pages/admin/ArtifactExplorerPage.tsx:195-210
  - frontend/src/components/artifact-explorer/ArtifactTable.tsx:110-155
---

## Problem

The summary line (between project dropdown and filter bar) currently shows store-level totals:
- `lockedJobIds.size` — total locked in project
- `cleanedJobIds.size` / `cleanedBytes` — total cleaned from cleanup store

The table collapsible group rows show filtered counts (only jobs matching current filters).

These are inverted from what the user expects:
- **Summary line** should show filtered/visible counts (what the user sees in the current table view)
- **Table collapsible rows** should show full project totals (giving the big picture of what's protected/reclaimed)

Confirmed via screenshot: summary showed "50 protected" and "33 jobs deleted" while table showed "30300 protected jobs (3.6 TB)" and "19998 deleted jobs (836.1 MB)".

## Solution

In `ArtifactExplorerPage.tsx` summary line:
- Compute filtered locked count: `filteredJobs.filter(j => lockedJobIds.has(j.id)).length`
- Compute filtered cleaned count from `filteredJobs` intersected with `cleanedJobIds`
- Display these filtered counts + their sizes

In `ArtifactTable.tsx` collapsible rows:
- Pass total locked count/size and total cleaned count/size as separate props (from `allJobs`, not `filteredJobs`)
- Use these totals in the collapsible header text
- Keep using filtered jobs for the expandable row list

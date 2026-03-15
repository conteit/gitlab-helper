---
quick_task: 2
description: "Show project group/namespace in Artifact Explorer dropdown"
date: 2026-03-15
commit: 8dd7e09
---

# Quick Task 2: Summary

## Changes

1. **health-helpers.ts** — Added `group` field to `StorageSnapshot.topProjects` type. Extracted from `path_with_namespace` by stripping the trailing project name segment.

2. **ProjectCombobox.tsx** — Updated dropdown to display group prefix (`group / project`) in both the selected state button and the dropdown list items. Search now matches against group names too.

## Files Changed
- `frontend/src/stores/health-helpers.ts`
- `frontend/src/components/artifact-explorer/ProjectCombobox.tsx`

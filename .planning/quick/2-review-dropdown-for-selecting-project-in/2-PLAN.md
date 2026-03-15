---
quick_task: 2
description: "Show project group/namespace in Artifact Explorer project dropdown"
date: 2026-03-15
mode: quick
---

# Quick Task 2: Show project group in Artifact Explorer dropdown

## Task 1: Add namespace to topProjects data flow

**Files:** `frontend/src/stores/health-helpers.ts`
**Action:** Add `group` field (derived from `path_with_namespace` minus project name) to the `topProjects` array in `StorageSnapshot` type and `buildStorageSnapshot` function.
**Verify:** Type-check passes
**Done:** `topProjects` entries include group path

## Task 2: Display group in ProjectCombobox dropdown

**Files:** `frontend/src/components/artifact-explorer/ProjectCombobox.tsx`
**Action:** Show group path prefix (muted) before project name in dropdown items, matching the pattern from AdminActionFormPage: `<span class="text-muted-foreground text-xs">group / </span><span class="font-medium">name</span>`. Also update the search filter to match against group path. Update the active project display in the button to show group too.
**Verify:** Visual inspection of dropdown
**Done:** Group path visible in dropdown, searchable

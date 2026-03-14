---
status: complete
phase: 13-artifact-explorer
source: 13-01-SUMMARY.md, 13-02-SUMMARY.md, 13-03-SUMMARY.md, 13-04-SUMMARY.md
started: 2026-03-14T11:00:00Z
updated: 2026-03-14T11:45:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Navigate to Artifact Explorer from HealthBar
expected: Clicking a project row in HealthBarExpanded navigates to /admin/artifacts?projectId={id} and begins loading artifacts for that project.
result: pass

### 2. Project Combobox Selection
expected: The project combobox shows searchable list from top projects. Typing filters the list. Selecting a project loads its artifacts. Manual ID input is available as fallback.
result: pass

### 3. Progressive Streaming Loading
expected: After selecting a project, the table populates progressively as batches stream in. A sliding progress bar appears at top of table. The Stop button is visible during loading.
result: pass

### 4. Skeleton Loading State
expected: When loading starts and no data has arrived yet, a skeleton is shown with a shimmer summary line, disabled filter bar, and 8 placeholder table rows — all matching the final layout so nothing shifts when data arrives.
result: pass

### 5. Stop and Refresh
expected: Clicking "Stop" during loading aborts the stream and finalizes whatever jobs have loaded so far. The button switches back to "Refresh". Clicking "Refresh" clears cache and reloads from scratch.
result: pass

### 6. Artifact Filters
expected: Five filter dropdowns (Age, Size, Type, Branch/Ref, Status) filter the table. Options are derived from loaded jobs. "Reset" button appears when any filter is active and clears all filters.
result: pass

### 7. Virtual Scrolling and Row Expansion
expected: Table uses virtual scrolling for large datasets (smooth scrolling, no lag). Clicking a row expands it to show artifact details with a visible background. Expansion pushes other rows down.
result: pass

### 8. Select-All and Locked Jobs
expected: Header checkbox selects/deselects all visible unlocked jobs. Indeterminate state shown when some are selected. Locked jobs (most recent successful build per ref) are shown in a summary line above the table.
result: pass

### 9. Cleanup Preview Panel
expected: Selecting jobs slides up a sticky bar above the HealthBar showing: selected count, selected bytes, current vs predicted total. "Export CSV" checkbox (checked by default) and "Start Cleanup" button. No phantom line visible when nothing is selected.
result: pass

### 10. CSV Export and Cleanup Stub
expected: With "Export CSV" checked, clicking "Start Cleanup" downloads a CSV file with job details, then shows a modal saying cleanup is not yet available. Unchecking CSV skips the download.
result: pass

## Summary

total: 10
passed: 10
issues: 0
pending: 0
skipped: 0

## Gaps

[none]

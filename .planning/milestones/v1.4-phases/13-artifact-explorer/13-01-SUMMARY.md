---
phase: 13-artifact-explorer
plan: 01
subsystem: ui
tags: [typescript, vitest, tdd, csv, artifact-explorer]

# Dependency graph
requires:
  - phase: 12-storage-overview-dashboard
    provides: formatBytes utility, established patterns for Zustand store selectors
provides:
  - GitLabJob interface matching GitLab Jobs REST API response
  - ArtifactFilters interface and DEFAULT_FILTERS constant
  - NdjsonMessage discriminated union for streaming NDJSON responses
  - PreviewStats interface for cleanup preview panel
  - computeLockedJobIds — lock detection heuristic for (ref, job_name) groups
  - applyArtifactFilters — client-side multi-predicate filtering
  - buildArtifactsCsvString — RFC 4180 compliant CSV string builder
  - exportArtifactsCSV — browser download trigger
  - computePreviewStats — current/selected/predicted byte totals
  - getJobTotalSize — per-job artifact size sum
affects: [13-02, 13-03, 13-04, 14-cleanup-executor]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "buildArtifactsCsvString exported separately from exportArtifactsCSV for testability — DOM download side-effect isolated from pure string building"
    - "Factory helper pattern in tests (makeJob, makeArtifact) for concise test data construction"

key-files:
  created:
    - frontend/src/components/artifact-explorer/artifact-types.ts
    - frontend/src/components/artifact-explorer/artifact-helpers.ts
    - frontend/src/components/artifact-explorer/artifact-helpers.test.ts
  modified: []

key-decisions:
  - "buildArtifactsCsvString exported as pure function alongside exportArtifactsCSV — enables Vitest testing of CSV content without DOM/Blob dependency"
  - "computeLockedJobIds uses highest job ID (not created_at timestamp) as recency proxy — monotonically increasing GitLab IDs are reliable for ordering"
  - "ArtifactFilters.fileType filters by GitLabArtifact.file_type field (archive, trace, junit, etc.) — matches GitLab's artifact type taxonomy"

patterns-established:
  - "Pure helper export pattern: export testable string/data builder + side-effectful wrapper that calls it — same pattern as Phase 12 computeDonutSegments"

requirements-completed: [ARTF-02, ARTF-03, ARTF-04, ARTF-05]

# Metrics
duration: 2min
completed: 2026-03-14
---

# Phase 13 Plan 01: Artifact Explorer Types and Pure Helpers Summary

**TypeScript type contracts (GitLabJob, ArtifactFilters, PreviewStats, NdjsonMessage) plus 5 pure helper functions with 20 passing Vitest unit tests via TDD**

## Performance

- **Duration:** 2 min
- **Started:** 2026-03-14T08:05:45Z
- **Completed:** 2026-03-14T08:07:53Z
- **Tasks:** 2
- **Files modified:** 3

## Accomplishments

- Defined all shared TypeScript interfaces (`GitLabJob`, `ArtifactFilters`, `DEFAULT_FILTERS`, `NdjsonMessage`, `PreviewStats`) that all subsequent artifact explorer plans depend on
- Implemented 5 pure helper functions: `computeLockedJobIds`, `applyArtifactFilters`, `buildArtifactsCsvString`, `exportArtifactsCSV`, `computePreviewStats`, `getJobTotalSize`
- 20 comprehensive unit tests covering lock detection edge cases (empty input, no-success groups), multi-filter AND intersection, RFC 4180 CSV quoting/escaping, and preview stat calculations

## Task Commits

Each task was committed atomically:

1. **Task 1: Define types and write failing tests** - `f0c92a4` (test)
2. **Task 2: Implement all pure helpers** - `33a7680` (feat)

_Note: TDD tasks have two commits (RED test → GREEN implementation)_

## Files Created/Modified

- `frontend/src/components/artifact-explorer/artifact-types.ts` - GitLabJob, ArtifactFilters, NdjsonMessage, PreviewStats interfaces and DEFAULT_FILTERS constant
- `frontend/src/components/artifact-explorer/artifact-helpers.ts` - All 6 exported pure helper functions (getJobTotalSize, computeLockedJobIds, applyArtifactFilters, buildArtifactsCsvString, exportArtifactsCSV, computePreviewStats)
- `frontend/src/components/artifact-explorer/artifact-helpers.test.ts` - 20 unit tests covering all helpers and edge cases

## Decisions Made

- **buildArtifactsCsvString exported as pure function** alongside `exportArtifactsCSV`: DOM download side-effect isolated from pure string building, enabling Vitest testing without mocking Blob/URL APIs.
- **Highest job ID used for lock detection**: `computeLockedJobIds` picks the highest-ID success job per `(ref, name)` group. GitLab job IDs are monotonically increasing, making this a reliable recency proxy without parsing timestamps.
- **fileType filter uses `job.artifacts[].file_type`**: Matches GitLab's artifact type taxonomy (`archive`, `trace`, `junit`, `dotenv`, etc.).

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- All type contracts are exported and ready for Plan 02 (backend endpoint) and Plan 03 (UI components)
- Lock detection, filtering, CSV export, and preview stats are fully tested and correct
- No blockers

---
*Phase: 13-artifact-explorer*
*Completed: 2026-03-14*

## Self-Check: PASSED

All files present, all commits verified.

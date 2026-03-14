# Phase 15: Cleanup History - Context

**Gathered:** 2026-03-14
**Status:** Ready for planning

<domain>
## Phase Boundary

IndexedDB-backed audit log of all cleanup operations performed through the PWA. Admins can review a persistent reverse-chronological list with status badges, expandable detail cards, and Safari private-mode graceful degradation. This phase does NOT add scheduled cleanups, cross-project batch operations, or server-side history storage.

</domain>

<decisions>
## Implementation Decisions

### History list layout
- Card list — each cleanup is a card with key stats visible at a glance
- Collapsed card shows: project name, timestamp, status badge (verified/partial/unverified), space reclaimed
- Tap/click expands card inline to reveal full detail (artifact counts, storage sizes, verification timeline, errors)
- Color-coded pill badges: green for "Verified", amber for "Partial", gray for "Unverified"
- Empty state: centered message "No cleanup operations yet" with subtle icon, pointing toward Artifact Explorer
- No count badge on the History tab — clean label only

### Record persistence
- Write record to IndexedDB on cleanup start (with 'running' status), update throughout execution
- Captures partial state if browser crashes mid-cleanup
- Verification updates patched in-place as polls come in
- No retention limit — cleanup operations are infrequent, each record is a few KB
- Clear All button available with confirmation dialog — audit log the clear history action itself
- Use `idb` library as lightweight IndexedDB wrapper (spec recommendation, no IndexedDB usage exists in codebase yet)

### Safari private-mode fallback
- Detect IndexedDB unavailability on page load
- Show a persistent but dismissible banner: "Cleanup history is unavailable in private browsing mode"
- History section still renders but shows the notice instead of entries
- No in-memory fallback — just the notice

### Navigation & access
- History lives as a tab on the Admin Monitoring page alongside the existing Storage Overview content
- Two tabs: "Overview" (existing donut, top projects, sidekiq panel) and "History" (cleanup history cards)
- Remove the existing CleanupSummary section from the Overview tab — history has its own dedicated tab now
- Entry points to History tab:
  - CleanupResultView shows a "View in History" link after cleanup completes/aborts
  - Health Bar expanded section includes a "History" link

### Entry detail level
- **Collapsed card:** project name, timestamp, status badge, space reclaimed (2 lines)
- **Expanded card adds:**
  - Artifact counts breakdown: Requested / Confirmed / Skipped / Errored (2x2 grid)
  - Storage: Before / Expected / Actual values
  - Duration + verification detail (poll count, time to verification)
  - Error messages (if errored > 0, show batch error messages)
  - For aborted cleanups: "Remaining: N" line showing unprocessed artifact count

### Export
- "Export History" button downloads all entries as a JSON file
- Follows the existing CSV export pattern from Phase 13 (pure function for data, DOM side-effect for download)

### Claude's Discretion
- IndexedDB schema design and migration strategy
- Exact card expand/collapse animation
- Tab component implementation (existing shadcn Tabs or custom)
- Error message display formatting in expanded cards
- JSON export file naming convention

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `useCleanupStore` (frontend/src/stores/useCleanupStore.ts): Has `CleanupSummaryEvent` with confirmed/skipped/errored counts, `VerificationState` with before/expected/actual bytes — source data for history records
- `CleanupSummary` (frontend/src/components/monitoring/CleanupSummary.tsx): Currently shows active cleanup on Overview — will be removed in favor of History tab
- `formatBytes()`: Size formatting utility, reusable for storage display in history cards
- `formatElapsedSeconds()`: Duration formatting from CleanupSummary, reusable
- `exportArtifactsCSV` / `buildArtifactsCsvString` pattern (Phase 13): Pure function + DOM download side-effect pattern to follow for JSON export
- `AdminMonitoringPage` (frontend/src/pages/admin/AdminMonitoringPage.tsx): Integration point for adding tabs

### Established Patterns
- Individual Zustand selectors (Phase 11) — avoid object selectors for re-render control
- Module-level refs outside Zustand for timers (useCleanupStore pattern)
- Pure helper export pattern for Vitest testing without DOM (Phase 12)
- SessionStorage used by useCleanupStore for cleanedJobIds — IndexedDB is a step up for structured persistence

### Integration Points
- `AdminMonitoringPage`: Add tab navigation (Overview / History)
- `CleanupResultView`: Add "View in History" link navigating to History tab
- `HealthBarExpanded`: Add "History" link navigating to History tab
- `useCleanupStore`: Hook into cleanup lifecycle events to write/update IndexedDB records
- New `frontend/src/db/cleanupHistoryDb.ts`: IndexedDB wrapper module (first IndexedDB usage in codebase)

</code_context>

<specifics>
## Specific Ideas

- Record written on start and updated throughout — survives browser crashes during long cleanups
- Clear All properly audit-logs both cleanup operations and the clear history action itself
- Remove existing CleanupSummary section from Overview tab — it becomes redundant with the History tab
- Collapsed cards are scannable (2 lines each) — expand for full audit detail

</specifics>

<deferred>
## Deferred Ideas

- Scheduled automatic cleanup rules — future phase (CLN-01 in requirements)
- Cross-project cleanup queue — future phase (CLN-03 in requirements)
- Server-side cleanup history storage — explicitly out of scope per project decisions (IndexedDB local-first approach)

</deferred>

---

*Phase: 15-cleanup-history*
*Context gathered: 2026-03-14*

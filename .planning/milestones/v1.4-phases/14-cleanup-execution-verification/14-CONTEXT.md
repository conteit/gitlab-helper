# Phase 14: Cleanup Execution & Verification - Context

**Gathered:** 2026-03-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Replace the Phase 13 stub cleanup modal with real pre-flight confirmation, SSE-driven batch progress view, abort control, and post-deletion storage verification. Backend infrastructure (CleanupExecutor, SSE routes, GraphQL mutation) is already built in Phase 10 — this phase is the frontend wiring and UX.

</domain>

<decisions>
## Implementation Decisions

### Confirmation modal
- Compact summary modal with full-screen backdrop overlay
- Shows: project name, artifact count, total size, irreversibility warning
- CSV export checkbox carries over state from CleanupPreviewPanel (not reset)
- Destructive red button with dynamic label: "Delete 892 jobs" — count reinforces magnitude
- Cancel button closes modal, no side effects

### Progress view
- Replaces artifact table/filters content with a centered progress card — clear focus on running operation
- Real progress bar with processed/total count (e.g. "340/892")
- Four counters: Confirmed, Skipped, Errored, Elapsed time + estimated remaining
- Errored counter is clickable — expands an inline error log showing batch errors as they happen
- Rate limiting shown as inline notice below progress bar: "Rate limited — retrying in 4s..." with countdown, bar pauses
- Free navigation allowed — user can leave the page without aborting

### Minimized progress indicator
- When navigating away from artifact explorer during cleanup, a progress pill appears in the HealthBar area
- Shows: "Cleanup: 340/892 ▸" — clicking navigates back to full progress view on artifact explorer page
- No abort button in minimized view — only available in full progress view
- HealthBar indicator disappears when cleanup completes or is aborted

### Abort experience
- Abort is immediate — no confirmation dialog (already-deleted artifacts can't be undone)
- Button shows "Aborting..." briefly while server confirms
- Same completion/verification view used for both completion and abort, with different header: "Cleanup Complete ✔" vs "Cleanup Aborted ■"
- Abort view adds "Remaining: 552" line showing unprocessed artifacts

### Post-deletion verification
- Three-column card: Before / Expected / Actual storage sizes
- "Actual" column updates via polling with decreasing frequency: every 30s for first 5 min, then 60s, then 5 min
- Green "Verified" badge when actual is within 5% of expected; auto-stops polling
- "GitLab statistics update asynchronously (~90 min)" notice shown prominently from the first poll
- Confirmed deletion count shown as stable green state regardless of statistics lag
- Manual refresh button always available
- Verification state accessible in Zustand — navigating away and back preserves it (lost on full page refresh)
- "Back to Explorer" and "Close" buttons at bottom

### Claude's Discretion
- Exact animation/transitions between modal → progress → verification states
- Progress bar styling and color
- HealthBar pill styling and position within the bar
- Error log styling and max height
- Polling implementation details (timer management, cleanup on unmount)
- Zustand store structure for cleanup state

</decisions>

<code_context>
## Existing Code Insights

### Reusable Assets
- `CleanupExecutor` (backend/src/services/cleanup-executor.ts): Fully built — batched GraphQL deletion, 429 backoff, abort, SSE broadcast. Ready to use.
- `CleanupSseClient` interface: subscribe/unsubscribe/sendEvent pattern for SSE consumers
- `BatchProgressEvent`, `CleanupCompleteEvent`, `CleanupAbortedEvent` types: Typed SSE event payloads
- Backend routes: `POST /cleanup/start`, `POST /cleanup/abort`, `GET /cleanup/stream` — all wired
- `CleanupPreviewPanel` (frontend): Has CSV export checkbox + Start Cleanup button — replace stub modal with real confirmation
- `useArtifactStore` (frontend): Project cache, selection state — extend with cleanup state or create dedicated store
- `formatBytes()`: Size formatting utility
- `HealthBar` / `HealthBarExpanded` (frontend): Integration point for minimized progress pill
- `StorageScanner.getProjectStats()` (backend): Can poll for current storage to compare against expected

### Established Patterns
- Individual Zustand selectors (Phase 11)
- SSE consumption: EventSource API already used in pipeline poller frontend
- Module-level refs outside Zustand for AbortController/streaming state (useArtifactStore pattern)
- Fastify `reply.hijack()` for SSE endpoints with heartbeat and dead client detection

### Integration Points
- `CleanupPreviewPanel`: Start Cleanup button → opens confirmation modal instead of stub
- `ArtifactExplorerPage`: Conditional rendering — table/filters vs progress view vs verification view
- `HealthBar`: New cleanup progress pill when cleanup active and user navigates away
- `useArtifactStore`: Needs to provide selected artifact IDs (not job IDs) to the cleanup start endpoint
- Backend `StartCleanupParams`: Expects `{ projectId, projectName, artifactIds[], startedBy }`

</code_context>

<specifics>
## Specific Ideas

- Progress card replaces page content (not overlay) — user's full attention on the operation
- HealthBar pill is the "minimize" pattern — like minimizing a dialog to the taskbar
- Same component for completion and abort (different header/state) — reduces code duplication
- Decreasing poll frequency matches reality: GitLab stats are slow, aggressive early polling catches fast instances

</specifics>

<deferred>
## Deferred Ideas

- Persistent cleanup history across sessions — Phase 15 (IndexedDB-backed audit log)
- Export cleanup results from history view — Phase 15
- Retry remaining artifacts after abort — could be future enhancement

</deferred>

---

*Phase: 14-cleanup-execution-verification*
*Context gathered: 2026-03-14*

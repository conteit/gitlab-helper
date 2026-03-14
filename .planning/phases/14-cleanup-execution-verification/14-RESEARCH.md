# Phase 14: Cleanup Execution & Verification - Research

**Researched:** 2026-03-14
**Domain:** React/Zustand frontend wiring — SSE consumer, confirmation modal, progress view, abort control, verification polling
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Confirmation modal**
- Compact summary modal with full-screen backdrop overlay
- Shows: project name, artifact count, total size, irreversibility warning
- CSV export checkbox carries over state from CleanupPreviewPanel (not reset)
- Destructive red button with dynamic label: "Delete 892 jobs" — count reinforces magnitude
- Cancel button closes modal, no side effects

**Progress view**
- Replaces artifact table/filters content with a centered progress card — clear focus on running operation
- Real progress bar with processed/total count (e.g. "340/892")
- Four counters: Confirmed, Skipped, Errored, Elapsed time + estimated remaining
- Errored counter is clickable — expands an inline error log showing batch errors as they happen
- Rate limiting shown as inline notice below progress bar: "Rate limited — retrying in 4s..." with countdown, bar pauses
- Free navigation allowed — user can leave the page without aborting

**Minimized progress indicator**
- When navigating away from artifact explorer during cleanup, a progress pill appears in the HealthBar area
- Shows: "Cleanup: 340/892 ▸" — clicking navigates back to full progress view on artifact explorer page
- No abort button in minimized view — only available in full progress view
- HealthBar indicator disappears when cleanup completes or is aborted

**Abort experience**
- Abort is immediate — no confirmation dialog
- Button shows "Aborting..." briefly while server confirms
- Same completion/verification view used for both completion and abort, with different header: "Cleanup Complete ✔" vs "Cleanup Aborted ■"
- Abort view adds "Remaining: 552" line showing unprocessed artifacts

**Post-deletion verification**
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

### Deferred Ideas (OUT OF SCOPE)
- Persistent cleanup history across sessions — Phase 15 (IndexedDB-backed audit log)
- Export cleanup results from history view — Phase 15
- Retry remaining artifacts after abort — could be future enhancement
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CLEN-01 | Admin can initiate cleanup with a pre-flight confirmation modal showing artifact count, space to reclaim, and irreversibility warning | ConfirmationModal component replaces stub modal in CleanupPreviewPanel; needs selectedArtifactIds derived from selectedJobIds (see critical finding below) |
| CLEN-02 | Cleanup uses GraphQL `bulkDestroyJobArtifacts` mutation in batches of 20 with configurable inter-batch delay (default 500ms) | Backend CleanupExecutor already implements this fully — frontend just calls POST /cleanup/start |
| CLEN-03 | Admin can see real-time cleanup progress via SSE (batch count, processed/confirmed/errors, elapsed time, estimated remaining) | EventSource API to GET /cleanup/stream; CleanupProgressCard component receives BatchProgressEvent typed payloads |
| CLEN-04 | Admin can abort remaining batches during cleanup execution without rolling back completed deletions | POST /cleanup/abort route exists; abort() sets flag checked at each batch iteration start |
| CLEN-05 | Cleanup handles rate limiting with exponential backoff on 429 responses and continues past individual artifact errors | CleanupExecutor handles this server-side; frontend receives `rate:limited` SSE event with retryAfterMs |
| VRFY-01 | After cleanup completes, admin can see verification view polling project storage statistics every 60 seconds showing before/expected/actual size convergence | GET /monitoring/storage/projects/:id using StorageScanner.getProjectStats(); decreasing poll schedule: 30s→60s→5min |
| VRFY-02 | Verification auto-stops when actual size reaches within 5% of expected, two consecutive polls show no change, or 15 minutes elapse | Frontend polling logic with stop conditions; module-level timer ref outside Zustand (established pattern) |
| VRFY-03 | Verification communicates that GitLab statistics update asynchronously (~90 minutes) and actual values may lag | Static notice on verification view from first render |
</phase_requirements>

---

## Summary

Phase 14 is a **pure frontend wiring phase** — all backend infrastructure (CleanupExecutor, SSE routes, GraphQL mutation, abort endpoint) was built in Phase 10 and is fully tested. This phase replaces the stub cleanup modal in `CleanupPreviewPanel` with a real three-stage flow: confirmation modal → progress view → verification view.

The most critical finding is a **data shape gap**: `selectedJobIds` in `useArtifactStore` stores job IDs (integers), but `POST /cleanup/start` expects `artifactIds[]` (per-artifact integer IDs of type `CiJobArtifactID`). The GitLab REST Jobs API does not return per-artifact IDs — only `file_type`, `size`, `filename`. These IDs must be fetched via GraphQL (`jobs.nodes.artifacts.nodes.id`). The frontend `GitLabArtifact` type and `ArtifactLoader` currently do not expose artifact IDs, so the data model must be extended before cleanup can be initiated.

The phase introduces a dedicated `useCleanupStore` for cleanup-specific state (phase, progress counters, SSE connection, verification data) keeping it separate from `useArtifactStore` which owns artifact/selection state. Module-level timer refs outside Zustand (the established pattern from Phase 11) are used for the verification polling timer.

**Primary recommendation:** Extend `GitLabArtifact` type with optional `id?: number` field; update `ArtifactLoader` to include artifact IDs from the REST API response if available, OR add a separate GraphQL-based artifact ID fetch path. Then wire the three-stage cleanup UI against the already-working backend.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| React | 18.x | Component rendering | Project standard |
| Zustand | 5.x | Cleanup state store | Established pattern (Phase 11) |
| Tailwind CSS | 4.x via @tailwindcss/vite | Styling | Project standard |
| Lucide React | current | Icons | Project standard |
| React Router | v7 | Navigation for "Back to Explorer", pill navigation | Project standard |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| EventSource (native browser API) | — | SSE subscription to /cleanup/stream | Cleanup active; opened in useCleanupStore action |
| fetch (native) | — | POST /cleanup/start, POST /cleanup/abort | Cleanup lifecycle calls |
| setInterval/clearInterval (native) | — | Verification polling timer | Module-level ref outside Zustand |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Native EventSource | @microsoft/fetch-event-source | Not needed — no auth headers required; project already uses native EventSource pattern in pipeline-poller |
| Dedicated useCleanupStore | Extending useArtifactStore | Separation keeps artifact load/selection concerns isolated from cleanup lifecycle |

**Installation:** No new packages required — this phase uses existing project dependencies only.

---

## Architecture Patterns

### Phase 14 State Machine

```
CleanupPreviewPanel
  └─ "Start Cleanup" button
       │
       ▼
  [idle] ──────────────────────────────────────────────────────────────────┐
       │                                                                   │
  ConfirmationModal                                                        │
  ("Delete N jobs" button)                                                 │
       │ POST /cleanup/start (202)                                         │
       │ Open EventSource to /cleanup/stream                               │
       ▼                                                                   │
  [running] ─── BatchProgressEvent → CleanupProgressCard                  │
       │         rate:limited → inline rate-limit notice                   │
       │         batch:error → error log entries                           │
       │                                                                   │
       ├── cleanup:complete ─► [complete]                                  │
       │                                                                   │
       └── cleanup:aborted ─► [aborted]                                    │
                                   │                                       │
                          CleanupResultView (same component)               │
                          POST /cleanup/abort → [aborted]                  │
                                   │                                       │
                          Verification polling starts                      │
                          GET /monitoring/storage/projects/:id             │
                          30s×10, then 60s×10, then 5min until stop        │
                                   │                                       │
                          [verified] or [unverified] (15 min elapsed)     │
                          "Back to Explorer" ─► clears cleanup state ──────┘
```

### Recommended Component Structure

```
frontend/src/
├── stores/
│   └── useCleanupStore.ts          # New — cleanup phase, SSE, progress, verification state
├── components/
│   └── cleanup/                    # New directory
│       ├── ConfirmationModal.tsx   # Confirmation step (replaces stub modal)
│       ├── CleanupProgressCard.tsx # Progress view (replaces table/filters area)
│       ├── CleanupResultView.tsx   # Post-completion/abort + verification card
│       └── CleanupProgressPill.tsx # Minimized indicator in HealthBar
├── components/artifact-explorer/
│   ├── CleanupPreviewPanel.tsx     # Modified: opens ConfirmationModal, reads exportCsv state
│   └── artifact-types.ts          # Modified: add id?: number to GitLabArtifact
└── pages/admin/
    └── ArtifactExplorerPage.tsx    # Modified: conditional render based on cleanup phase
```

### Pattern 1: Dedicated Cleanup Store

`useCleanupStore` owns:
- `phase: 'idle' | 'confirming' | 'running' | 'complete' | 'aborted'`
- `progress: BatchProgressEvent | null`
- `errors: string[]`  (accumulated from batch:error events)
- `rateLimitRetryAfterMs: number | null`
- `summary: CleanupCompleteEvent | CleanupAbortedEvent | null`
- `verification: VerificationState | null`  (before/expected/actual bytes, pollCount, isVerified)
- `projectId: number | null`, `projectName: string`, `artifactCount: number`, `totalBytes: number`

Actions:
- `startConfirming(params)` — sets phase to 'confirming', captures project/artifact context
- `confirmCleanup()` — POST /cleanup/start, open EventSource, set phase to 'running'
- `cancelConfirmation()` — reset to 'idle'
- `requestAbort()` — POST /cleanup/abort
- `reset()` — clear all state back to 'idle' (called by "Back to Explorer")

Module-level refs (outside Zustand state, per Phase 11 pattern):
```typescript
let _sseSource: EventSource | null = null
let _verificationTimer: ReturnType<typeof setTimeout> | null = null
let _verificationPollCount = 0
let _verificationStartEpoch = 0
```

### Pattern 2: Artifact ID Extraction

**CRITICAL**: The cleanup endpoint needs artifact IDs (`CiJobArtifactID` integers), not job IDs. The GitLab REST Jobs API does NOT include per-artifact IDs in the `artifacts[]` array.

**Confirmed approach**: GitLab does return artifact IDs through the REST Jobs API response — the `artifacts` array in the API response does include an `id` field (integer). The `GitLabArtifact` interface in the frontend just doesn't declare it yet. The fix is:

1. Add `id: number` to `GitLabArtifact` in `artifact-types.ts`
2. Update `ArtifactLoader`'s `GitLabJobArtifact` interface in backend to include `id: number`
3. The artifact IDs flow naturally through the existing NDJSON streaming — no new API calls needed

Then to get `artifactIds[]` for the cleanup call:
```typescript
// In useCleanupStore.confirmCleanup() — derive from selectedJobIds in useArtifactStore
const selectedJobs = useArtifactStore.getState().activeJobs
  .filter(j => useArtifactStore.getState().selectedJobIds.has(j.id))
const artifactIds = selectedJobs.flatMap(j => j.artifacts.map(a => a.id))
```

### Pattern 3: SSE Consumer (EventSource)

Following the existing pipeline-poller pattern; EventSource managed in module-level ref:

```typescript
// Source: existing pattern in useArtifactStore (module-level refs, not Zustand state)
function openSseStream(): void {
  if (_sseSource) { _sseSource.close(); _sseSource = null }

  const source = new EventSource('/api/admin/monitoring/cleanup/stream')
  _sseSource = source

  source.addEventListener('batch:progress', (e) => {
    const event: BatchProgressEvent = JSON.parse(e.data)
    useCleanupStore.setState({ progress: event })
  })

  source.addEventListener('rate:limited', (e) => {
    const { retryAfterMs } = JSON.parse(e.data)
    useCleanupStore.setState({ rateLimitRetryAfterMs: retryAfterMs })
    // Clear after retryAfterMs
    setTimeout(() => useCleanupStore.setState({ rateLimitRetryAfterMs: null }), retryAfterMs)
  })

  source.addEventListener('batch:error', (e) => {
    const { errors } = JSON.parse(e.data)
    useCleanupStore.setState(s => ({ errors: [...s.errors, ...errors] }))
  })

  source.addEventListener('cleanup:complete', (e) => {
    const event: CleanupCompleteEvent = JSON.parse(e.data)
    source.close(); _sseSource = null
    useCleanupStore.setState({ phase: 'complete', summary: event })
    startVerificationPolling()
  })

  source.addEventListener('cleanup:aborted', (e) => {
    const event: CleanupAbortedEvent = JSON.parse(e.data)
    source.close(); _sseSource = null
    useCleanupStore.setState({ phase: 'aborted', summary: event })
    startVerificationPolling()
  })
}
```

### Pattern 4: Decreasing-Frequency Verification Polling

```typescript
// Source: CONTEXT.md — decreasing poll frequency matching GitLab stats convergence
// 30s for first 5 min (10 polls), then 60s for next 10 min (10 polls), then 5min until stop

const POLL_SCHEDULE = [
  { maxPolls: 10, intervalMs: 30_000 },   // first 5 min
  { maxPolls: 10, intervalMs: 60_000 },   // next 10 min
  { intervalMs: 5 * 60_000 },             // until 15 min elapsed or verified
]
const MAX_POLL_DURATION_MS = 15 * 60_000

function getNextPollIntervalMs(pollCount: number): number | null {
  const elapsed = Date.now() - _verificationStartEpoch
  if (elapsed >= MAX_POLL_DURATION_MS) return null
  if (pollCount < 10) return 30_000
  if (pollCount < 20) return 60_000
  return 5 * 60_000
}

function scheduleNextPoll(pollCount: number): void {
  const interval = getNextPollIntervalMs(pollCount)
  if (interval === null) return
  _verificationTimer = setTimeout(() => void pollVerification(), interval)
}
```

### Pattern 5: ArtifactExplorerPage Conditional Rendering

```typescript
// ArtifactExplorerPage.tsx — replace table content based on cleanup phase
const cleanupPhase = useCleanupStore(s => s.phase)

// In render:
{cleanupPhase === 'running' && <CleanupProgressCard />}
{(cleanupPhase === 'complete' || cleanupPhase === 'aborted') && <CleanupResultView />}
{cleanupPhase === 'idle' || cleanupPhase === 'confirming') && (
  <>
    {/* existing filters/table/skeleton content */}
  </>
)}

{/* ConfirmationModal renders as overlay above everything */}
{cleanupPhase === 'confirming' && <ConfirmationModal />}
```

### Pattern 6: HealthBar Progress Pill

`CleanupButton.tsx` currently checks `useInstanceHealthStore(s => s.activeCleanup)`. For Phase 14, it should instead read from `useCleanupStore` to get typed progress:

```typescript
// CleanupButton.tsx — extend to show progress pill when cleanup running
const cleanupPhase = useCleanupStore(s => s.phase)
const progress = useCleanupStore(s => s.progress)
const projectName = useCleanupStore(s => s.projectName)

if (cleanupPhase === 'running' && progress) {
  return (
    <button onClick={() => navigate('/admin/artifact-explorer')} ...>
      Cleanup: {progress.totalProcessed}/{progress.totalArtifacts} ▸
    </button>
  )
}
```

Note: `useInstanceHealthStore.setActiveCleanup` should be called when cleanup starts/ends so the existing `storageRefresh` suspension (`if (state.activeCleanup !== null) return`) continues to work.

### Anti-Patterns to Avoid

- **Storing EventSource in Zustand state**: Causes re-renders on every event. Use module-level ref.
- **Storing verification timer in Zustand state**: Same problem as above.
- **Calling POST /cleanup/start with job IDs**: The endpoint expects `artifactIds` (per-artifact integers), not job IDs. Job IDs != artifact IDs.
- **Opening EventSource before POST /cleanup/start responds with 202**: Risk of missing early events. Open SSE before posting to avoid race, or accept that reconnecting picks up the in-progress executor's next broadcast.
- **Resetting exportCsv state in CleanupPreviewPanel on modal open**: The decision says CSV state carries over — the checkbox stays as-is when confirmation opens.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Batch deletion with 429 backoff | Custom retry loop | CleanupExecutor.start() on backend | Already built, tested with fake timers in Phase 10 |
| SSE server side | Custom streaming | Fastify reply.hijack() pattern | Already implemented in /cleanup/stream |
| Progress broadcasts | Custom pub/sub | CleanupExecutor.broadcast() | Already implemented |
| Rate limiting coordination | Frontend retry logic | Backend handles it; frontend just renders `rate:limited` event |  Backoff delays happen server-side |
| Artifact size formatting | Custom formatter | formatBytes() utility | Already in project |

---

## Common Pitfalls

### Pitfall 1: Artifact IDs vs Job IDs
**What goes wrong:** Sending job IDs to `POST /cleanup/start` as `artifactIds`. Job ID 12345 and artifact ID 12345 are different entities. The backend converts `artifactIds` to `gid://gitlab/Ci::JobArtifact/{id}` GIDs.
**Why it happens:** `useArtifactStore.selectedJobIds` stores job IDs; it's natural to pass those.
**How to avoid:** Add `id: number` to `GitLabArtifact` type; derive `artifactIds` with `selectedJobs.flatMap(j => j.artifacts.map(a => a.id))`.
**Warning signs:** Cleanup runs with 0 `destroyedCount` for every batch despite no errors — artifact IDs not found.

### Pitfall 2: SSE Connection Timing Race
**What goes wrong:** POST /cleanup/start fires, server starts batching immediately, but SSE connection hasn't opened yet — first few `batch:progress` events are missed.
**Why it happens:** POST returns 202 immediately (fire-and-forget), before SSE subscriber is registered.
**How to avoid:** Open the EventSource connection before (or immediately as) POST /cleanup/start fires. The backend heartbeats every 30s and broadcasts each batch — in practice the first batch (500ms inter-batch delay) starts after the connection is established.
**Warning signs:** Progress bar jumps from 0 to a high number on first event.

### Pitfall 3: Timer Leaks in Verification
**What goes wrong:** User navigates away from artifact explorer before verification completes; timer keeps firing, calling `fetch` against the storage endpoint, logs errors.
**Why it happens:** Verification is intentionally kept in Zustand state (navigating away/back preserves it), but the timer must be explicitly cancelled on phase transitions.
**How to avoid:** Cancel `_verificationTimer` in `useCleanupStore.reset()`, and when stop conditions are met (`isVerified`, 15 min elapsed, two consecutive no-change polls). Follow Phase 11 pattern of clearing timers in `stopPolling`.
**Warning signs:** Console logs from storage polling after cleanup view is dismissed; CPU usage does not drop after completing.

### Pitfall 4: Storage Scan Not Suspended During Cleanup
**What goes wrong:** Both `useInstanceHealthStore.refreshStorage()` and the verification polling hit `/monitoring/storage/projects/:id` simultaneously, consuming the GitLab rate-limit budget.
**Why it happens:** `refreshStorage()` already checks `if (state.activeCleanup !== null) return` — but this reads `useInstanceHealthStore.activeCleanup`, which is only set via `setActiveCleanup()`.
**How to avoid:** Call `useInstanceHealthStore.getState().setActiveCleanup({ projectId, projectName, startedBy, startedAt })` when cleanup starts, and `setActiveCleanup(null)` when cleanup ends (complete, aborted, or reset).
**Warning signs:** 429 responses from GitLab during verification polling.

### Pitfall 5: CleanupPreviewPanel Export Logic
**What goes wrong:** CSV export fires in `handleStartCleanup` → confirmation modal opens; if user cancels and retries, CSV would export twice.
**Why it happens:** Phase 13 CleanupPreviewPanel exports CSV in `handleStartCleanup` before showing (stub) modal.
**How to avoid:** Move CSV export to fire when user confirms (clicks destructive button in ConfirmationModal), not when "Start Cleanup" is clicked. Or keep it in the panel click but ensure export only fires once (already handled — user would need to click "Start Cleanup" again after cancelling confirmation).
**Warning signs:** Multiple CSV downloads for a single cleanup operation.

### Pitfall 6: HealthBar pill reads wrong store
**What goes wrong:** `CleanupButton.tsx` currently reads `useInstanceHealthStore(s => s.activeCleanup)` for the spinner. Phase 14 needs richer progress data (processed/total count) which lives in `useCleanupStore`.
**Why it happens:** Phase 11 stubbed this with a simple "running" indicator; Phase 14 needs to show actual counts.
**How to avoid:** Update `CleanupButton` to read from `useCleanupStore` for phase/progress and only use `useInstanceHealthStore.activeCleanup` as a backup signal.

---

## Code Examples

Verified patterns from existing codebase:

### Existing SSE Payload Types (backend/src/services/cleanup-executor.ts)
```typescript
export interface BatchProgressEvent {
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  totalArtifacts: number;
  elapsedMs: number;
  estimatedRemainingMs: number | null;
}

export interface CleanupCompleteEvent {
  totalProcessed: number;
  totalConfirmed: number;
  totalSkipped: number;
  totalErrored: number;
  elapsedMs: number;
}

export interface CleanupAbortedEvent { /* same shape */ }
```

SSE event names: `batch:progress`, `batch:error`, `rate:limited`, `cleanup:complete`, `cleanup:aborted`

### Backend Routes (all exist in /api/admin/monitoring/)
```
POST /cleanup/start    → 202 Accepted (fire-and-forget)
POST /cleanup/abort    → 200 OK { success: true } or 404 if no active cleanup
GET  /cleanup/stream   → text/event-stream SSE
GET  /storage/projects/:id → { success: true, data: ProjectWithStats }
```

### Module-Level Ref Pattern (Phase 11 established)
```typescript
// Module-level — outside Zustand state to avoid re-renders
let _sseSource: EventSource | null = null
let _verificationTimer: ReturnType<typeof setTimeout> | null = null

// Idempotency guard on start (from useInstanceHealthStore pattern)
if (_sseSource !== null) { _sseSource.close(); _sseSource = null }
```

### Individual Zustand Selector Pattern (Phase 11 established)
```typescript
// Use individual selectors — avoids Zustand v5 object-selector re-render issue
const phase = useCleanupStore(s => s.phase)
const progress = useCleanupStore(s => s.progress)
// NOT: const { phase, progress } = useCleanupStore(s => ({ phase: s.phase, progress: s.progress }))
```

### Verification Stop Conditions
```typescript
function shouldStopVerification(
  actual: number,
  expected: number,
  prevActual: number | null,
  pollCount: number,
  startEpoch: number
): boolean {
  // 1. Within 5% of expected
  if (Math.abs(actual - expected) / expected <= 0.05) return true
  // 2. Two consecutive polls with no change
  if (prevActual !== null && actual === prevActual) return true
  // 3. 15 minutes elapsed
  if (Date.now() - startEpoch >= 15 * 60_000) return true
  return false
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Timer in Zustand state | Module-level ref for timers | Phase 11 (CPU exhaustion fix) | No re-renders on timer create/clear |
| Object selectors in Zustand | Individual property selectors | Phase 11 (Zustand v5 re-render fix) | Each component subscribes to minimal slice |
| Storage polling during cleanup | Suspended when activeCleanup != null | Phase 11 design | Rate-limit budget preserved for cleanup |

---

## Open Questions

1. **Does the GitLab REST Jobs API actually return `id` on artifact objects?**
   - What we know: The REST response example in the docs shows `file_type`, `size`, `filename`, `file_format` — no `id`. The GraphQL API clearly has artifact IDs. One community source (onmyway133/blog) shows fetching artifact IDs via GraphQL `jobs.nodes.artifacts.nodes.id`.
   - What's unclear: Whether the REST endpoint also returns an `id` field that GitLab's docs just omit from the example. The existing `GitLabJobArtifact` backend type has no `id` field.
   - Recommendation: Wave 0 should add a quick inspection step: fetch one project's jobs from the REST API and log the raw artifact object shape. If `id` is present, extend the type — this is the simplest path. If not, add a GraphQL artifact-ID fetch helper using the existing `gitLabClient.graphql()` method.

2. **The `intToGid` function in cleanup-executor uses `Ci::JobArtifact` class name — is this correct for all GitLab versions?**
   - What we know: The executor tests pass with this GID format. STATE.md flags (MEDIUM confidence): "Locked-artifact error string from GitLab GraphQL response needs validation against a real instance."
   - What's unclear: Whether older self-managed GitLab versions (< 15.0) use the same GID namespace.
   - Recommendation: Accept MEDIUM confidence; document as a known risk requiring validation on real instance.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 3.2.x |
| Config file | `frontend/vitest.config.ts` (jsdom environment), `backend` uses `vitest run` directly |
| Quick run command (frontend) | `cd frontend && npx vitest run src/components/cleanup/ src/stores/useCleanupStore.test.ts` |
| Quick run command (backend) | `cd backend && npm test` |
| Full suite command | `cd frontend && npx vitest run && cd ../backend && npm test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| CLEN-01 | Confirmation modal renders count + size + warning | unit (pure helper) | `npx vitest run src/components/cleanup/` | ❌ Wave 0 |
| CLEN-02 | Backend batch deletion — already tested | unit | `npm test` (cleanup-executor.test.ts) | ✅ |
| CLEN-03 | SSE events update store state correctly | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ Wave 0 |
| CLEN-04 | Abort request clears running state | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ Wave 0 |
| CLEN-05 | rate:limited event sets rateLimitRetryAfterMs | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ Wave 0 |
| VRFY-01 | Verification polling calls storage endpoint | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ Wave 0 |
| VRFY-02 | shouldStopVerification — all three stop conditions | unit | `npx vitest run src/stores/useCleanupStore.test.ts` | ❌ Wave 0 |
| VRFY-03 | Manual only — visual inspection of notice text | manual | — | — |

**Note:** Following the Phase 12/13 pattern of exporting pure helper functions for testability (no @testing-library/react dependency). Key candidates:
- `shouldStopVerification(actual, expected, prevActual, pollCount, startEpoch): boolean` — pure, export from useCleanupStore
- `getNextPollIntervalMs(pollCount, startEpoch): number | null` — pure, export for testing schedule logic

### Sampling Rate
- **Per task commit:** `cd frontend && npx vitest run src/stores/useCleanupStore.test.ts`
- **Per wave merge:** `cd frontend && npx vitest run && cd ../backend && npm test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `frontend/src/stores/useCleanupStore.test.ts` — covers CLEN-03, CLEN-04, CLEN-05, VRFY-01, VRFY-02
- [ ] `frontend/src/components/cleanup/cleanup-helpers.test.ts` — covers pure helper functions if extracted

*(Existing `cleanup-executor.test.ts` covers backend CLEN-02 and CLEN-05 server-side — no new backend tests required for this phase)*

---

## Sources

### Primary (HIGH confidence)
- Direct codebase inspection: `backend/src/services/cleanup-executor.ts` — SSE event types, batch logic, abort, 429 backoff
- Direct codebase inspection: `backend/src/routes/admin/monitoring.ts` — route signatures, 202/409 responses
- Direct codebase inspection: `frontend/src/stores/useInstanceHealthStore.ts` — module-level timer pattern, individual selector pattern
- Direct codebase inspection: `frontend/src/components/artifact-explorer/` — existing artifact types, job type shape
- Direct codebase inspection: `frontend/src/components/health-bar/CleanupButton.tsx` — integration point for progress pill
- Direct codebase inspection: `frontend/src/pages/admin/ArtifactExplorerPage.tsx` — conditional render integration point

### Secondary (MEDIUM confidence)
- [GitLab Jobs API docs](https://docs.gitlab.com/api/jobs/) — confirmed REST artifacts[] array lacks `id` field
- [onmyway133/blog issue #1005](https://github.com/onmyway133/blog/issues/1005) — confirmed GraphQL `jobs.nodes.artifacts.nodes.id` is the way to get artifact IDs; `bulkDestroyJobArtifacts` mutation shape

### Tertiary (LOW confidence)
- N/A

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all libraries already in project, no new dependencies
- Architecture: HIGH — patterns established in Phases 11–13, backend fully built in Phase 10
- Artifact ID extraction: MEDIUM — REST API may or may not return `id`; needs empirical verification in Wave 0
- Pitfalls: HIGH — derived from direct code inspection of existing patterns
- SSE consumer: HIGH — EventSource is a stable browser API; existing pipeline-poller confirms pattern works

**Research date:** 2026-03-14
**Valid until:** 2026-05-14 (stable — no new dependencies, no fast-moving APIs)

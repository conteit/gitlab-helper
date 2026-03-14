import { create } from 'zustand'
import { useArtifactStore } from './useArtifactStore'
import { useInstanceHealthStore } from './useInstanceHealthStore'
import { putRecord, isIndexedDbAvailable, type CleanupHistoryRecord } from '../db/cleanupHistoryDb'

// ─── SessionStorage helpers for cleanedJobIds ────────────────────────────────

const CLEANED_KEY = 'cleanup:cleanedJobIds'

function loadCleanedJobIds(): Set<number> {
  try {
    const raw = sessionStorage.getItem(CLEANED_KEY)
    if (!raw) return new Set()
    return new Set(JSON.parse(raw) as number[])
  } catch {
    return new Set()
  }
}

function saveCleanedJobIds(ids: Set<number>): void {
  try {
    if (ids.size === 0) {
      sessionStorage.removeItem(CLEANED_KEY)
    } else {
      sessionStorage.setItem(CLEANED_KEY, JSON.stringify([...ids]))
    }
  } catch {
    // quota exceeded — non-critical
  }
}

// ─── Backend API event shapes (mirrored from backend, no imports) ─────────────

export interface BatchProgressEvent {
  jobId: number
  jobResult: 'confirmed' | 'skipped' | 'errored'
  totalProcessed: number
  totalConfirmed: number
  totalSkipped: number
  totalErrored: number
  totalArtifacts: number
  elapsedMs: number
  estimatedRemainingMs: number | null
}

export interface CleanupSummaryEvent {
  totalProcessed: number
  totalConfirmed: number
  totalSkipped: number
  totalErrored: number
  elapsedMs: number
}

// ─── Verification shape ───────────────────────────────────────────────────────

interface VerificationState {
  beforeBytes: number
  expectedBytes: number
  actualBytes: number | null
  pollCount: number
  isVerified: boolean
  lastActualBytes: number | null
}

// ─── Store state ──────────────────────────────────────────────────────────────

interface CleanupState {
  phase: 'idle' | 'confirming' | 'running' | 'complete' | 'aborted'
  dialogOpen: boolean
  progress: BatchProgressEvent | null
  errors: string[]
  rateLimitRetryAfterMs: number | null
  summary: CleanupSummaryEvent | null
  verification: VerificationState | null
  projectId: number | null
  projectName: string
  artifactCount: number
  totalBytes: number
  /** Job IDs confirmed deleted — used to mark rows in the artifact table */
  cleanedJobIds: Set<number>
  /** Job IDs pending deletion (selected but not yet processed) */
  pendingJobIds: Set<number>
}

interface CleanupActions {
  startConfirming(params: {
    projectId: number
    projectName: string
    artifactCount: number
    totalBytes: number
    beforeBytes: number
  }): void
  confirmCleanup(): Promise<void>
  cancelConfirmation(): void
  requestAbort(): Promise<void>
  openDialog(): void
  closeDialog(): void
  reset(): void
  triggerVerificationPoll(): void
  checkActiveCleanup(): Promise<void>
}

// ─── Module-level refs (outside Zustand to prevent re-renders) ────────────────

let _sseSource: EventSource | null = null
let _verificationTimer: ReturnType<typeof setTimeout> | null = null
let _verificationPollCount = 0
let _verificationStartEpoch = 0
let _rateLimitClearTimer: ReturnType<typeof setTimeout> | null = null

// ─── IndexedDB tracking refs ──────────────────────────────────────────────────

let _currentHistoryRecordId: string | null = null
let _currentHistoryStartedAt: number = 0

// ─── Pure helper functions (exported for testing) ─────────────────────────────

/**
 * Determines whether verification polling should stop.
 *
 * Stops when:
 * - actual bytes are within 5% of expected bytes (successful cleanup confirmed)
 * - two consecutive polls return the same value and pollCount >= 2 (stable state)
 * - 15 minutes have elapsed since verification started (timeout)
 */
export function shouldStopVerification(
  actual: number,
  expected: number,
  prevActual: number | null,
  pollCount: number,
  startEpoch: number
): boolean {
  // Within 5% of expected — guard against division by zero when expected = 0
  if (expected > 0 && Math.abs(actual - expected) / expected <= 0.05) return true
  // Two consecutive polls with same value
  if (prevActual !== null && actual === prevActual && pollCount >= 2) return true
  // 15 minute timeout
  if (Date.now() - startEpoch >= 15 * 60_000) return true
  return false
}

/**
 * Returns the delay in milliseconds until the next verification poll.
 *
 * Uses decreasing frequency:
 * - polls 0-9 (first ~5 min): every 30 seconds
 * - polls 10-19 (next ~10 min): every 60 seconds
 * - polls 20+ (beyond 15 min): every 5 minutes
 *
 * Returns null if 15 minutes have elapsed (should stop).
 */
export function getNextPollIntervalMs(pollCount: number, startEpoch: number): number | null {
  const elapsed = Date.now() - startEpoch
  if (elapsed >= 15 * 60_000) return null
  if (pollCount < 10) return 30_000   // first 5 min
  if (pollCount < 20) return 60_000   // next 10 min
  return 5 * 60_000                   // then every 5 min
}

// ─── IndexedDB helpers ────────────────────────────────────────────────────────

/**
 * Builds a CleanupHistoryRecord from current store state plus optional overrides.
 * Uses module-level vars for id and startedAt.
 */
function buildCurrentHistoryRecord(
  state: CleanupState,
  statusOverride: CleanupHistoryRecord['status'],
  summaryOverride?: CleanupHistoryRecord['summary']
): CleanupHistoryRecord | null {
  if (_currentHistoryRecordId === null || state.projectId === null) return null
  return {
    id: _currentHistoryRecordId,
    startedAt: _currentHistoryStartedAt,
    projectId: state.projectId,
    projectName: state.projectName,
    artifactCount: state.artifactCount,
    totalBytes: state.totalBytes,
    status: statusOverride,
    summary: summaryOverride !== undefined ? summaryOverride : state.summary,
    verification: state.verification
      ? {
          beforeBytes: state.verification.beforeBytes,
          expectedBytes: state.verification.expectedBytes,
          actualBytes: state.verification.actualBytes,
          pollCount: state.verification.pollCount,
          isVerified: state.verification.isVerified,
        }
      : null,
    errors: state.errors,
  }
}

// ─── Private helpers ──────────────────────────────────────────────────────────

function closeSseStream(): void {
  if (_sseSource) {
    _sseSource.close()
    _sseSource = null
  }
}

function clearVerificationTimer(): void {
  if (_verificationTimer !== null) {
    clearTimeout(_verificationTimer)
    _verificationTimer = null
  }
}

function clearRateLimitTimer(): void {
  if (_rateLimitClearTimer !== null) {
    clearTimeout(_rateLimitClearTimer)
    _rateLimitClearTimer = null
  }
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useCleanupStore = create<CleanupState & CleanupActions>()(
  (set, get) => ({
    // ── Initial state ──────────────────────────────────────────────────────
    phase: 'idle',
    dialogOpen: false,
    progress: null,
    errors: [],
    rateLimitRetryAfterMs: null,
    summary: null,
    verification: null,
    projectId: null,
    projectName: '',
    artifactCount: 0,
    totalBytes: 0,
    cleanedJobIds: loadCleanedJobIds(),
    pendingJobIds: new Set(),

    // ── startConfirming ────────────────────────────────────────────────────
    startConfirming({ projectId, projectName, artifactCount, totalBytes, beforeBytes }) {
      set({
        phase: 'confirming',
        projectId,
        projectName,
        artifactCount,
        totalBytes,
        verification: {
          beforeBytes,
          expectedBytes: beforeBytes - totalBytes,
          actualBytes: null,
          pollCount: 0,
          isVerified: false,
          lastActualBytes: null,
        },
        progress: null,
        errors: [],
        rateLimitRetryAfterMs: null,
        summary: null,
      })
    },

    // ── confirmCleanup ─────────────────────────────────────────────────────
    async confirmCleanup(): Promise<void> {
      const state = get()
      if (state.phase !== 'confirming' || state.projectId === null) return

      // Collect selected job IDs — backend resolves artifact IDs via GraphQL
      const selectedJobIds = [...useArtifactStore.getState().selectedJobIds]

      // Stop any in-flight artifact fetching — no point streaming jobs during cleanup
      useArtifactStore.getState().stopLoading()

      // Notify health store to suspend storage polling (shares rate-limit budget)
      useInstanceHealthStore.getState().setActiveCleanup({
        projectId: state.projectId,
        projectName: state.projectName,
        startedBy: 0, // unknown in frontend context — backend tracks the actual user
        startedAt: new Date(),
      })

      // Open SSE BEFORE posting to avoid missing early events
      openSseStream()

      set({ phase: 'running', dialogOpen: true, pendingJobIds: new Set(selectedJobIds), cleanedJobIds: new Set() })

      // Write initial IndexedDB history record (fire-and-forget — must NOT block cleanup)
      if (isIndexedDbAvailable()) {
        const recordId = crypto.randomUUID()
        _currentHistoryRecordId = recordId
        _currentHistoryStartedAt = Date.now()
        void putRecord({
          id: recordId,
          startedAt: _currentHistoryStartedAt,
          projectId: state.projectId!,
          projectName: state.projectName,
          artifactCount: state.artifactCount,
          totalBytes: state.totalBytes,
          status: 'running',
          summary: null,
          verification: state.verification
            ? {
                beforeBytes: state.verification.beforeBytes,
                expectedBytes: state.verification.expectedBytes,
                actualBytes: null,
                pollCount: 0,
                isVerified: false,
              }
            : null,
          errors: [],
        }).catch(() => {})
      }

      try {
        const res = await fetch('/api/admin/monitoring/cleanup/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: state.projectId,
            projectName: state.projectName,
            jobIds: selectedJobIds,
          }),
        })

        if (!res.ok) {
          const text = await res.text().catch(() => '')
          closeSseStream()
          useInstanceHealthStore.getState().setActiveCleanup(null)
          set({
            phase: 'confirming',
            errors: [`Failed to start cleanup: HTTP ${res.status} ${text}`],
          })
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Network error'
        closeSseStream()
        useInstanceHealthStore.getState().setActiveCleanup(null)
        set({
          phase: 'confirming',
          errors: [`Failed to start cleanup: ${message}`],
        })
      }
    },

    // ── cancelConfirmation ─────────────────────────────────────────────────
    cancelConfirmation(): void {
      set({
        phase: 'idle',
        dialogOpen: false,
        projectId: null,
        projectName: '',
        artifactCount: 0,
        totalBytes: 0,
        verification: null,
        progress: null,
        errors: [],
        rateLimitRetryAfterMs: null,
        summary: null,
        // Preserve cleanedJobIds from previous cleanups
        pendingJobIds: new Set(),
      })
    },

    // ── requestAbort ───────────────────────────────────────────────────────
    async requestAbort(): Promise<void> {
      // Does not change phase — waits for cleanup:aborted SSE event
      try {
        await fetch('/api/admin/monitoring/cleanup/abort', { method: 'POST' })
      } catch {
        // Ignore network errors — backend will still abort eventually
      }
    },

    // ── openDialog / closeDialog ────────────────────────────────────────────
    openDialog(): void {
      set({ dialogOpen: true })
    },
    closeDialog(): void {
      set({ dialogOpen: false })
    },

    // ── triggerVerificationPoll ────────────────────────────────────────────
    triggerVerificationPoll(): void {
      clearVerificationTimer()
      void pollVerification()
    },

    // ── reset ──────────────────────────────────────────────────────────────
    reset(): void {
      closeSseStream()
      clearVerificationTimer()
      clearRateLimitTimer()

      // Clear IndexedDB tracking ref
      _currentHistoryRecordId = null

      // Resume storage polling
      useInstanceHealthStore.getState().setActiveCleanup(null)

      // Clear selection for cleaned jobs (they stay in the table with badges)
      useArtifactStore.setState({ selectedJobIds: new Set() })

      // Keep cleanedJobIds so table continues to show "Deleted" badges
      set({
        phase: 'idle',
        dialogOpen: false,
        progress: null,
        errors: [],
        rateLimitRetryAfterMs: null,
        summary: null,
        verification: null,
        projectId: null,
        projectName: '',
        artifactCount: 0,
        totalBytes: 0,
        pendingJobIds: new Set(),
      })
    },

    // ── checkActiveCleanup ──────────────────────────────────────────────
    async checkActiveCleanup(): Promise<void> {
      try {
        const res = await fetch('/api/admin/monitoring/cleanup/status')
        if (!res.ok) return
        const data = await res.json()
        if (data.active && get().phase === 'idle') {
          set({
            phase: 'running',
            dialogOpen: true,
            projectId: data.projectId,
            projectName: data.projectName,
          })
          useInstanceHealthStore.getState().setActiveCleanup({
            projectId: data.projectId,
            projectName: data.projectName,
            startedBy: 0,
            startedAt: new Date(data.startedAt),
          })
          openSseStream()
        }
      } catch {
        // Ignore — cleanup status check is best-effort
      }
    },
  })
)

// Sync cleanedJobIds to sessionStorage on every change
let _prevCleanedJobIds = useCleanupStore.getState().cleanedJobIds
useCleanupStore.subscribe((state) => {
  if (state.cleanedJobIds !== _prevCleanedJobIds) {
    _prevCleanedJobIds = state.cleanedJobIds
    saveCleanedJobIds(state.cleanedJobIds)
  }
})

// ─── Private SSE logic (module-level, references store via getState) ──────────

function openSseStream(): void {
  closeSseStream()

  const source = new EventSource('/api/admin/monitoring/cleanup/stream')
  _sseSource = source

  source.addEventListener('batch:progress', (e: MessageEvent) => {
    const data: BatchProgressEvent = JSON.parse(e.data)
    useCleanupStore.setState((s) => {
      const cleanedJobIds = new Set(s.cleanedJobIds)
      const pendingJobIds = new Set(s.pendingJobIds)
      if (data.jobResult === 'confirmed') {
        cleanedJobIds.add(data.jobId)
      }
      pendingJobIds.delete(data.jobId)
      return { progress: data, cleanedJobIds, pendingJobIds }
    })
  })

  source.addEventListener('batch:error', (e: MessageEvent) => {
    const data: { message: string } = JSON.parse(e.data)
    useCleanupStore.setState((s) => ({ errors: [...s.errors, data.message] }))
    if (isIndexedDbAvailable() && _currentHistoryRecordId !== null) {
      const current = useCleanupStore.getState()
      const record = buildCurrentHistoryRecord(current, 'running')
      if (record) void putRecord(record).catch(() => {})
    }
  })

  source.addEventListener('rate:limited', (e: MessageEvent) => {
    const data: { retryAfterMs: number } = JSON.parse(e.data)
    clearRateLimitTimer()
    useCleanupStore.setState({ rateLimitRetryAfterMs: data.retryAfterMs })
    _rateLimitClearTimer = setTimeout(() => {
      useCleanupStore.setState({ rateLimitRetryAfterMs: null })
      _rateLimitClearTimer = null
    }, data.retryAfterMs)
  })

  source.addEventListener('cleanup:complete', (e: MessageEvent) => {
    const data: CleanupSummaryEvent = JSON.parse(e.data)
    closeSseStream()
    useCleanupStore.setState({ phase: 'complete', summary: data })
    if (isIndexedDbAvailable() && _currentHistoryRecordId !== null) {
      const current = useCleanupStore.getState()
      const record = buildCurrentHistoryRecord(current, 'complete', data)
      if (record) void putRecord(record).catch(() => {})
    }
    startVerificationPolling()
  })

  source.addEventListener('cleanup:aborted', (e: MessageEvent) => {
    const data: CleanupSummaryEvent = JSON.parse(e.data)
    closeSseStream()
    useCleanupStore.setState({ phase: 'aborted', summary: data })
    if (isIndexedDbAvailable() && _currentHistoryRecordId !== null) {
      const current = useCleanupStore.getState()
      const record = buildCurrentHistoryRecord(current, 'aborted', data)
      if (record) void putRecord(record).catch(() => {})
    }
    startVerificationPolling()
  })

  source.onerror = () => {
    // Connection errors are handled silently — SSE will retry automatically
    // unless explicitly closed. Only log to console for debugging.
    console.warn('[useCleanupStore] SSE connection error')
  }
}

function startVerificationPolling(): void {
  const state = useCleanupStore.getState()
  if (state.projectId === null || state.verification === null) return

  _verificationStartEpoch = Date.now()
  _verificationPollCount = 0

  void pollVerification()
}

async function pollVerification(): Promise<void> {
  const state = useCleanupStore.getState()
  if (state.projectId === null || state.verification === null) return

  const { projectId, verification } = state

  try {
    const res = await fetch(`/api/admin/monitoring/storage/projects/${projectId}`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)

    const json = (await res.json()) as { success: boolean; data: { statistics: { job_artifacts_size: number } } }
    const actualBytes = json.data.statistics.job_artifacts_size

    _verificationPollCount++
    const pollCount = _verificationPollCount

    const stop = shouldStopVerification(
      actualBytes,
      verification.expectedBytes,
      verification.lastActualBytes,
      pollCount,
      _verificationStartEpoch
    )

    useCleanupStore.setState((s) => ({
      verification: s.verification
        ? {
            ...s.verification,
            actualBytes,
            pollCount,
            isVerified: stop,
            lastActualBytes: actualBytes,
          }
        : s.verification,
    }))

    if (isIndexedDbAvailable() && _currentHistoryRecordId !== null) {
      const current = useCleanupStore.getState()
      const record = buildCurrentHistoryRecord(current, current.phase as CleanupHistoryRecord['status'])
      if (record) void putRecord(record).catch(() => {})
    }

    if (!stop) {
      const delay = getNextPollIntervalMs(pollCount, _verificationStartEpoch)
      if (delay !== null) {
        _verificationTimer = setTimeout(() => {
          void pollVerification()
        }, delay)
      }
    }
  } catch {
    // Verification errors are non-fatal — schedule next poll anyway
    const pollCount = _verificationPollCount
    const delay = getNextPollIntervalMs(pollCount, _verificationStartEpoch)
    if (delay !== null) {
      _verificationTimer = setTimeout(() => {
        void pollVerification()
      }, delay)
    }
  }
}

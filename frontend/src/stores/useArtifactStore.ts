import { create } from 'zustand'
import type { GitLabJob, ArtifactFilters, NdjsonMessage } from '../components/artifact-explorer/artifact-types'
import { DEFAULT_FILTERS } from '../components/artifact-explorer/artifact-types'
import { computeLockedJobIds } from '../components/artifact-explorer/artifact-helpers'

// Module-level refs — outside Zustand state to avoid re-renders
let activeAbortController: AbortController | null = null
let streamingJobMap = new Map<number, GitLabJob>()
/** Count of consecutive batches that added zero new unique jobs */
let stableBatchCount = 0
const STABLE_BATCH_ABORT_THRESHOLD = 3

interface ArtifactState {
  projectCache: Map<number, GitLabJob[]>
  activeProjectId: number | null
  /** Jobs for the active project — set once on load completion or cache hit */
  activeJobs: GitLabJob[]
  isLoading: boolean
  loadedCount: number
  totalEstimate: number | null
  error: string | null
  selectedJobIds: Set<number>
  lockedJobIds: Set<number>
  filters: ArtifactFilters
}

interface ArtifactActions {
  loadProject(projectId: number): Promise<void>
  refreshProject(projectId: number): Promise<void>
  stopLoading(): void
  setActiveProject(projectId: number): void
  toggleJobSelection(jobId: number): void
  selectAllMatching(filteredJobs: GitLabJob[]): void
  clearSelection(): void
  setFilters(partial: Partial<ArtifactFilters>): void
  resetFilters(): void
}

export const useArtifactStore = create<ArtifactState & ArtifactActions>()(
  (set, get) => ({
    projectCache: new Map(),
    activeProjectId: null,
    activeJobs: [],
    isLoading: false,
    loadedCount: 0,
    totalEstimate: null,
    error: null,
    selectedJobIds: new Set(),
    lockedJobIds: new Set(),
    filters: { ...DEFAULT_FILTERS },

    async loadProject(projectId: number): Promise<void> {
      // Abort any in-flight load
      if (activeAbortController) {
        activeAbortController.abort()
        activeAbortController = null
      }

      // Check cache
      const cached = get().projectCache.get(projectId)
      if (cached) {
        set({
          activeProjectId: projectId,
          activeJobs: cached,
          lockedJobIds: computeLockedJobIds(cached),
          loadedCount: cached.length,
          isLoading: false,
          error: null,
          selectedJobIds: new Set(),
        })
        return
      }

      const controller = new AbortController()
      activeAbortController = controller
      streamingJobMap = new Map()
      stableBatchCount = 0

      set({
        activeProjectId: projectId,
        activeJobs: [],
        isLoading: true,
        loadedCount: 0,
        totalEstimate: null,
        error: null,
        selectedJobIds: new Set(),
        lockedJobIds: new Set(),
      })

      try {
        const res = await fetch(`/api/admin/monitoring/artifacts/${projectId}`, {
          signal: controller.signal,
        })

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`)
        }

        const reader = res.body?.getReader()
        if (!reader) throw new Error('No response body')

        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() ?? ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed) continue

            const msg: NdjsonMessage = JSON.parse(trimmed)

            if (msg.type === 'batch') {
              const prevSize = streamingJobMap.size
              for (const job of msg.jobs) {
                streamingJobMap.set(job.id, job)
              }
              const newSize = streamingJobMap.size

              // Track consecutive batches with no new unique jobs
              if (newSize === prevSize) {
                stableBatchCount++
              } else {
                stableBatchCount = 0
              }

              const currentJobs = Array.from(streamingJobMap.values())

              // Auto-stop when row count hasn't changed for N consecutive batches
              if (stableBatchCount >= STABLE_BATCH_ABORT_THRESHOLD) {
                controller.abort()
                const cache = new Map(get().projectCache)
                cache.set(projectId, currentJobs)
                set({
                  projectCache: cache,
                  activeJobs: currentJobs,
                  lockedJobIds: computeLockedJobIds(currentJobs),
                  isLoading: false,
                  loadedCount: currentJobs.length,
                })
                streamingJobMap = new Map()
                return
              }

              // Show jobs progressively + compute locked IDs incrementally
              set({
                activeJobs: currentJobs,
                lockedJobIds: computeLockedJobIds(currentJobs),
                loadedCount: currentJobs.length,
              })
            } else if (msg.type === 'done') {
              // Streaming complete — materialize into state
              const finalJobs = Array.from(streamingJobMap.values())
              const cache = new Map(get().projectCache)
              cache.set(projectId, finalJobs)
              set({
                projectCache: cache,
                activeJobs: finalJobs,
                lockedJobIds: computeLockedJobIds(finalJobs),
                isLoading: false,
                totalEstimate: msg.totalFetched,
                loadedCount: finalJobs.length,
              })
              streamingJobMap = new Map()
            } else if (msg.type === 'error') {
              set({ error: msg.message, isLoading: false })
            }
          }
        }

        // Process any remaining buffer
        if (buffer.trim()) {
          const msg: NdjsonMessage = JSON.parse(buffer.trim())
          if (msg.type === 'batch') {
            for (const job of msg.jobs) {
              streamingJobMap.set(job.id, job)
            }
            const currentJobs = Array.from(streamingJobMap.values())
            set({
              activeJobs: currentJobs,
              lockedJobIds: computeLockedJobIds(currentJobs),
              loadedCount: currentJobs.length,
            })
          } else if (msg.type === 'done') {
            const finalJobs = Array.from(streamingJobMap.values())
            const cache = new Map(get().projectCache)
            cache.set(projectId, finalJobs)
            set({
              projectCache: cache,
              activeJobs: finalJobs,
              lockedJobIds: computeLockedJobIds(finalJobs),
              isLoading: false,
              totalEstimate: msg.totalFetched,
              loadedCount: finalJobs.length,
            })
            streamingJobMap = new Map()
          } else if (msg.type === 'error') {
            set({ error: msg.message, isLoading: false })
          }
        }

        // If stream ended without a 'done' message, finalize from accumulated jobs
        if (streamingJobMap.size > 0) {
          const finalJobs = Array.from(streamingJobMap.values())
          const cache = new Map(get().projectCache)
          cache.set(projectId, finalJobs)
          set({
            projectCache: cache,
            activeJobs: finalJobs,
            lockedJobIds: computeLockedJobIds(finalJobs),
            isLoading: false,
            loadedCount: finalJobs.length,
          })
          streamingJobMap = new Map()
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        set({
          error: err instanceof Error ? err.message : 'Unknown error',
          isLoading: false,
        })
      } finally {
        if (activeAbortController === controller) {
          activeAbortController = null
        }
      }
    },

    async refreshProject(projectId: number): Promise<void> {
      const cache = new Map(get().projectCache)
      cache.delete(projectId)
      set({ projectCache: cache })
      await get().loadProject(projectId)
    },

    stopLoading(): void {
      if (activeAbortController) {
        activeAbortController.abort()
        activeAbortController = null
      }
      // Finalize whatever has been accumulated so far
      if (streamingJobMap.size > 0) {
        const finalJobs = Array.from(streamingJobMap.values())
        const projectId = get().activeProjectId
        const cache = new Map(get().projectCache)
        if (projectId !== null) cache.set(projectId, finalJobs)
        set({
          projectCache: cache,
          activeJobs: finalJobs,
          lockedJobIds: computeLockedJobIds(finalJobs),
          isLoading: false,
          loadedCount: finalJobs.length,
        })
        streamingJobMap = new Map()
      } else {
        set({ isLoading: false })
      }
    },

    setActiveProject(projectId: number): void {
      const cached = get().projectCache.get(projectId)
      if (cached) {
        set({
          activeProjectId: projectId,
          activeJobs: cached,
          lockedJobIds: computeLockedJobIds(cached),
          loadedCount: cached.length,
          selectedJobIds: new Set(),
        })
      } else {
        void get().loadProject(projectId)
      }
    },

    toggleJobSelection(jobId: number): void {
      if (get().lockedJobIds.has(jobId)) return
      const next = new Set(get().selectedJobIds)
      if (next.has(jobId)) {
        next.delete(jobId)
      } else {
        next.add(jobId)
      }
      set({ selectedJobIds: next })
    },

    selectAllMatching(filteredJobs: GitLabJob[]): void {
      const locked = get().lockedJobIds
      const ids = new Set<number>()
      for (const job of filteredJobs) {
        if (!locked.has(job.id)) ids.add(job.id)
      }
      set({ selectedJobIds: ids })
    },

    clearSelection(): void {
      set({ selectedJobIds: new Set() })
    },

    setFilters(partial: Partial<ArtifactFilters>): void {
      set({
        filters: { ...get().filters, ...partial },
        selectedJobIds: new Set(),
      })
    },

    resetFilters(): void {
      set({
        filters: { ...DEFAULT_FILTERS },
        selectedJobIds: new Set(),
      })
    },

  })
)

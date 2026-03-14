import { create } from 'zustand'
import type { GitLabJob, ArtifactFilters, NdjsonMessage } from '../components/artifact-explorer/artifact-types'
import { DEFAULT_FILTERS } from '../components/artifact-explorer/artifact-types'
import { computeLockedJobIds } from '../components/artifact-explorer/artifact-helpers'

// Module-level AbortController ref — prevents re-renders and allows cancellation
let activeAbortController: AbortController | null = null

interface ArtifactState {
  projectCache: Map<number, GitLabJob[]>
  activeProjectId: number | null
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
  setActiveProject(projectId: number): void
  toggleJobSelection(jobId: number): void
  selectAllMatching(filteredJobs: GitLabJob[]): void
  clearSelection(): void
  setFilters(partial: Partial<ArtifactFilters>): void
  resetFilters(): void
  getActiveJobs(): GitLabJob[]
}

export const useArtifactStore = create<ArtifactState & ArtifactActions>()(
  (set, get) => ({
    projectCache: new Map(),
    activeProjectId: null,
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

      set({
        activeProjectId: projectId,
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
        const allJobs: GitLabJob[] = []

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          // Keep the last partial line in buffer
          buffer = lines.pop() ?? ''

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed) continue

            const msg: NdjsonMessage = JSON.parse(trimmed)

            if (msg.type === 'batch') {
              allJobs.push(...msg.jobs)
              const cache = new Map(get().projectCache)
              cache.set(projectId, [...allJobs])
              set({
                projectCache: cache,
                loadedCount: allJobs.length,
                lockedJobIds: computeLockedJobIds(allJobs),
              })
            } else if (msg.type === 'done') {
              set({
                isLoading: false,
                totalEstimate: msg.totalFetched,
              })
            } else if (msg.type === 'error') {
              set({
                error: msg.message,
                isLoading: false,
              })
            }
          }
        }

        // Process any remaining buffer
        if (buffer.trim()) {
          const msg: NdjsonMessage = JSON.parse(buffer.trim())
          if (msg.type === 'batch') {
            allJobs.push(...msg.jobs)
            const cache = new Map(get().projectCache)
            cache.set(projectId, [...allJobs])
            set({
              projectCache: cache,
              loadedCount: allJobs.length,
              lockedJobIds: computeLockedJobIds(allJobs),
            })
          } else if (msg.type === 'done') {
            set({ isLoading: false, totalEstimate: msg.totalFetched })
          } else if (msg.type === 'error') {
            set({ error: msg.message, isLoading: false })
          }
        }

        // Ensure final cache state
        if (allJobs.length > 0) {
          const cache = new Map(get().projectCache)
          cache.set(projectId, allJobs)
          set({ projectCache: cache })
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

    setActiveProject(projectId: number): void {
      const cached = get().projectCache.get(projectId)
      if (cached) {
        set({
          activeProjectId: projectId,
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

    getActiveJobs(): GitLabJob[] {
      const { activeProjectId, projectCache } = get()
      if (activeProjectId === null) return []
      return projectCache.get(activeProjectId) ?? []
    },
  })
)

import { useEffect, useMemo } from 'react'
import { useSearchParams, Link } from 'react-router'
import { RefreshCw, AlertCircle, ChevronRight, Filter } from 'lucide-react'
import { useArtifactStore } from '../../stores/useArtifactStore'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
import { useCleanupStore } from '../../stores/useCleanupStore'
import {
  applyArtifactFilters,
  computePreviewStats,
  getJobTotalSize,
} from '../../components/artifact-explorer/artifact-helpers'
import { formatBytes } from '../../lib/format-bytes'
import { ProjectCombobox } from '../../components/artifact-explorer/ProjectCombobox'
import { ArtifactTable } from '../../components/artifact-explorer/ArtifactTable'
import { ArtifactFilters } from '../../components/artifact-explorer/ArtifactFilters'
import { CleanupPreviewPanel } from '../../components/artifact-explorer/CleanupPreviewPanel'

const EMPTY_PROJECTS: { id: number; name: string; artifactBytes: number }[] = []
const EMPTY_JOBS: never[] = []
const EMPTY_SET = new Set<number>()
function noop() {}

export function ArtifactExplorerPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const projectIdParam = searchParams.get('projectId')

  const activeProjectId = useArtifactStore((s) => s.activeProjectId)
  const isLoading = useArtifactStore((s) => s.isLoading)
  const error = useArtifactStore((s) => s.error)
  const selectedJobIds = useArtifactStore((s) => s.selectedJobIds)
  const lockedJobIds = useArtifactStore((s) => s.lockedJobIds)
  const filters = useArtifactStore((s) => s.filters)

  const allJobs = useArtifactStore((s) => s.activeJobs)

  const cleanupPhase = useCleanupStore((s) => s.phase)
  const cleanedJobIds = useCleanupStore((s) => s.cleanedJobIds)
  const pendingJobIds = useCleanupStore((s) => s.pendingJobIds)

  // Derive filter dropdown options from allJobs
  const uniqueRefs = useMemo(
    () => [...new Set(allJobs.map((j) => j.ref))].sort(),
    [allJobs],
  )
  const uniqueStatuses = useMemo(
    () => [...new Set(allJobs.map((j) => j.status))].sort(),
    [allJobs],
  )
  const uniqueFileTypes = useMemo(
    () => [...new Set(allJobs.flatMap((j) => j.artifacts.map((a) => a.file_type)))].sort(),
    [allJobs],
  )

  // Apply filters to jobs — drives the visible table rows
  const filteredJobs = useMemo(
    () => applyArtifactFilters(allJobs, filters),
    [allJobs, filters],
  )

  // Compute how many non-locked jobs are in the filtered set
  const filteredNonLockedCount = useMemo(
    () => filteredJobs.filter((j) => !lockedJobIds.has(j.id)).length,
    [filteredJobs, lockedJobIds],
  )

  // Determine select-all checkbox state
  const selectedInFiltered = useMemo(
    () => filteredJobs.filter((j) => !lockedJobIds.has(j.id) && selectedJobIds.has(j.id)).length,
    [filteredJobs, lockedJobIds, selectedJobIds],
  )
  const allFilteredSelected =
    filteredNonLockedCount > 0 && selectedInFiltered === filteredNonLockedCount
  const someFilteredSelected = selectedInFiltered > 0 && !allFilteredSelected

  // Compute preview stats for the cleanup panel
  const previewStats = useMemo(
    () => computePreviewStats(allJobs, selectedJobIds),
    [allJobs, selectedJobIds],
  )

  // Jobs for CSV export — those in selectedJobIds
  const selectedJobs = useMemo(
    () => allJobs.filter((j) => selectedJobIds.has(j.id)),
    [allJobs, selectedJobIds],
  )

  // Resolve project name from instance health store's top projects list
  const topProjects = useInstanceHealthStore((s) => s.storage?.topProjects ?? EMPTY_PROJECTS)
  const projectName = useMemo(() => {
    if (activeProjectId === null) return 'project'
    return topProjects.find((p) => p.id === activeProjectId)?.name ?? `project-${activeProjectId}`
  }, [activeProjectId, topProjects])

  const totalSize = useMemo(
    () => allJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0),
    [allJobs],
  )

  // Filtered counts for the summary line (what user sees in current view)
  const filteredLockedCount = useMemo(
    () => filteredJobs.filter((j) => lockedJobIds.has(j.id)).length,
    [filteredJobs, lockedJobIds],
  )
  const filteredCleanedJobs = useMemo(
    () => filteredJobs.filter((j) => cleanedJobIds.has(j.id)),
    [filteredJobs, cleanedJobIds],
  )
  const filteredCleanedBytes = useMemo(
    () => filteredCleanedJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0),
    [filteredCleanedJobs],
  )

  // Total counts for the table collapsible rows (full project picture)
  const totalLockedCount = lockedJobIds.size
  const totalLockedSize = useMemo(
    () => allJobs.filter((j) => lockedJobIds.has(j.id)).reduce((sum, j) => sum + getJobTotalSize(j), 0),
    [allJobs, lockedJobIds],
  )
  const totalCleanedCount = useMemo(
    () => allJobs.filter((j) => cleanedJobIds.has(j.id)).length,
    [allJobs, cleanedJobIds],
  )
  const totalCleanedBytes = useMemo(
    () => allJobs.filter((j) => cleanedJobIds.has(j.id)).reduce((sum, j) => sum + getJobTotalSize(j), 0),
    [allJobs, cleanedJobIds],
  )

  // Check if a cleanup is already running on the backend
  useEffect(() => {
    void useCleanupStore.getState().checkActiveCleanup()
  }, [])

  // Load project from URL param
  useEffect(() => {
    if (projectIdParam) {
      const id = parseInt(projectIdParam, 10)
      if (!isNaN(id) && id > 0 && id !== activeProjectId) {
        void useArtifactStore.getState().loadProject(id)
      }
    }
  }, [projectIdParam, activeProjectId])

  function handleProjectSelect(projectId: number) {
    setSearchParams({ projectId: String(projectId) })
  }

  function handleRefreshOrStop() {
    if (isLoading) {
      useArtifactStore.getState().stopLoading()
    } else if (activeProjectId !== null) {
      void useArtifactStore.getState().refreshProject(activeProjectId)
    }
  }

  function handleSelectAll() {
    if (allFilteredSelected) {
      useArtifactStore.getState().clearSelection()
    } else {
      useArtifactStore.getState().selectAllMatching(filteredJobs)
    }
  }

  const hasJobs = !error && activeProjectId !== null && allJobs.length > 0

  return (
    <div className="space-y-4 pb-28">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1 text-sm text-muted-foreground">
        <Link to="/admin/monitoring" className="hover:text-foreground transition-colors">
          Monitoring
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-foreground font-medium">Artifact Explorer</span>
      </nav>

      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-foreground">Artifact Explorer</h1>
        {activeProjectId !== null && (
          <button
            type="button"
            onClick={handleRefreshOrStop}
            className="flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent transition-colors"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            {isLoading ? 'Stop' : 'Refresh'}
          </button>
        )}
      </div>

      {/* Project selector */}
      <ProjectCombobox activeProjectId={activeProjectId} onSelect={handleProjectSelect} />

      {/* Error state */}
      {error && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => activeProjectId !== null && void useArtifactStore.getState().refreshProject(activeProjectId)}
            className="ml-auto text-xs underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}


      {/* Table + filters — always visible */}
      {hasJobs && (
        <>
          {/* Summary line */}
          <p className="text-sm text-muted-foreground">
            Total: {allJobs.length} jobs &middot; {formatBytes(totalSize)}
            {filteredJobs.length !== allJobs.length && (
              <span> &middot; Showing {filteredJobs.length} after filters</span>
            )}
            {filteredLockedCount > 0 && (
              <span> &middot; {filteredLockedCount} protected</span>
            )}
            {selectedJobIds.size > 0 && (
              <span> &middot; {selectedJobIds.size} selected</span>
            )}
            {filteredCleanedJobs.length > 0 && (
              <span className="text-green-600 dark:text-green-400">
                {' '}&middot; {formatBytes(filteredCleanedBytes)} pending reclaim ({filteredCleanedJobs.length} job{filteredCleanedJobs.length !== 1 ? 's' : ''} deleted)
              </span>
            )}
          </p>

          {/* Filter bar */}
          <ArtifactFilters
            filters={filters}
            onFilterChange={useArtifactStore.getState().setFilters}
            onReset={useArtifactStore.getState().resetFilters}
            uniqueRefs={uniqueRefs}
            uniqueStatuses={uniqueStatuses}
            uniqueFileTypes={uniqueFileTypes}
          />

          <ArtifactTable
            jobs={filteredJobs}
            lockedJobIds={lockedJobIds}
            selectedJobIds={selectedJobIds}
            onToggleSelect={useArtifactStore.getState().toggleJobSelection}
            isLoading={isLoading}
            allSelected={allFilteredSelected}
            someSelected={someFilteredSelected}
            onSelectAll={handleSelectAll}
            cleanedJobIds={cleanedJobIds}
            pendingJobIds={pendingJobIds}
            totalLockedCount={totalLockedCount}
            totalLockedSize={totalLockedSize}
            totalCleanedCount={totalCleanedCount}
            totalCleanedBytes={totalCleanedBytes}
          />
        </>
      )}

      {/* Skeleton — loading with no data yet */}
      {isLoading && !error && activeProjectId !== null && allJobs.length === 0 && (
        <>
          {/* Summary skeleton */}
          <div className="flex items-center gap-2">
            <div className="h-3.5 w-48 rounded bg-muted animate-pulse" />
          </div>

          {/* Filter bar skeleton — matches ArtifactFilters layout */}
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 opacity-50 pointer-events-none">
            <Filter className="h-4 w-4 shrink-0 text-muted-foreground" />
            {['w-28', 'w-24', 'w-24', 'w-32', 'w-28'].map((w, i) => (
              <div key={i} className={`${w} h-8 rounded-md border border-input bg-background`} />
            ))}
          </div>

          {/* Table skeleton */}
          <div className="rounded-md border border-border overflow-hidden">
            {/* Header */}
            <div className="flex items-center bg-muted/50 h-10 border-b border-border px-2 gap-2">
              <div className="w-10 shrink-0" />
              <div className="h-3 w-24 rounded bg-muted animate-pulse" />
              <div className="flex-1" />
              <div className="h-3 w-16 rounded bg-muted animate-pulse" />
              <div className="h-3 w-14 rounded bg-muted animate-pulse" />
              <div className="h-3 w-10 rounded bg-muted animate-pulse" />
              <div className="h-3 w-14 rounded bg-muted animate-pulse" />
            </div>
            {/* Sliding progress bar */}
            <div className="h-0.5 bg-muted overflow-hidden">
              <div className="h-full w-1/3 bg-primary/60 animate-[slide_1.5s_ease-in-out_infinite]" />
            </div>
            {/* Row skeletons */}
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center h-12 border-b border-border last:border-b-0 px-2 gap-2">
                <div className="w-10 flex items-center justify-center shrink-0">
                  <div className="h-4 w-4 rounded border border-muted-foreground/20" />
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <div className="h-3 rounded bg-muted animate-pulse" style={{ width: `${45 + (i * 7) % 35}%` }} />
                </div>
                <div className="w-36 px-2">
                  <div className="h-3 rounded bg-muted animate-pulse" style={{ width: `${50 + (i * 11) % 40}%` }} />
                </div>
                <div className="w-28 px-2">
                  <div className="h-3 w-16 rounded bg-muted animate-pulse" />
                </div>
                <div className="w-16 px-2 flex justify-end">
                  <div className="h-3 w-6 rounded bg-muted animate-pulse" />
                </div>
                <div className="w-24 px-2 flex justify-end">
                  <div className="h-3 w-14 rounded bg-muted animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Empty state - loaded but no artifacts */}
      {!isLoading && !error && activeProjectId !== null && allJobs.length === 0 && (
        <ArtifactTable
          jobs={EMPTY_JOBS}
          lockedJobIds={EMPTY_SET}
          selectedJobIds={EMPTY_SET}
          onToggleSelect={noop}
          allSelected={false}
          someSelected={false}
          onSelectAll={noop}
        />
      )}

      {/* Cleanup preview panel — only during idle/confirming */}
      {(cleanupPhase === 'idle' || cleanupPhase === 'confirming') && (
        <CleanupPreviewPanel
          previewStats={previewStats}
          projectName={projectName}
          selectedJobs={selectedJobs}
        />
      )}
    </div>
  )
}

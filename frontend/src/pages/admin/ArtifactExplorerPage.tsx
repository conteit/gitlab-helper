import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams, Link } from 'react-router'
import { RefreshCw, AlertCircle, ChevronRight } from 'lucide-react'
import { useArtifactStore } from '../../stores/useArtifactStore'
import { useInstanceHealthStore } from '../../stores/useInstanceHealthStore'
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
  const loadedCount = useArtifactStore((s) => s.loadedCount)
  const totalEstimate = useArtifactStore((s) => s.totalEstimate)
  const error = useArtifactStore((s) => s.error)
  const selectedJobIds = useArtifactStore((s) => s.selectedJobIds)
  const lockedJobIds = useArtifactStore((s) => s.lockedJobIds)
  const filters = useArtifactStore((s) => s.filters)

  const allJobs = useArtifactStore((s) => s.activeJobs)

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

  // Checkbox ref for indeterminate state
  const selectAllCheckboxRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someFilteredSelected
    }
  }, [someFilteredSelected])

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

  function handleRefresh() {
    if (activeProjectId !== null) {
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

  const hasJobs = !isLoading && !error && activeProjectId !== null && allJobs.length > 0

  return (
    // pb-28 accounts for filter bar + preview panel at bottom (preview panel is ~56px above health bar)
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
            onClick={handleRefresh}
            disabled={isLoading}
            className="flex items-center gap-2 rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {/* Project selector */}
      <ProjectCombobox activeProjectId={activeProjectId} onSelect={handleProjectSelect} />

      {/* Loading state */}
      {isLoading && (
        <div className="space-y-2">
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full w-1/3 bg-primary/60 rounded-full animate-[slide_1.5s_ease-in-out_infinite]" />
          </div>
          <p className="text-sm text-muted-foreground">
            Scanning artifacts... {loadedCount}
            {totalEstimate !== null ? `/${totalEstimate}` : ''} jobs loaded
          </p>
        </div>
      )}

      {/* Error state */}
      {error && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="ml-auto text-xs underline hover:no-underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Summary + Filters + Select-all toolbar + Table */}
      {hasJobs && (
        <>
          {/* Summary line */}
          <p className="text-sm text-muted-foreground">
            Total: {allJobs.length} jobs &middot; {formatBytes(totalSize)}
            {filteredJobs.length !== allJobs.length && (
              <span> &middot; Showing {filteredJobs.length} after filters</span>
            )}
            {selectedJobIds.size > 0 && (
              <span> &middot; {selectedJobIds.size} selected</span>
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

          {/* Select-all toolbar */}
          <div className="flex items-center gap-3 rounded-md border border-border bg-muted/20 px-3 py-2">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                ref={selectAllCheckboxRef}
                type="checkbox"
                checked={allFilteredSelected}
                onChange={handleSelectAll}
                className="h-4 w-4 rounded border-border accent-primary"
                aria-label={`Select all matching jobs (${filteredNonLockedCount})`}
              />
              <span className="text-sm text-muted-foreground">
                Select all matching ({filteredNonLockedCount})
              </span>
            </label>

            {selectedJobIds.size > 0 && (
              <span className="ml-auto text-sm text-foreground font-medium">
                {selectedJobIds.size} selected &middot; {formatBytes(previewStats.selectedBytes)}
              </span>
            )}
          </div>

          <ArtifactTable
            jobs={filteredJobs}
            lockedJobIds={lockedJobIds}
            selectedJobIds={selectedJobIds}
            onToggleSelect={useArtifactStore.getState().toggleJobSelection}
          />
        </>
      )}

      {/* Empty state - loaded but no artifacts */}
      {!isLoading && !error && activeProjectId !== null && allJobs.length === 0 && loadedCount === 0 && totalEstimate !== null && (
        <ArtifactTable
          jobs={EMPTY_JOBS}
          lockedJobIds={EMPTY_SET}
          selectedJobIds={EMPTY_SET}
          onToggleSelect={noop}
        />
      )}

      {/* Cleanup preview panel — always mounted for slide animation */}
      <CleanupPreviewPanel
        previewStats={previewStats}
        projectName={projectName}
        selectedJobs={selectedJobs}
        isLoading={isLoading}
      />
    </div>
  )
}

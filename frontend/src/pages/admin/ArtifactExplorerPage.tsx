import { useEffect } from 'react'
import { useSearchParams, Link } from 'react-router'
import { RefreshCw, AlertCircle, ChevronRight } from 'lucide-react'
import { useArtifactStore } from '../../stores/useArtifactStore'
import { applyArtifactFilters } from '../../components/artifact-explorer/artifact-helpers'
import { formatBytes } from '../../lib/format-bytes'
import { getJobTotalSize } from '../../components/artifact-explorer/artifact-helpers'
import { ProjectCombobox } from '../../components/artifact-explorer/ProjectCombobox'
import { ArtifactTable } from '../../components/artifact-explorer/ArtifactTable'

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

  const allJobs = useArtifactStore((s) => s.getActiveJobs())
  const filteredJobs = applyArtifactFilters(allJobs, filters)

  const totalSize = allJobs.reduce((sum, j) => sum + getJobTotalSize(j), 0)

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

  return (
    <div className="space-y-4">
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
            <div className="h-full bg-primary/60 rounded-full animate-pulse" style={{ width: '60%' }} />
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

      {/* Summary + Table */}
      {!isLoading && !error && activeProjectId !== null && allJobs.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            Total: {allJobs.length} jobs · {formatBytes(totalSize)}
            {filteredJobs.length !== allJobs.length && (
              <span> · Showing {filteredJobs.length} after filters</span>
            )}
            {selectedJobIds.size > 0 && (
              <span> · {selectedJobIds.size} selected</span>
            )}
          </p>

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
          jobs={[]}
          lockedJobIds={new Set()}
          selectedJobIds={new Set()}
          onToggleSelect={() => {}}
        />
      )}
    </div>
  )
}

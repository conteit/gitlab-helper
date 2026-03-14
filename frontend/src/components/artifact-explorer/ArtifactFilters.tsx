import { Filter, X } from 'lucide-react'
import type { ArtifactFilters } from './artifact-types'

interface ArtifactFiltersProps {
  filters: ArtifactFilters
  onFilterChange: (partial: Partial<ArtifactFilters>) => void
  onReset: () => void
  uniqueRefs: string[]
  uniqueStatuses: string[]
  uniqueFileTypes: string[]
}

const AGE_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'All ages', value: null },
  { label: '> 1 day', value: 1 },
  { label: '> 7 days', value: 7 },
  { label: '> 30 days', value: 30 },
  { label: '> 90 days', value: 90 },
  { label: '> 180 days', value: 180 },
  { label: '> 1 year', value: 365 },
]

const SIZE_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'All sizes', value: null },
  { label: '> 1 MB', value: 1_048_576 },
  { label: '> 10 MB', value: 10_485_760 },
  { label: '> 100 MB', value: 104_857_600 },
  { label: '> 500 MB', value: 524_288_000 },
  { label: '> 1 GB', value: 1_073_741_824 },
]

function isDefaultFilters(filters: ArtifactFilters): boolean {
  return (
    filters.minAgeDays === null &&
    filters.minSizeBytes === null &&
    filters.ref === null &&
    filters.status === null &&
    filters.fileType === null
  )
}

const selectClass =
  'rounded-md border border-input bg-background px-2.5 py-1.5 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-ring'

export function ArtifactFilters({
  filters,
  onFilterChange,
  onReset,
  uniqueRefs,
  uniqueStatuses,
  uniqueFileTypes,
}: ArtifactFiltersProps) {
  const hasActiveFilters = !isDefaultFilters(filters)

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2">
      <Filter className="h-4 w-4 shrink-0 text-muted-foreground" />

      {/* Age */}
      <select
        aria-label="Filter by age"
        value={filters.minAgeDays ?? ''}
        onChange={(e) => {
          const val = e.target.value === '' ? null : Number(e.target.value)
          onFilterChange({ minAgeDays: val })
        }}
        className={selectClass}
      >
        {AGE_OPTIONS.map((opt) => (
          <option key={opt.label} value={opt.value ?? ''}>
            {opt.label}
          </option>
        ))}
      </select>

      {/* Size */}
      <select
        aria-label="Filter by size"
        value={filters.minSizeBytes ?? ''}
        onChange={(e) => {
          const val = e.target.value === '' ? null : Number(e.target.value)
          onFilterChange({ minSizeBytes: val })
        }}
        className={selectClass}
      >
        {SIZE_OPTIONS.map((opt) => (
          <option key={opt.label} value={opt.value ?? ''}>
            {opt.label}
          </option>
        ))}
      </select>

      {/* Type */}
      <select
        aria-label="Filter by file type"
        value={filters.fileType ?? ''}
        onChange={(e) => {
          const val = e.target.value === '' ? null : e.target.value
          onFilterChange({ fileType: val })
        }}
        className={selectClass}
      >
        <option value="">All types</option>
        {uniqueFileTypes.map((ft) => (
          <option key={ft} value={ft}>
            {ft}
          </option>
        ))}
      </select>

      {/* Branch/Ref */}
      <select
        aria-label="Filter by branch or ref"
        value={filters.ref ?? ''}
        onChange={(e) => {
          const val = e.target.value === '' ? null : e.target.value
          onFilterChange({ ref: val })
        }}
        className={selectClass}
      >
        <option value="">All branches</option>
        {uniqueRefs.map((ref) => (
          <option key={ref} value={ref}>
            {ref}
          </option>
        ))}
      </select>

      {/* Status */}
      <select
        aria-label="Filter by status"
        value={filters.status ?? ''}
        onChange={(e) => {
          const val = e.target.value === '' ? null : e.target.value
          onFilterChange({ status: val })
        }}
        className={selectClass}
      >
        <option value="">All statuses</option>
        {uniqueStatuses.map((st) => (
          <option key={st} value={st}>
            {st}
          </option>
        ))}
      </select>

      {/* Reset */}
      {hasActiveFilters && (
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Reset all filters"
        >
          <X className="h-3.5 w-3.5" />
          Reset
        </button>
      )}
    </div>
  )
}

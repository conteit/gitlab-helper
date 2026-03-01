import { useEffect } from 'react'
import { LayoutGrid, LayoutList } from 'lucide-react'

export type GroupMode = 'flat' | 'project' | 'category'
export type SortMode = 'name' | 'last_triggered' | 'status'

interface DashboardPreferences {
  groupBy: GroupMode
  sortBy: SortMode
  compact: boolean
}

const STORAGE_KEY = 'dashboard-preferences'

const DEFAULTS: DashboardPreferences = {
  groupBy: 'flat',
  sortBy: 'name',
  compact: false,
}

function loadPreferences(): DashboardPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULTS
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<DashboardPreferences>) }
  } catch {
    return DEFAULTS
  }
}

function savePreferences(prefs: DashboardPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // localStorage may be unavailable (private browsing, quota exceeded)
  }
}

export { loadPreferences, savePreferences }

interface DashboardControlsProps {
  groupBy: GroupMode
  onGroupByChange: (mode: GroupMode) => void
  sortBy: SortMode
  onSortByChange: (mode: SortMode) => void
  compact: boolean
  onCompactChange: (compact: boolean) => void
}

export function DashboardControls({
  groupBy,
  onGroupByChange,
  sortBy,
  onSortByChange,
  compact,
  onCompactChange,
}: DashboardControlsProps) {
  // Persist preferences whenever they change
  useEffect(() => {
    savePreferences({ groupBy, sortBy, compact })
  }, [groupBy, sortBy, compact])

  const groupOptions: { value: GroupMode; label: string }[] = [
    { value: 'flat', label: 'Flat' },
    { value: 'project', label: 'Project' },
    { value: 'category', label: 'Category' },
  ]

  return (
    <div className="flex flex-wrap items-center gap-3 py-2">
      {/* Group by: segmented button */}
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground font-medium">Group:</span>
        <div className="flex rounded-md border overflow-hidden">
          {groupOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onGroupByChange(opt.value)}
              className={`px-3 py-1 text-xs font-medium transition-colors ${
                groupBy === opt.value
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background text-foreground hover:bg-muted'
              }`}
              aria-pressed={groupBy === opt.value}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Sort by: select */}
      <div className="flex items-center gap-1.5">
        <label htmlFor="sort-by" className="text-xs text-muted-foreground font-medium">
          Sort:
        </label>
        <select
          id="sort-by"
          value={sortBy}
          onChange={(e) => onSortByChange(e.target.value as SortMode)}
          className="text-xs border rounded-md px-2 py-1 bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="name">Name</option>
          <option value="last_triggered">Last Triggered</option>
          <option value="status">Status</option>
        </select>
      </div>

      {/* Density toggle */}
      <button
        type="button"
        onClick={() => onCompactChange(!compact)}
        aria-label={compact ? 'Switch to standard view' : 'Switch to compact view'}
        aria-pressed={compact}
        className="flex items-center justify-center h-8 w-8 rounded-md border bg-background text-foreground hover:bg-muted transition-colors"
        title={compact ? 'Standard view' : 'Compact view'}
      >
        {compact ? (
          <LayoutGrid className="h-4 w-4" aria-hidden="true" />
        ) : (
          <LayoutList className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  )
}

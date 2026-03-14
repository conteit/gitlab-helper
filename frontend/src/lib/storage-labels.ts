/**
 * Shared storage type display constants.
 * Importable by HealthBarExpanded, StorageOverviewDashboard, and any other
 * component that needs to render human-readable storage type labels or colors.
 */

export const TYPE_LABELS: Record<string, string> = {
  artifacts: 'Artifacts',
  repositories: 'Repositories',
  lfs: 'LFS',
  packages: 'Packages',
  container_registry: 'Container Registry',
  wiki: 'Wiki',
  uploads: 'Uploads',
  snippets: 'Snippets',
  pipeline_artifacts: 'Pipeline Artifacts',
}

/**
 * Distinct hex colors for each storage type + 'other' + 'free'.
 * Palette chosen to work on both light and dark backgrounds.
 */
export const SEGMENT_COLORS: Record<string, string> = {
  artifacts: '#3b82f6',          // blue
  repositories: '#8b5cf6',       // purple
  lfs: '#06b6d4',                // cyan
  packages: '#f59e0b',           // amber
  container_registry: '#ef4444', // red
  wiki: '#10b981',               // emerald
  uploads: '#f97316',            // orange
  snippets: '#6366f1',           // indigo
  pipeline_artifacts: '#ec4899', // pink
  other: '#94a3b8',              // slate
  free: '#e2e8f0',               // light gray
}

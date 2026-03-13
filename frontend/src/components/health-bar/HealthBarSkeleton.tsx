/**
 * HealthBarSkeleton — shimmer loading placeholder for the health bar.
 * Shown when storage data is null and still loading.
 */
export function HealthBarSkeleton() {
  return (
    <div className="flex items-center gap-3" aria-label="Loading health data">
      <div className="h-3 w-32 rounded-full bg-muted animate-pulse" />
      <div className="h-3 w-20 rounded bg-muted animate-pulse" />
    </div>
  )
}

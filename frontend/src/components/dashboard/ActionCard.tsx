import { ExternalLink, Play } from 'lucide-react'
import { useRelativeTime } from '../../hooks/useRelativeTime'

export interface DashboardAction {
  id: number
  name: string
  description: string | null
  type: 'scheduled_pipeline' | 'manual_job'
  gitlab_project_id: number
  gitlab_ref: string
  gitlab_job_name: string | null
  pipeline_schedule_id: number | null
  last_triggered_at: string | null
  last_triggered_by: number | null
  trigger_count: number
  last_status: string | null
  is_active: number
  category: string | null
  gitlab_project_name: string | null
  gitlab_project_path: string | null
  created_at: string
  updated_at: string
}

interface ActionCardProps {
  action: DashboardAction
  compact: boolean
  gitlabBaseUrl: string | null
  onTrigger: (id: number) => Promise<void>
  isTriggering: boolean
  justFailed: boolean
}

function statusBarClass(status: string | null): string {
  if (!status) return 'bg-gray-300'
  switch (status) {
    case 'running':
    case 'pending':
    case 'preparing':
    case 'created':
      return 'bg-blue-500'
    case 'success':
      return 'bg-green-500'
    case 'failed':
    case 'canceled':
      return 'bg-red-500'
    case 'triggered':
      return 'bg-blue-400'
    default:
      return 'bg-gray-300'
  }
}

export function ActionCard({ action, compact, gitlabBaseUrl, onTrigger, isTriggering, justFailed }: ActionCardProps) {
  const triggeredAgo = useRelativeTime(action.last_triggered_at)
  const isInactive = action.is_active === 0

  const animationClass = isTriggering
    ? 'animate-[card-pulse_2s_ease-in-out_infinite]'
    : justFailed
      ? 'animate-[card-shake_0.4s_ease-in-out]'
      : ''

  const gitlabProjectUrl = gitlabBaseUrl && action.gitlab_project_path
    ? action.type === 'scheduled_pipeline'
      ? `${gitlabBaseUrl}/${action.gitlab_project_path}/-/pipeline_schedules`
      : `${gitlabBaseUrl}/${action.gitlab_project_path}/-/pipelines`
    : null

  if (compact) {
    return (
      <div className={`rounded-lg border bg-card overflow-hidden ${animationClass} ${isInactive ? 'opacity-60' : ''}`}>
        {/* Status bar */}
        <div className={`h-1 w-full transition-colors duration-300 ${statusBarClass(action.last_status)}`} />

        {/* Compact row */}
        <div className="flex items-center gap-3 px-3 py-2">
          <span className="flex-1 text-sm font-medium text-card-foreground truncate">
            {action.name}
          </span>
          <button
            type="button"
            onClick={() => { void onTrigger(action.id) }}
            disabled={isTriggering || isInactive}
            title={isInactive ? 'This action is inactive' : undefined}
            aria-label={`Trigger ${action.name}`}
            className="flex items-center justify-center min-h-[48px] min-w-[48px] rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={`rounded-lg border bg-card overflow-hidden flex flex-col ${animationClass} ${isInactive ? 'opacity-60' : ''}`}>
      {/* Status bar */}
      <div className={`h-1 w-full transition-colors duration-300 ${statusBarClass(action.last_status)}`} />

      {/* Card body */}
      <div className="flex flex-col flex-1 p-4 gap-2">
        {/* Header row: name + gitlab link */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold text-card-foreground leading-tight">{action.name}</h3>
          {gitlabProjectUrl && (
            <a
              href={gitlabProjectUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${action.gitlab_project_name ?? 'project'} in GitLab`}
              className="text-muted-foreground hover:text-foreground transition-colors shrink-0 mt-0.5"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
        </div>

        {/* Description */}
        {action.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">{action.description}</p>
        )}

        {/* Last triggered */}
        <p className="text-xs text-muted-foreground mt-auto">
          {triggeredAgo
            ? `Triggered ${triggeredAgo}`
            : 'Never triggered'}
        </p>
      </div>

      {/* Trigger button */}
      <div className="px-4 pb-4">
        <button
          type="button"
          onClick={() => { void onTrigger(action.id) }}
          disabled={isTriggering || isInactive}
          title={isInactive ? 'This action is inactive' : undefined}
          aria-label={`Trigger ${action.name}`}
          className="w-full flex items-center justify-center gap-2 min-h-[48px] rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm font-medium"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Trigger
        </button>
      </div>
    </div>
  )
}

import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { actions } from '../db/schema.js';
import { GitLabClient, GitLabApiError } from '../gitlab/client.js';

// SSE client registry: userId -> set of sender functions
// Each sender function writes a JSON-serialised status update to the SSE stream.
export const sseClients: Map<number, Set<(data: string) => void>> = new Map();

// GitLab pipeline status response shapes
interface GitLabPipelineSchedule {
  last_pipeline?: {
    status?: string;
  };
  [key: string]: unknown;
}

interface GitLabPipelineSummary {
  id: number;
  status: string;
  [key: string]: unknown;
}

/**
 * Broadcast a status update to all currently connected SSE clients.
 * Each client receives the event only if the sender function succeeds (no throw).
 */
export function broadcastStatusUpdate(
  actionId: number,
  status: string,
  updatedAt: string
): void {
  const payload = JSON.stringify({ actionId, status, updatedAt });
  for (const [, senders] of sseClients) {
    for (const send of senders) {
      try {
        send(payload);
      } catch {
        // Client may have disconnected — ignore send errors
      }
    }
  }
}

/**
 * Map verbose GitLab statuses to simplified log categories for cleaner logs.
 */
function classifyStatus(status: string): string {
  if (['running', 'pending', 'preparing', 'waiting_for_resource', 'created'].includes(status)) {
    return 'running-family';
  }
  if (status === 'success') return 'success';
  if (['failed', 'canceled'].includes(status)) return 'failed-canceled';
  return 'other';
}

/**
 * Perform one polling cycle: check all active actions and update DB + SSE if status changed.
 */
async function pollOnce(gitLabClient: GitLabClient): Promise<void> {
  const activeActions = db
    .select()
    .from(actions)
    .where(eq(actions.is_active, 1))
    .all();

  for (const action of activeActions) {
    try {
      let newStatus: string | null = null;

      if (action.type === 'scheduled_pipeline' && action.pipeline_schedule_id) {
        const schedule = await gitLabClient.get<GitLabPipelineSchedule>(
          `/projects/${action.gitlab_project_id}/pipeline_schedules/${action.pipeline_schedule_id}`
        );
        newStatus = schedule.last_pipeline?.status ?? null;
      } else if (action.type === 'manual_job') {
        const pipelines = await gitLabClient.get<GitLabPipelineSummary[]>(
          `/projects/${action.gitlab_project_id}/pipelines?ref=${encodeURIComponent(action.gitlab_ref)}&per_page=1`
        );
        newStatus = pipelines[0]?.status ?? null;
      }

      if (newStatus === null) continue;

      if (newStatus !== action.last_status) {
        const now = new Date().toISOString();
        db.update(actions)
          .set({ last_status: newStatus, updated_at: now })
          .where(eq(actions.id, action.id))
          .run();

        console.log(
          `[pipeline-poller] action ${action.id} (${action.name}) status: ${action.last_status ?? 'null'} -> ${newStatus} [${classifyStatus(newStatus)}]`
        );

        broadcastStatusUpdate(action.id, newStatus, now);
      }
    } catch (err) {
      if (err instanceof GitLabApiError && err.status === 429) {
        console.warn(
          `[pipeline-poller] Rate limited by GitLab (429) — skipping remaining actions for this cycle`
        );
        break;
      }
      // Log and continue to next action — never crash the loop
      console.error(
        `[pipeline-poller] Failed to poll action ${action.id} (${action.name}):`,
        err instanceof Error ? err.message : err
      );
    }
  }
}

/**
 * Start the pipeline polling loop.
 * Returns the interval timer so the caller can stop it via stopPipelinePoller().
 */
export function startPipelinePoller(
  gitLabClient: GitLabClient,
  intervalMs: number = 30_000
): NodeJS.Timeout {
  console.log(`[pipeline-poller] Starting — interval ${intervalMs}ms`);
  const timer = setInterval(() => {
    pollOnce(gitLabClient).catch((err) => {
      console.error('[pipeline-poller] Unhandled error in poll cycle:', err);
    });
  }, intervalMs);
  return timer;
}

/**
 * Stop the pipeline poller started by startPipelinePoller().
 */
export function stopPipelinePoller(timer: NodeJS.Timeout): void {
  clearInterval(timer);
  console.log('[pipeline-poller] Stopped');
}

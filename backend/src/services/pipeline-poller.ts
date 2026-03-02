import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { actions } from '../db/schema.js';
import { GitLabClient, GitLabApiError } from '../gitlab/client.js';

// SSE client registry: userId -> set of SseClient objects.
// Each SseClient carries permission metadata so broadcastStatusUpdate can filter.
export interface SseClient {
  send: (data: string) => void;
  isAdmin: boolean;
  permittedActionIds: Set<number>;
}

export const sseClients: Map<number, Set<SseClient>> = new Map();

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
 * Broadcast a status update to SSE clients that are permitted to see this action.
 * Admin clients receive all broadcasts. Non-admin clients only receive events for
 * actions in their permittedActionIds set.
 */
export function broadcastStatusUpdate(
  actionId: number,
  status: string,
  updatedAt: string
): void {
  const payload = JSON.stringify({ actionId, status, updatedAt });
  for (const [, clients] of sseClients) {
    for (const client of clients) {
      if (!client.isAdmin && !client.permittedActionIds.has(actionId)) {
        continue;
      }
      try {
        client.send(payload);
      } catch {
        // Client may have disconnected — ignore send errors
      }
    }
  }
}

/**
 * Update the permittedActionIds for all active SSE connections belonging to a user,
 * then send a permissions-changed event so the frontend knows to re-fetch its action list.
 */
export function notifyPermissionsChanged(userId: number, newPermittedIds: Set<number>): void {
  const clients = sseClients.get(userId);
  if (!clients) return;
  for (const client of clients) {
    client.permittedActionIds = newPermittedIds;
    try {
      client.send(JSON.stringify({ type: 'permissions-changed' }));
    } catch {
      // Client may have disconnected — ignore send errors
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

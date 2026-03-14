import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { actions } from '../db/schema.js';
import { GitLabClient, GitLabApiError } from '../gitlab/client.js';

// Maximum number of concurrent SSE connections per user.
// Prevents runaway accumulation when a client reconnects without closing old connections.
export const MAX_SSE_CONNECTIONS_PER_USER = 5;

// SSE client registry: userId -> set of SseClient objects.
// Each SseClient carries permission metadata so broadcastStatusUpdate can filter.
export interface SseClient {
  send: (data: string) => boolean;
  evict: () => void;
  isAdmin: boolean;
  permittedActionIds: Set<number>;
}

export const sseClients: Map<number, Set<SseClient>> = new Map();

/**
 * Remove a single SSE client from the registry (e.g. after a failed write).
 * Cleans up the per-user Set and removes the userId key if no connections remain.
 */
export function evictSseClient(userId: number, client: SseClient): void {
  const userClients = sseClients.get(userId);
  if (!userClients) return;
  userClients.delete(client);
  if (userClients.size === 0) {
    sseClients.delete(userId);
  }
}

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
 *
 * Dead clients (failed writes) are evicted immediately so they cannot accumulate.
 */
export function broadcastStatusUpdate(
  actionId: number,
  status: string,
  updatedAt: string
): void {
  const payload = JSON.stringify({ actionId, status, updatedAt });
  for (const [userId, clients] of sseClients) {
    for (const client of clients) {
      if (!client.isAdmin && !client.permittedActionIds.has(actionId)) {
        continue;
      }
      const alive = client.send(payload);
      if (!alive) {
        // send() returned false — the underlying stream is no longer writable.
        // Evict now so this dead entry never accumulates.
        client.evict();
        console.log(`[pipeline-poller] Evicted dead SSE client for user ${userId} during broadcast`);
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
    const alive = client.send(JSON.stringify({ type: 'permissions-changed' }));
    if (!alive) {
      client.evict();
      console.log(`[pipeline-poller] Evicted dead SSE client for user ${userId} during permissions update`);
    }
  }
}

/**
 * Sweep all registered SSE clients and evict any that are no longer writable.
 * Called on a periodic timer so zombie connections are cleaned up even if no
 * broadcast events occur (e.g. during quiet periods).
 */
export function sweepDeadSseClients(): void {
  let evicted = 0;
  for (const [userId, clients] of sseClients) {
    for (const client of clients) {
      // Probe with an empty SSE comment; a dead stream returns false or throws.
      const alive = client.send('');
      if (!alive) {
        client.evict();
        evicted++;
        console.log(`[pipeline-poller] Sweep evicted dead SSE client for user ${userId}`);
      }
    }
  }
  if (evicted > 0) {
    console.log(`[pipeline-poller] Sweep complete — evicted ${evicted} dead client(s), ${countSseClients()} remaining`);
  }
}

/** Count total active SSE connections across all users (for diagnostics). */
export function countSseClients(): number {
  let total = 0;
  for (const clients of sseClients.values()) {
    total += clients.size;
  }
  return total;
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

// How often to log process memory and SSE client metrics to stdout.
// These appear in Docker json-file logs so they are available post-mortem
// even when the machine becomes inaccessible (logs can be retrieved from host).
const METRICS_LOG_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Log current process memory usage and SSE client count to stdout.
 * Called periodically by the poller so metrics are always visible in Docker logs
 * even if the health endpoint is unreachable (e.g. after the machine becomes unresponsive).
 */
export function logResourceMetrics(): void {
  const mem = process.memoryUsage();
  const toMB = (b: number) => (b / 1024 / 1024).toFixed(1);
  const clients = countSseClients();

  console.log(
    `[metrics] heapUsed=${toMB(mem.heapUsed)}MB heapTotal=${toMB(mem.heapTotal)}MB` +
    ` rss=${toMB(mem.rss)}MB external=${toMB(mem.external)}MB` +
    ` sseClients=${clients}`
  );
}

/**
 * Start the pipeline polling loop.
 * Returns a stop function so the caller can cleanly shut everything down.
 *
 * Guard against poll cycle overlap: if the previous pollOnce() call has not
 * finished by the time the next interval fires, skip that cycle rather than
 * letting work accumulate.
 *
 * Also starts the SSE sweep timer (runs every sweepIntervalMs, default 60s)
 * to proactively evict dead connections even during quiet periods.
 *
 * Also starts a metrics logging timer (every 5 min) so memory and SSE client
 * count are always visible in Docker logs for post-mortem analysis.
 */
export function startPipelinePoller(
  gitLabClient: GitLabClient,
  intervalMs: number = 30_000,
  sweepIntervalMs: number = 60_000
): () => void {
  console.log(`[pipeline-poller] Starting — poll interval ${intervalMs}ms, sweep interval ${sweepIntervalMs}ms`);

  let polling = false;
  const pollTimer = setInterval(() => {
    if (polling) {
      console.warn('[pipeline-poller] Previous poll still running — skipping this cycle');
      return;
    }
    polling = true;
    pollOnce(gitLabClient)
      .catch((err) => {
        console.error('[pipeline-poller] Unhandled error in poll cycle:', err);
      })
      .finally(() => {
        polling = false;
      });
  }, intervalMs);

  const sweepTimer = setInterval(() => {
    sweepDeadSseClients();
  }, sweepIntervalMs);

  // Log initial metrics immediately, then every 5 minutes
  logResourceMetrics();
  const metricsTimer = setInterval(() => {
    logResourceMetrics();
  }, METRICS_LOG_INTERVAL_MS);

  return function stop(): void {
    clearInterval(pollTimer);
    clearInterval(sweepTimer);
    clearInterval(metricsTimer);
    console.log('[pipeline-poller] Stopped');
  };
}

/**
 * @deprecated Use the stop function returned by startPipelinePoller() instead.
 * Kept for backward compatibility — calls clearInterval on a legacy timer handle.
 */
export function stopPipelinePoller(timer: NodeJS.Timeout): void {
  clearInterval(timer);
  console.log('[pipeline-poller] Stopped (legacy)');
}

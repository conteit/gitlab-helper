import type { FastifyInstance } from 'fastify';
import { eq, and, sql, isNull } from 'drizzle-orm';
import { db } from '../db/index.js';
import { actions, userActionPermissions, auditLog } from '../db/schema.js';
import { GitLabClient, GitLabApiError } from '../gitlab/client.js';
import { requireAuth } from '../middleware/require-auth.js';
import { sseClients, broadcastStatusUpdate, type SseClient } from '../services/pipeline-poller.js';

interface GitLabPipeline {
  id: number;
  [key: string]: unknown;
}

interface GitLabJobItem {
  id: number;
  name: string;
  status: string;
  ref: string;
  [key: string]: unknown;
}

export async function actionRoutes(
  fastify: FastifyInstance,
  opts: { gitLabClient: GitLabClient | undefined }
): Promise<void> {
  const { gitLabClient } = opts;

  // In-memory cache of project ID → path_with_namespace for URL construction.
  // Populated lazily: backfill runs once on first request (for pre-existing actions),
  // and ensureProjectPathCached is called per-request for any project IDs not yet cached
  // (covers actions created after server start).
  let projectNameBackfillDone = false;
  const projectPathCache = new Map<number, string>();

  async function backfillProjectNames(): Promise<void> {
    if (projectNameBackfillDone || !gitLabClient) return;
    projectNameBackfillDone = true;

    // Resolve paths for ALL known project IDs (needed for URL construction)
    const allProjectIds = [...new Set(
      db.select({ gitlab_project_id: actions.gitlab_project_id }).from(actions).all()
        .map((a) => a.gitlab_project_id)
    )];

    const missing = db.select({ id: actions.id, gitlab_project_id: actions.gitlab_project_id })
      .from(actions)
      .where(isNull(actions.gitlab_project_name))
      .all();

    const nameMap = new Map<number, string>();

    for (const pid of allProjectIds) {
      try {
        const project = await gitLabClient.get<{ name_with_namespace?: string; path_with_namespace?: string }>(
          `/projects/${pid}`
        );
        if (project.path_with_namespace) {
          projectPathCache.set(pid, project.path_with_namespace);
        }
        nameMap.set(pid, project.name_with_namespace ?? project.path_with_namespace ?? `Project ${pid}`);
      } catch {
        nameMap.set(pid, `Project ${pid}`);
      }
    }

    for (const action of missing) {
      const name = nameMap.get(action.gitlab_project_id);
      if (name) {
        db.update(actions)
          .set({ gitlab_project_name: name })
          .where(eq(actions.id, action.id))
          .run();
      }
    }

    if (missing.length > 0) {
      console.log(`[actions] Backfilled gitlab_project_name for ${missing.length} action(s)`);
    }
  }

  // Resolve and cache path_with_namespace for any project IDs not yet in the cache.
  // Called on every GET /api/actions request so newly-created actions get their path
  // without requiring a server restart.
  async function ensureProjectPathsCached(projectIds: number[]): Promise<void> {
    if (!gitLabClient) return;
    const uncached = projectIds.filter((pid) => !projectPathCache.has(pid));
    if (uncached.length === 0) return;

    for (const pid of uncached) {
      try {
        const project = await gitLabClient.get<{ name_with_namespace?: string; path_with_namespace?: string }>(
          `/projects/${pid}`
        );
        if (project.path_with_namespace) {
          projectPathCache.set(pid, project.path_with_namespace);
        }
        // Also backfill gitlab_project_name in DB if it is missing for this project
        if (project.name_with_namespace ?? project.path_with_namespace) {
          const displayName = project.name_with_namespace ?? project.path_with_namespace ?? `Project ${pid}`;
          db.update(actions)
            .set({ gitlab_project_name: displayName })
            .where(and(eq(actions.gitlab_project_id, pid), isNull(actions.gitlab_project_name)))
            .run();
        }
      } catch {
        // Leave uncached — link will be hidden for this action until the project is accessible
      }
    }
  }

  // All action routes require auth (but not admin)
  fastify.addHook('preHandler', requireAuth);

  // GET /api/actions — List actions the current user has permission to trigger
  // Admin users see ALL actions (including inactive) without permission join.
  // Non-admin users see only active actions they have explicit permission for.
  fastify.get('/', async (request, reply) => {
    await backfillProjectNames();
    const userId = request.session.user_id;

    const isAdmin = Boolean(request.session.is_admin);

    const selectedColumns = {
      id: actions.id,
      name: actions.name,
      description: actions.description,
      type: actions.type,
      gitlab_project_id: actions.gitlab_project_id,
      gitlab_ref: actions.gitlab_ref,
      gitlab_job_name: actions.gitlab_job_name,
      pipeline_schedule_id: actions.pipeline_schedule_id,
      last_triggered_at: actions.last_triggered_at,
      last_triggered_by: actions.last_triggered_by,
      trigger_count: actions.trigger_count,
      last_status: actions.last_status,
      is_active: actions.is_active,
      category: actions.category,
      gitlab_project_name: actions.gitlab_project_name,
      created_at: actions.created_at,
      updated_at: actions.updated_at,
    };

    // Enrich rows with gitlab_project_path from in-memory cache
    const enrichWithPath = <T extends { gitlab_project_id: number }>(rows: T[]) =>
      rows.map((row) => ({
        ...row,
        gitlab_project_path: projectPathCache.get(row.gitlab_project_id) ?? null,
      }));

    if (isAdmin) {
      // Admin bypass: return ALL actions (active + inactive) without permission join
      const allActions = db.select(selectedColumns).from(actions).all();
      // Ensure project paths are cached for any project IDs added after server start
      await ensureProjectPathsCached([...new Set(allActions.map((a) => a.gitlab_project_id))]);
      return reply.send(enrichWithPath(allActions));
    }

    // Non-admin: inner join on permissions, filter to active only (unchanged)
    const permitted = db
      .select(selectedColumns)
      .from(actions)
      .innerJoin(
        userActionPermissions,
        and(
          eq(userActionPermissions.action_id, actions.id),
          eq(userActionPermissions.user_id, userId)
        )
      )
      .where(eq(actions.is_active, 1))
      .all();

    // Ensure project paths are cached for any project IDs added after server start
    await ensureProjectPathsCached([...new Set(permitted.map((a) => a.gitlab_project_id))]);
    return reply.send(enrichWithPath(permitted));
  });

  // GET /api/actions/stream — SSE endpoint for real-time status updates
  // Uses raw Node.js response (reply.hijack) to avoid Fastify response handling
  // interfering with the long-lived stream.
  fastify.get('/stream', async (request, reply) => {
    const userId = request.session.user_id;
    const raw = reply.raw;

    // Take over the response — Fastify won't touch it after this
    reply.hijack();

    // Send SSE headers immediately so the browser's EventSource fires onopen
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    raw.write(':ok\n\n');

    // Heartbeat every 30s to keep proxies/load balancers from closing idle connections
    const heartbeat = setInterval(() => {
      if (!raw.destroyed) {
        raw.write(':heartbeat\n\n');
      }
    }, 30_000);

    // Sender function for the SSE client registry
    const sender = (data: string): void => {
      if (raw.destroyed) return;
      raw.write(`data: ${data}\n\n`);
    };

    // Load permitted action IDs at connection time so broadcastStatusUpdate can filter
    const isAdmin = Boolean(request.session.is_admin);
    let permittedActionIds: Set<number>;
    if (isAdmin) {
      // Admin flag handles filtering — permittedActionIds unused but required by interface
      permittedActionIds = new Set<number>();
    } else {
      const perms = db
        .select({ action_id: userActionPermissions.action_id })
        .from(userActionPermissions)
        .where(eq(userActionPermissions.user_id, userId))
        .all();
      permittedActionIds = new Set(perms.map((p) => p.action_id));
    }

    const client: SseClient = { send: sender, isAdmin, permittedActionIds };

    // Register in the global sseClients map
    if (!sseClients.has(userId)) {
      sseClients.set(userId, new Set());
    }
    sseClients.get(userId)!.add(client);

    // Clean up on disconnect
    raw.on('close', () => {
      clearInterval(heartbeat);
      const userClients = sseClients.get(userId);
      if (userClients) {
        userClients.delete(client);
        if (userClients.size === 0) {
          sseClients.delete(userId);
        }
      }
    });
  });

  // POST /api/actions/:id/trigger — The core value endpoint
  fastify.post<{ Params: { id: string } }>('/:id/trigger', async (request, reply) => {
    if (!gitLabClient) {
      return reply.status(503).send({ error: 'GitLab integration not configured' });
    }

    const actionId = parseInt(request.params.id, 10);
    if (isNaN(actionId)) {
      return reply.status(400).send({ error: 'Invalid action ID' });
    }

    const userId = request.session.user_id;
    const isAdmin = Boolean(request.session.is_admin);

    // Load action FIRST — is_active check applies to both admin and non-admin
    const action = db.select().from(actions).where(eq(actions.id, actionId)).get();
    if (!action || action.is_active !== 1) {
      return reply.status(404).send({ error: 'Action not found or inactive' });
    }

    // Permission check — admin bypasses, non-admin requires permission row
    if (!isAdmin) {
      const permission = db
        .select()
        .from(userActionPermissions)
        .where(
          and(
            eq(userActionPermissions.user_id, userId),
            eq(userActionPermissions.action_id, actionId)
          )
        )
        .get();

      if (!permission) {
        return reply.status(403).send({ error: 'Forbidden' });
      }
    }

    const now = new Date().toISOString();

    try {
      if (action.type === 'scheduled_pipeline') {
        // Trigger scheduled pipeline
        await gitLabClient.post(
          `/projects/${action.gitlab_project_id}/pipeline_schedules/${action.pipeline_schedule_id}/play`
        );
      } else {
        // manual_job: multi-step flow
        // 1. Create pipeline
        const pipeline = await gitLabClient.post<GitLabPipeline>(
          `/projects/${action.gitlab_project_id}/pipeline`,
          { ref: action.gitlab_ref }
        );
        const pipelineId = pipeline.id;

        // 2. List manual jobs in the new pipeline
        const jobs = await gitLabClient.get<GitLabJobItem[]>(
          `/projects/${action.gitlab_project_id}/pipelines/${pipelineId}/jobs?scope=manual`
        );

        // 3. Find job by name
        const job = jobs.find((j) => j.name === action.gitlab_job_name);
        if (!job) {
          // Job not ready yet — race condition, caller should retry
          return reply.status(409).send({
            error: 'Manual job not ready — retry in a few seconds',
          });
        }

        // 4. Play the job
        await gitLabClient.post(`/projects/${action.gitlab_project_id}/jobs/${job.id}/play`);
      }

      // Success: audit log and update usage stats
      db.insert(auditLog).values({
        user_id: userId,
        action: 'action.triggered',
        detail: JSON.stringify({ action_id: actionId, action_name: action.name, outcome: 'success' }),
        occurred_at: now,
      }).run();

      db.update(actions)
        .set({
          last_triggered_at: now,
          last_triggered_by: userId,
          trigger_count: sql`${actions.trigger_count} + 1`,
          last_status: 'triggered',
          updated_at: now,
        })
        .where(eq(actions.id, actionId))
        .run();

      // Notify connected SSE clients of the immediate "triggered" status
      broadcastStatusUpdate(actionId, 'triggered', now);

      return reply.send({ ok: true });
    } catch (err) {
      const errorMessage = err instanceof GitLabApiError ? err.message : 'Unexpected error';

      // Failure: audit log and update last_status
      db.insert(auditLog).values({
        user_id: userId,
        action: 'action.triggered',
        detail: JSON.stringify({ action_id: actionId, action_name: action.name, outcome: 'failed', error: errorMessage }),
        occurred_at: now,
      }).run();

      db.update(actions)
        .set({
          last_status: 'failed',
          updated_at: now,
        })
        .where(eq(actions.id, actionId))
        .run();

      const status = err instanceof GitLabApiError ? err.status : 502;
      return reply.status(502).send({ error: errorMessage, gitlab_status: status });
    }
  });
}

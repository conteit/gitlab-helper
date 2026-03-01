import type { FastifyInstance } from 'fastify';
import { eq, and, sql } from 'drizzle-orm';
import { db } from '../db/index.js';
import { actions, userActionPermissions, auditLog } from '../db/schema.js';
import { GitLabClient, GitLabApiError } from '../gitlab/client.js';
import { requireAuth } from '../middleware/require-auth.js';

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

  // All action routes require auth (but not admin)
  fastify.addHook('preHandler', requireAuth);

  // GET /api/actions — List actions the current user has permission to trigger
  fastify.get('/', async (request, reply) => {
    const userId = request.session.user_id;

    const permitted = db
      .select({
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
        created_at: actions.created_at,
        updated_at: actions.updated_at,
      })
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

    return reply.send(permitted);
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

    // Permission check BEFORE any GitLab call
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

    // Load action
    const action = db.select().from(actions).where(eq(actions.id, actionId)).get();
    if (!action || action.is_active !== 1) {
      return reply.status(404).send({ error: 'Action not found or inactive' });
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

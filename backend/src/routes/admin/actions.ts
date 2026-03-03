import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq, and, sql, isNotNull } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { actions, userActionPermissions, auditLog } from '../../db/schema.js';
import { GitLabClient, GitLabApiError } from '../../gitlab/client.js';

const createActionSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  type: z.enum(['scheduled_pipeline', 'manual_job']),
  gitlab_project_id: z.number().int().positive(),
  gitlab_ref: z.string().min(1),
  gitlab_job_name: z.string().optional(),
  pipeline_schedule_id: z.number().int().positive().optional(),
  category: z.string().optional(),
  gitlab_project_name: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.type === 'scheduled_pipeline' && !data.pipeline_schedule_id) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'pipeline_schedule_id is required for scheduled_pipeline type',
      path: ['pipeline_schedule_id'],
    });
  }
  if (data.type === 'manual_job' && !data.gitlab_job_name) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'gitlab_job_name is required for manual_job type',
      path: ['gitlab_job_name'],
    });
  }
});

const updateActionSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  type: z.enum(['scheduled_pipeline', 'manual_job']).optional(),
  gitlab_project_id: z.number().int().positive().optional(),
  gitlab_ref: z.string().min(1).optional(),
  gitlab_job_name: z.string().optional(),
  pipeline_schedule_id: z.number().int().positive().optional(),
  is_active: z.number().int().min(0).max(1).optional(),
  category: z.string().optional(),
  gitlab_project_name: z.string().optional(),
});

interface GitLabJobItem {
  id: number;
  name: string;
  status: string;
  [key: string]: unknown;
}

export async function actionAdminRoutes(
  fastify: FastifyInstance,
  opts: { gitLabClient: GitLabClient | undefined }
): Promise<void> {
  const { gitLabClient } = opts;
  // GET /api/admin/actions — List all actions with usage stats
  fastify.get('/', async (_request, reply) => {
    const allActions = db.select().from(actions).all();
    return reply.send(allActions);
  });

  // GET /api/admin/actions/categories — Distinct non-null category strings for combobox
  // MUST be registered before /:id to avoid Fastify matching 'categories' as a param
  fastify.get('/categories', async (_request, reply) => {
    const rows = db
      .selectDistinct({ category: actions.category })
      .from(actions)
      .where(isNotNull(actions.category))
      .all();
    const categories = rows
      .map((r) => r.category as string)
      .filter(Boolean)
      .sort();
    return reply.send(categories);
  });

  // GET /api/admin/actions/:id — Get single action
  fastify.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ error: 'Invalid action ID' });
    }

    const action = db.select().from(actions).where(eq(actions.id, id)).get();
    if (!action) {
      return reply.status(404).send({ error: 'Action not found' });
    }

    return reply.send(action);
  });

  // POST /api/admin/actions — Create action
  fastify.post('/', async (request, reply) => {
    const parseResult = createActionSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'Validation failed', details: parseResult.error.issues });
    }

    const data = parseResult.data;
    const userId = request.session.user_id;

    const [created] = db
      .insert(actions)
      .values({
        name: data.name,
        description: data.description,
        type: data.type,
        gitlab_project_id: data.gitlab_project_id,
        gitlab_ref: data.gitlab_ref,
        gitlab_job_name: data.gitlab_job_name,
        pipeline_schedule_id: data.pipeline_schedule_id,
        category: data.category,
        gitlab_project_name: data.gitlab_project_name,
      })
      .returning()
      .all();

    // Audit log
    db.insert(auditLog).values({
      user_id: userId,
      action: 'action.created',
      detail: JSON.stringify({ action_name: data.name, action_type: data.type }),
    }).run();

    return reply.status(201).send(created);
  });

  // PATCH /api/admin/actions/:id — Update action
  fastify.patch<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ error: 'Invalid action ID' });
    }

    const parseResult = updateActionSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'Validation failed', details: parseResult.error.issues });
    }

    const existing = db.select().from(actions).where(eq(actions.id, id)).get();
    if (!existing) {
      return reply.status(404).send({ error: 'Action not found' });
    }

    const updateData = {
      ...parseResult.data,
      updated_at: new Date().toISOString(),
    };

    const [updated] = db
      .update(actions)
      .set(updateData)
      .where(eq(actions.id, id))
      .returning()
      .all();

    // Audit log
    db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'action.updated',
      detail: JSON.stringify({ action_id: id, action_name: updated.name }),
    }).run();

    return reply.send(updated);
  });

  // DELETE /api/admin/actions/:id — Hard delete action
  fastify.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ error: 'Invalid action ID' });
    }

    const existing = db.select().from(actions).where(eq(actions.id, id)).get();
    if (!existing) {
      return reply.status(404).send({ error: 'Action not found' });
    }

    // Delete associated permissions first (foreign key constraint)
    db.delete(userActionPermissions).where(eq(userActionPermissions.action_id, id)).run();

    // Hard delete the action
    db.delete(actions).where(eq(actions.id, id)).run();

    // Audit log
    db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'action.deleted',
      detail: JSON.stringify({ action_id: id, action_name: existing.name }),
    }).run();

    return reply.status(204).send();
  });

  // POST /api/admin/actions/:id/test — Admin test trigger (no permission check)
  fastify.post<{ Params: { id: string } }>('/:id/test', async (request, reply) => {
    if (!gitLabClient) {
      return reply.status(503).send({ error: 'GitLab integration not configured' });
    }

    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ error: 'Invalid action ID' });
    }

    const action = db.select().from(actions).where(eq(actions.id, id)).get();
    if (!action) {
      return reply.status(404).send({ error: 'Action not found' });
    }

    const now = new Date().toISOString();

    try {
      if (action.type === 'scheduled_pipeline') {
        await gitLabClient.post(
          `/projects/${action.gitlab_project_id}/pipeline_schedules/${action.pipeline_schedule_id}/play`
        );
      } else {
        // Find existing manual job on the ref (avoids creating a new pipeline
        // which fails when workflow:rules don't allow API-sourced pipelines)
        const jobs = await gitLabClient.get<GitLabJobItem[]>(
          `/projects/${action.gitlab_project_id}/jobs?scope=manual&per_page=100`
        );
        const job = jobs.find(
          (j) => j.name === action.gitlab_job_name && j.ref === action.gitlab_ref
        );
        if (!job) {
          return reply.status(404).send({
            error: `No manual job "${action.gitlab_job_name}" found on ref "${action.gitlab_ref}"`,
          });
        }
        await gitLabClient.post(`/projects/${action.gitlab_project_id}/jobs/${job.id}/play`);
      }

      db.insert(auditLog).values({
        user_id: request.session.user_id,
        action: 'action.triggered',
        detail: JSON.stringify({ action_id: id, action_name: action.name, outcome: 'success', test: true }),
        occurred_at: now,
      }).run();

      db.update(actions)
        .set({
          last_triggered_at: now,
          last_triggered_by: request.session.user_id,
          trigger_count: sql`${actions.trigger_count} + 1`,
          last_status: 'triggered',
          updated_at: now,
        })
        .where(eq(actions.id, id))
        .run();

      return reply.send({ ok: true });
    } catch (err) {
      const errorMessage = err instanceof GitLabApiError ? err.message : 'Unexpected error';
      const status = err instanceof GitLabApiError ? err.status : 502;
      return reply.status(502).send({ error: errorMessage, gitlab_status: status });
    }
  });
}

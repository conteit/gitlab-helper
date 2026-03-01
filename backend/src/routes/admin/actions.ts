import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq, and } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { actions, userActionPermissions, auditLog } from '../../db/schema.js';

const createActionSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  type: z.enum(['scheduled_pipeline', 'manual_job']),
  gitlab_project_id: z.number().int().positive(),
  gitlab_ref: z.string().min(1),
  gitlab_job_name: z.string().optional(),
  pipeline_schedule_id: z.number().int().positive().optional(),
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
});

export async function actionAdminRoutes(fastify: FastifyInstance): Promise<void> {
  // GET /api/admin/actions — List all actions with usage stats
  fastify.get('/', async (_request, reply) => {
    const allActions = db.select().from(actions).all();
    return reply.send(allActions);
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
}

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.js';
import { mrMonitoringSettings, mrMonitoredProjects, auditLog } from '../../db/schema.js';
import type { GitLabClient } from '../../gitlab/client.js';

const updateSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  renovate_bot_usernames: z.array(z.string()).optional(),
  jira_base_url: z.string().url().nullable().optional(),
  default_trigger_action_id: z.number().int().positive().nullable().optional(),
});

const addProjectSchema = z.object({
  gitlab_project_id: z.number().int().positive(),
  gitlab_project_name: z.string().optional(),
  dependency_dashboard_iid: z.number().int().positive().nullable().optional(),
  trigger_action_id: z.number().int().positive().nullable().optional(),
  trigger_disabled: z.boolean().optional(),
});

export async function mrSettingsAdminRoutes(
  fastify: FastifyInstance,
  _opts: { gitLabClient: GitLabClient | undefined }
): Promise<void> {
  /**
   * GET /api/admin/mr-settings — Return current settings and list of monitored projects
   */
  fastify.get('/', async (_request, reply) => {
    const settings = db
      .select()
      .from(mrMonitoringSettings)
      .where(eq(mrMonitoringSettings.id, 1))
      .get();

    const projects = db
      .select()
      .from(mrMonitoredProjects)
      .orderBy(mrMonitoredProjects.added_at)
      .all();

    return reply.send({
      success: true,
      data: {
        settings: settings
          ? {
              ...settings,
              enabled: settings.enabled === 1,
              renovate_bot_usernames: JSON.parse(settings.renovate_bot_usernames) as string[],
            }
          : null,
        projects,
      },
    });
  });

  /**
   * PUT /api/admin/mr-settings — Update singleton settings row
   */
  fastify.put('/', async (request, reply) => {
    const parseResult = updateSettingsSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'Validation failed', details: parseResult.error.issues });
    }

    const data = parseResult.data;
    const updateValues: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (data.enabled !== undefined) {
      updateValues.enabled = data.enabled ? 1 : 0;
    }
    if (data.renovate_bot_usernames !== undefined) {
      updateValues.renovate_bot_usernames = JSON.stringify(data.renovate_bot_usernames);
    }
    if ('jira_base_url' in data) {
      updateValues.jira_base_url = data.jira_base_url ?? null;
    }
    if ('default_trigger_action_id' in data) {
      updateValues.default_trigger_action_id = data.default_trigger_action_id ?? null;
    }

    const [updated] = db
      .update(mrMonitoringSettings)
      .set(updateValues)
      .where(eq(mrMonitoringSettings.id, 1))
      .returning()
      .all();

    // Audit log
    db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'mr_settings.updated',
      detail: JSON.stringify(data),
    }).run();

    return reply.send({
      success: true,
      data: {
        ...updated,
        enabled: updated.enabled === 1,
        renovate_bot_usernames: JSON.parse(updated.renovate_bot_usernames) as string[],
      },
    });
  });

  /**
   * POST /api/admin/mr-settings/projects — Add a monitored project
   */
  fastify.post('/projects', async (request, reply) => {
    const parseResult = addProjectSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'Validation failed', details: parseResult.error.issues });
    }

    const data = parseResult.data;

    const [created] = db
      .insert(mrMonitoredProjects)
      .values({
        gitlab_project_id: data.gitlab_project_id,
        gitlab_project_name: data.gitlab_project_name,
        dependency_dashboard_iid: data.dependency_dashboard_iid ?? null,
        trigger_action_id: data.trigger_action_id ?? null,
        trigger_disabled: data.trigger_disabled ? 1 : 0,
      })
      .returning()
      .all();

    // Audit log
    db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'mr_monitoring.project_added',
      detail: JSON.stringify({ gitlab_project_id: data.gitlab_project_id, gitlab_project_name: data.gitlab_project_name }),
    }).run();

    return reply.status(201).send({ success: true, data: created });
  });

  /**
   * DELETE /api/admin/mr-settings/projects/:id — Remove a monitored project
   */
  fastify.delete<{ Params: { id: string } }>('/projects/:id', async (request, reply) => {
    const id = parseInt(request.params.id, 10);
    if (isNaN(id)) {
      return reply.status(400).send({ error: 'Invalid project ID' });
    }

    const result = db
      .delete(mrMonitoredProjects)
      .where(eq(mrMonitoredProjects.id, id))
      .run();

    if (result.changes === 0) {
      return reply.status(404).send({ error: 'Monitored project not found' });
    }

    // Audit log
    db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'mr_monitoring.project_removed',
      detail: JSON.stringify({ monitored_project_id: id }),
    }).run();

    return reply.status(204).send();
  });
}

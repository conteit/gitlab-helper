import type { FastifyInstance } from 'fastify';
import { eq, and, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { userActionPermissions, actions, users, auditLog } from '../../db/schema.js';
import { notifyPermissionsChanged } from '../../services/pipeline-poller.js';

const grantRevokeSchema = z.object({
  user_id: z.number().int().positive(),
  action_id: z.number().int().positive(),
});

const bulkSchema = z.object({
  user_id: z.number().int().positive(),
  action_ids: z.array(z.number().int().positive()),
  grant: z.boolean(),
});

export async function permissionRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * Load current permitted action IDs for a user and push a permissions-changed event
   * to any active SSE connections for that user.
   */
  function refreshUserSsePermissions(userId: number): void {
    const perms = db
      .select({ action_id: userActionPermissions.action_id })
      .from(userActionPermissions)
      .where(eq(userActionPermissions.user_id, userId))
      .all();
    notifyPermissionsChanged(userId, new Set(perms.map((p) => p.action_id)));
  }

  /**
   * GET /api/admin/permissions/user/:userId — Get all action permissions for a user
   */
  fastify.get<{ Params: { userId: string } }>(
    '/user/:userId',
    async (request, reply) => {
      const userId = parseInt(request.params.userId, 10);
      if (isNaN(userId)) {
        return reply.status(400).send({ error: 'Invalid user id' });
      }

      const rows = await db
        .select({
          action_id: userActionPermissions.action_id,
          action_name: actions.name,
          action_type: actions.type,
          action_is_active: actions.is_active,
        })
        .from(userActionPermissions)
        .innerJoin(actions, eq(userActionPermissions.action_id, actions.id))
        .where(eq(userActionPermissions.user_id, userId));

      return reply.send(rows);
    }
  );

  /**
   * GET /api/admin/permissions/action/:actionId — Get all user permissions for an action
   */
  fastify.get<{ Params: { actionId: string } }>(
    '/action/:actionId',
    async (request, reply) => {
      const actionId = parseInt(request.params.actionId, 10);
      if (isNaN(actionId)) {
        return reply.status(400).send({ error: 'Invalid action id' });
      }

      // Exclude admin users — they get a special "All admin users" group entry
      // on the frontend and must not appear as individual toggleable rows.
      const rows = await db
        .select({
          user_id: userActionPermissions.user_id,
          username: users.username,
          display_name: users.display_name,
          user_is_active: users.is_active,
        })
        .from(userActionPermissions)
        .innerJoin(users, eq(userActionPermissions.user_id, users.id))
        .where(
          and(
            eq(userActionPermissions.action_id, actionId),
            eq(users.is_admin, 0)
          )
        );

      return reply.send(rows);
    }
  );

  /**
   * POST /api/admin/permissions — Grant permission (idempotent)
   */
  fastify.post('/', async (request, reply) => {
    const parsed = grantRevokeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid request body', details: parsed.error.issues });
    }

    const { user_id, action_id } = parsed.data;

    await db
      .insert(userActionPermissions)
      .values({ user_id, action_id })
      .onConflictDoNothing();

    await db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'permission.granted',
      detail: JSON.stringify({ user_id, action_id }),
    });

    refreshUserSsePermissions(user_id);

    return reply.status(201).send({ ok: true });
  });

  /**
   * DELETE /api/admin/permissions — Revoke permission
   */
  fastify.delete('/', async (request, reply) => {
    const parsed = grantRevokeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid request body', details: parsed.error.issues });
    }

    const { user_id, action_id } = parsed.data;

    await db
      .delete(userActionPermissions)
      .where(
        and(
          eq(userActionPermissions.user_id, user_id),
          eq(userActionPermissions.action_id, action_id)
        )
      );

    await db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'permission.revoked',
      detail: JSON.stringify({ user_id, action_id }),
    });

    refreshUserSsePermissions(user_id);

    return reply.status(204).send();
  });

  /**
   * POST /api/admin/permissions/bulk — Bulk assign or revoke permissions
   */
  fastify.post('/bulk', async (request, reply) => {
    const parsed = bulkSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid request body', details: parsed.error.issues });
    }

    const { user_id, action_ids, grant } = parsed.data;

    if (grant) {
      // Insert all, skip conflicts (idempotent)
      for (const action_id of action_ids) {
        await db
          .insert(userActionPermissions)
          .values({ user_id, action_id })
          .onConflictDoNothing();
      }
    } else {
      // Delete all specified
      for (const action_id of action_ids) {
        await db
          .delete(userActionPermissions)
          .where(
            and(
              eq(userActionPermissions.user_id, user_id),
              eq(userActionPermissions.action_id, action_id)
            )
          );
      }
    }

    await db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'permission.bulk_update',
      detail: JSON.stringify({ user_id, action_ids, grant }),
    });

    refreshUserSsePermissions(user_id);

    return reply.status(200).send({ ok: true });
  });
}

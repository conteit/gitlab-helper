import type { FastifyInstance } from 'fastify';
import { eq, asc, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { users, userActionPermissions, auditLog } from '../../db/schema.js';
import type { SqliteSessionStore } from '../../auth/session-store.js';

const patchUserSchema = z.object({
  is_admin: z.boolean().optional(),
  is_active: z.boolean().optional(),
});

export async function userAdminRoutes(
  fastify: FastifyInstance,
  opts: { protectedAdminUsername: string | undefined; sessionStore: SqliteSessionStore }
): Promise<void> {
  const protectedUsername = opts.protectedAdminUsername;
  const { sessionStore } = opts;

  /**
   * GET /api/admin/users — List all users with permission count
   */
  fastify.get('/', async (_request, reply) => {
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        display_name: users.display_name,
        is_admin: users.is_admin,
        is_active: users.is_active,
        auth_source: users.auth_source,
        created_at: users.created_at,
        permission_count: sql<number>`(
          SELECT COUNT(*) FROM user_action_permissions
          WHERE user_action_permissions.user_id = ${users.id}
        )`,
      })
      .from(users)
      .orderBy(asc(users.username));

    // Mark the config-protected admin so the frontend can disable controls
    const result = rows.map((row) => ({
      ...row,
      is_protected: protectedUsername != null && row.username === protectedUsername,
    }));

    return reply.send(result);
  });

  /**
   * GET /api/admin/users/:id — Get single user with their permissions
   */
  fastify.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const userId = parseInt(request.params.id, 10);
    if (isNaN(userId)) {
      return reply.status(400).send({ error: 'Invalid user id' });
    }

    const [user] = await db
      .select({
        id: users.id,
        username: users.username,
        display_name: users.display_name,
        is_admin: users.is_admin,
        is_active: users.is_active,
        auth_source: users.auth_source,
        must_change_password: users.must_change_password,
        created_at: users.created_at,
        updated_at: users.updated_at,
      })
      .from(users)
      .where(eq(users.id, userId));

    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }

    const permissions = await db
      .select({ action_id: userActionPermissions.action_id })
      .from(userActionPermissions)
      .where(eq(userActionPermissions.user_id, userId));

    return reply.send({
      ...user,
      is_protected: protectedUsername != null && user.username === protectedUsername,
      action_ids: permissions.map((p) => p.action_id),
    });
  });

  /**
   * PATCH /api/admin/users/:id — Update user (is_admin and/or is_active)
   */
  fastify.patch<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const userId = parseInt(request.params.id, 10);
    if (isNaN(userId)) {
      return reply.status(400).send({ error: 'Invalid user id' });
    }

    const parsed = patchUserSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid request body', details: parsed.error.issues });
    }

    const { is_admin, is_active } = parsed.data;

    // Prevent admin from removing their own admin role
    if (is_admin === false && userId === request.session.user_id) {
      return reply.status(400).send({ error: 'Cannot remove your own admin role' });
    }

    // Prevent admin from deactivating themselves
    if (is_active === false && userId === request.session.user_id) {
      return reply.status(400).send({ error: 'Cannot deactivate your own account' });
    }

    // Protect config-defined admin: cannot demote or deactivate
    if (protectedUsername) {
      const [targetUser] = await db
        .select({ username: users.username })
        .from(users)
        .where(eq(users.id, userId));

      if (targetUser?.username === protectedUsername) {
        if (is_admin === false) {
          return reply.status(403).send({ error: 'Cannot remove admin role from the config-protected admin account' });
        }
        if (is_active === false) {
          return reply.status(403).send({ error: 'Cannot deactivate the config-protected admin account' });
        }
      }
    }

    if (is_admin === undefined && is_active === undefined) {
      return reply.status(400).send({ error: 'At least one field (is_admin, is_active) must be provided' });
    }

    const updates: Record<string, number | string> = {
      updated_at: new Date().toISOString(),
    };
    const changes: Record<string, boolean> = {};

    if (is_admin !== undefined) {
      updates.is_admin = is_admin ? 1 : 0;
      changes.is_admin = is_admin;
    }
    if (is_active !== undefined) {
      updates.is_active = is_active ? 1 : 0;
      changes.is_active = is_active;
    }

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, userId))
      .returning({
        id: users.id,
        username: users.username,
        display_name: users.display_name,
        is_admin: users.is_admin,
        is_active: users.is_active,
        auth_source: users.auth_source,
        must_change_password: users.must_change_password,
        created_at: users.created_at,
        updated_at: users.updated_at,
      });

    if (!updated) {
      return reply.status(404).send({ error: 'User not found' });
    }

    // When deactivating, invalidate all active sessions for that user
    if (is_active === false) {
      sessionStore.destroyByUserId(userId);
    }

    // When demoting (removing admin role), invalidate all active sessions for that user
    // so elevated access cannot persist beyond the current session
    if (is_admin === false) {
      sessionStore.destroyByUserId(userId);
    }

    // Audit log
    await db.insert(auditLog).values({
      user_id: request.session.user_id,
      action: 'user.updated',
      detail: JSON.stringify({ target_user_id: userId, changes }),
    });

    return reply.send(updated);
  });
}

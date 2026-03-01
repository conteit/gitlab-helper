import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../../middleware/require-admin.js';
import { GitLabClient } from '../../gitlab/client.js';
import type { SqliteSessionStore } from '../../auth/session-store.js';
import { actionAdminRoutes } from './actions.js';
import { gitlabProxyRoutes } from './gitlab-proxy.js';
import { userAdminRoutes } from './users.js';
import { permissionRoutes } from './permissions.js';
import { auditLogRoutes } from './audit-log.js';

export async function adminRoutes(
  fastify: FastifyInstance,
  opts: { gitLabClient: GitLabClient | undefined; protectedAdminUsername: string | undefined; sessionStore: SqliteSessionStore }
): Promise<void> {
  // All sub-routes automatically require admin via plugin-level hook
  fastify.addHook('preHandler', requireAdmin);

  // Action CRUD routes at /api/admin/actions
  await fastify.register(actionAdminRoutes, {
    prefix: '/actions',
    gitLabClient: opts.gitLabClient,
  });

  // GitLab discovery proxy at /api/admin/gitlab (only if client is available)
  if (opts.gitLabClient) {
    await fastify.register(gitlabProxyRoutes, {
      prefix: '/gitlab',
      gitLabClient: opts.gitLabClient,
    });
  }

  // User management routes at /api/admin/users
  await fastify.register(userAdminRoutes, {
    prefix: '/users',
    protectedAdminUsername: opts.protectedAdminUsername,
    sessionStore: opts.sessionStore,
  });

  // Permission management routes at /api/admin/permissions
  await fastify.register(permissionRoutes, { prefix: '/permissions' });

  // Audit log routes at /api/admin/audit-log
  await fastify.register(auditLogRoutes, { prefix: '/audit-log' });
}

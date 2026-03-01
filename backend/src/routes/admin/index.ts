import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../../middleware/require-admin.js';
import { GitLabClient } from '../../gitlab/client.js';
import { actionAdminRoutes } from './actions.js';
import { gitlabProxyRoutes } from './gitlab-proxy.js';

export async function adminRoutes(
  fastify: FastifyInstance,
  opts: { gitLabClient: GitLabClient | undefined }
): Promise<void> {
  // All sub-routes automatically require admin via plugin-level hook
  fastify.addHook('preHandler', requireAdmin);

  // Action CRUD routes at /api/admin/actions
  await fastify.register(actionAdminRoutes, { prefix: '/actions' });

  // GitLab discovery proxy at /api/admin/gitlab (only if client is available)
  if (opts.gitLabClient) {
    await fastify.register(gitlabProxyRoutes, {
      prefix: '/gitlab',
      gitLabClient: opts.gitLabClient,
    });
  }
}

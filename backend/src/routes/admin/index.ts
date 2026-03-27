import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../../middleware/require-admin.js';
import { GitLabClient } from '../../gitlab/client.js';
import type { SqliteSessionStore } from '../../auth/session-store.js';
import type { StorageScanner } from '../../services/storage-scanner.js';
import type { SidekiqMonitor } from '../../services/sidekiq-monitor.js';
import type { CleanupExecutor } from '../../services/cleanup-executor.js';
import type { ArtifactLoader } from '../../services/artifact-loader.js';
import { actionAdminRoutes } from './actions.js';
import { gitlabProxyRoutes } from './gitlab-proxy.js';
import { userAdminRoutes } from './users.js';
import { permissionRoutes } from './permissions.js';
import { auditLogRoutes } from './audit-log.js';
import { monitoringRoutes } from './monitoring.js';
import { mrSettingsAdminRoutes } from './mr-settings.js';

export async function adminRoutes(
  fastify: FastifyInstance,
  opts: {
    gitLabClient: GitLabClient | undefined;
    protectedAdminUsername: string | undefined;
    sessionStore: SqliteSessionStore;
    storageScanner?: StorageScanner;
    sidekiqMonitor?: SidekiqMonitor;
    cleanupExecutor?: CleanupExecutor;
    artifactLoader?: ArtifactLoader;
  }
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

  // MR monitoring settings CRUD at /api/admin/mr-settings
  await fastify.register(mrSettingsAdminRoutes, {
    prefix: '/mr-settings',
    gitLabClient: opts.gitLabClient,
  });

  // Monitoring routes at /api/admin/monitoring (only if all services are available)
  if (opts.storageScanner && opts.sidekiqMonitor && opts.cleanupExecutor) {
    await fastify.register(monitoringRoutes, {
      prefix: '/monitoring',
      storageScanner: opts.storageScanner,
      sidekiqMonitor: opts.sidekiqMonitor,
      cleanupExecutor: opts.cleanupExecutor,
      artifactLoader: opts.artifactLoader,
    });
  }
}

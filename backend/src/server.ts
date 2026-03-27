import crypto from 'crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifySession from '@fastify/session';
import type { AppConfig } from './config/schema.js';
import type { AuthService } from './auth/service.js';
import type { LdapService } from './auth/ldap.js';
import type { SqliteSessionStore } from './auth/session-store.js';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin/index.js';
import { actionRoutes } from './routes/actions.js';
import { monitoringSummaryRoutes } from './routes/monitoring-summary.js';
import { GitLabClient } from './gitlab/client.js';
import { startPipelinePoller } from './services/pipeline-poller.js';
import { StorageScanner } from './services/storage-scanner.js';
import { SidekiqMonitor } from './services/sidekiq-monitor.js';
import { CleanupExecutor } from './services/cleanup-executor.js';
import { ArtifactLoader } from './services/artifact-loader.js';
import { MrService } from './services/mr-service.js';
import { DependencyDashboardService } from './services/dependency-dashboard-service.js';
import { mrRoutes } from './routes/mr/index.js';

// Extend Fastify session type (active once @fastify/session is registered below)
declare module 'fastify' {
  interface Session {
    user_id: number;
    username: string;
    is_admin: boolean;
    auth_source: 'local' | 'ldap';
    must_change_password: boolean;
  }
}

export async function buildServer(
  config: AppConfig | undefined,
  authService: AuthService,
  ldapService: LdapService,
  sessionStore: SqliteSessionStore,
  gitLabClient?: GitLabClient
): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: {
      level: config?.app.log_level ?? process.env.LOG_LEVEL ?? 'info',
      // Redact sensitive fields so secrets never appear in logs
      redact: [
        'req.headers.authorization',
        'req.headers["x-gitlab-token"]',
        'req.body.password',
        'req.body.current_password',
        'req.body.new_password',
        'req.body.token',
      ],
    },
  });

  // --- Session Middleware ---
  // Must register @fastify/cookie before @fastify/session
  await fastify.register(fastifyCookie);

  // Determine session secret
  let sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    fastify.log.warn(
      'SESSION_SECRET not set — using temporary secret. Sessions will not survive restart. ' +
      'Set SESSION_SECRET in .env (min 32 chars, generate with: openssl rand -hex 32)'
    );
  }

  const sessionDurationMs = (config?.session.duration_minutes ?? 120) * 60 * 1000;

  await fastify.register(fastifySession, {
    secret: sessionSecret,
    rolling: true,         // Sliding expiry — resets timer on each request
    cookieName: 'sid',
    cookie: {
      secure: false,       // HTTP only (nginx serves HTTP at port 80 — set 'auto' when HTTPS added)
      httpOnly: true,
      sameSite: 'lax',
      maxAge: sessionDurationMs,
    },
    store: sessionStore,
    saveUninitialized: false,
  });

  // --- Monitoring services (only when gitLabClient is available) ---
  let storageScanner: StorageScanner | undefined;
  let sidekiqMonitor: SidekiqMonitor | undefined;
  let cleanupExecutor: CleanupExecutor | undefined;
  let artifactLoader: ArtifactLoader | undefined;

  if (gitLabClient) {
    storageScanner = new StorageScanner(gitLabClient);
    sidekiqMonitor = new SidekiqMonitor(gitLabClient);
    cleanupExecutor = new CleanupExecutor(gitLabClient);
    artifactLoader = new ArtifactLoader(gitLabClient);
  }

  // --- Routes ---
  await fastify.register(healthRoutes, { sessionStore });

  // Public app config — exposes non-sensitive runtime info to the frontend.
  // Returns gitlab_url so the frontend can construct deep links into GitLab.
  fastify.get('/api/app-config', async (_request, reply) => {
    return reply.send({
      gitlab_url: config?.gitlab?.base_url ?? null,
    });
  });

  if (config) {
    await fastify.register(authRoutes, {
      config,
      authService,
      ldapService,
      sessionStore,
    });
  }

  // Register admin routes (prefix /api/admin) — guarded by requireAdmin hook inside plugin
  await fastify.register(adminRoutes, {
    prefix: '/api/admin',
    gitLabClient,
    protectedAdminUsername: config?.admin.username,
    sessionStore,
    storageScanner,
    sidekiqMonitor,
    cleanupExecutor,
    artifactLoader,
  });

  // Register user-facing monitoring summary (any authenticated user)
  // Provides lightweight storage aggregate for Health Bar — non-admin safe
  if (storageScanner) {
    await fastify.register(monitoringSummaryRoutes, {
      prefix: '/api/monitoring',
      storageScanner,
    });
  }

  // Register user-facing action routes (prefix /api/actions) — guarded by requireAuth inside plugin
  await fastify.register(actionRoutes, {
    prefix: '/api/actions',
    gitLabClient,
  });

  // Register MR monitoring routes (prefix /api/mr) — guarded by requireMrMonitoring inside plugin
  // Only available when gitLabClient is configured
  if (gitLabClient) {
    const mrService = new MrService(gitLabClient);
    const dependencyDashboardService = new DependencyDashboardService(gitLabClient);
    await fastify.register(mrRoutes, {
      prefix: '/api/mr',
      gitLabClient,
      mrService,
      dependencyDashboardService,
    });
  }

  // Start pipeline poller when server is ready; stop it when server closes.
  // startPipelinePoller returns a stop() function that clears both the poll
  // timer and the SSE sweep timer.
  let stopPoller: (() => void) | undefined;
  fastify.addHook('onReady', async () => {
    if (gitLabClient) {
      const intervalMs = (config?.gitlab?.polling_interval_seconds ?? 30) * 1000;
      stopPoller = startPipelinePoller(gitLabClient, intervalMs);
    }
  });
  fastify.addHook('onClose', async () => {
    cleanupExecutor?.abort();
    stopPoller?.();
    // Stop the session store prune timer so it does not keep the process alive
    sessionStore.stop();
  });

  return fastify;
}

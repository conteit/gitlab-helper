import type { FastifyInstance } from 'fastify';
import { GitLabApiError } from '../../gitlab/client.js';
import type { StorageScanner } from '../../services/storage-scanner.js';
import type { SidekiqMonitor } from '../../services/sidekiq-monitor.js';
import type { CleanupExecutor, CleanupSseClient } from '../../services/cleanup-executor.js';
import type { ArtifactLoader } from '../../services/artifact-loader.js';

interface MonitoringRouteOpts {
  storageScanner: StorageScanner;
  sidekiqMonitor: SidekiqMonitor;
  cleanupExecutor: CleanupExecutor;
  artifactLoader?: ArtifactLoader;
}

interface CleanupStartBody {
  projectId: number;
  projectName: string;
  jobIds: number[];
}

export async function monitoringRoutes(
  fastify: FastifyInstance,
  opts: MonitoringRouteOpts
): Promise<void> {
  // GET /monitoring/config — Returns instance configuration values for the frontend.
  // Currently exposes storageLimitBytes derived from STORAGE_LIMIT_GB env var.
  // Optional: set STORAGE_LIMIT_GB to a positive integer (GB) to show budget utilization.
  fastify.get('/config', async (_request, reply) => {
    const raw = process.env.STORAGE_LIMIT_GB;
    const limitGB = parseInt(raw ?? '', 10);
    const storageLimitBytes =
      Number.isInteger(limitGB) && limitGB > 0
        ? limitGB * 1024 * 1024 * 1024
        : null;
    return reply.send({ success: true, data: { storageLimitBytes } });
  });

  // GET /monitoring/sidekiq — Sidekiq compound metrics
  fastify.get('/sidekiq', async (_request, reply) => {
    try {
      const data = await opts.sidekiqMonitor.getCompoundMetrics();
      return reply.send({ success: true, data });
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply
          .status(err.status >= 400 && err.status < 600 ? err.status : 502)
          .send({ success: false, error: err.message });
      }
      return reply.status(502).send({ success: false, error: 'Failed to reach GitLab' });
    }
  });

  // GET /monitoring/storage/projects — paginated project storage statistics
  fastify.get('/storage/projects', async (_request, reply) => {
    try {
      const data = await opts.storageScanner.getAllProjects();
      return reply.send({ success: true, data });
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply
          .status(err.status >= 400 && err.status < 600 ? err.status : 502)
          .send({ success: false, error: err.message });
      }
      return reply.status(502).send({ success: false, error: 'Failed to reach GitLab' });
    }
  });

  // GET /monitoring/storage/projects/:id — single project storage stats
  fastify.get<{ Params: { id: string } }>('/storage/projects/:id', async (request, reply) => {
    const projectId = parseInt(request.params.id, 10);
    if (isNaN(projectId) || projectId <= 0) {
      return reply.status(400).send({ success: false, error: 'Invalid project id' });
    }

    try {
      const data = await opts.storageScanner.getProjectStats(projectId);
      return reply.send({ success: true, data });
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply
          .status(err.status >= 400 && err.status < 600 ? err.status : 502)
          .send({ success: false, error: err.message });
      }
      return reply.status(502).send({ success: false, error: 'Failed to reach GitLab' });
    }
  });

  // GET /monitoring/cleanup/status — Check if a cleanup is currently active
  fastify.get('/cleanup/status', async (_request, reply) => {
    if (!opts.cleanupExecutor.isActive()) {
      return reply.send({ active: false });
    }
    const ctx = opts.cleanupExecutor.getActiveCleanupContext()!;
    return reply.send({
      active: true,
      projectId: ctx.projectId,
      projectName: ctx.projectName,
      startedAt: ctx.startedAt.toISOString(),
      elapsedSeconds: Math.floor((Date.now() - ctx.startedAt.getTime()) / 1000),
    });
  });

  // POST /monitoring/cleanup/start — Initiates a cleanup operation (fire-and-forget)
  fastify.post<{ Body: CleanupStartBody }>('/cleanup/start', async (request, reply) => {
    const { projectId, projectName, jobIds } = request.body ?? {};

    // Input validation
    if (
      !Number.isInteger(projectId) ||
      projectId <= 0
    ) {
      return reply.status(400).send({ success: false, error: 'projectId must be a positive integer' });
    }
    if (typeof projectName !== 'string' || projectName.trim() === '') {
      return reply.status(400).send({ success: false, error: 'projectName must be a non-empty string' });
    }
    if (
      !Array.isArray(jobIds) ||
      jobIds.length === 0 ||
      !jobIds.every((id) => Number.isInteger(id) && id > 0)
    ) {
      return reply
        .status(400)
        .send({ success: false, error: 'jobIds must be a non-empty array of positive integers' });
    }

    // Concurrency check
    if (opts.cleanupExecutor.isActive()) {
      const active = opts.cleanupExecutor.getActiveCleanupContext()!;
      const elapsedSeconds = Math.floor((Date.now() - active.startedAt.getTime()) / 1000);
      return reply.status(409).send({
        success: false,
        error: 'A cleanup operation is already running',
        activeCleanup: {
          projectId: active.projectId,
          projectName: active.projectName,
          startedBy: active.startedBy,
          startedAt: active.startedAt.toISOString(),
          elapsedSeconds,
        },
      });
    }

    // Fire and forget — progress streamed via SSE
    opts.cleanupExecutor.start({
      projectId,
      projectName: projectName.trim(),
      jobIds,
      startedBy: request.session.user_id,
    }).catch((err: unknown) => {
      fastify.log.error({ err }, '[cleanup] Unhandled error in CleanupExecutor.start()');
    });

    return reply.status(202).send({ success: true, message: 'Cleanup started' });
  });

  // POST /monitoring/cleanup/abort — Aborts the running cleanup
  fastify.post('/cleanup/abort', async (_request, reply) => {
    const aborted = opts.cleanupExecutor.abort();
    if (aborted) {
      return reply.status(200).send({ success: true, message: 'Cleanup abort requested' });
    }
    return reply.status(404).send({ success: false, error: 'No active cleanup to abort' });
  });

  // GET /monitoring/cleanup/stream — SSE endpoint for cleanup progress events
  fastify.get('/cleanup/stream', async (_request, reply) => {
    const raw = reply.raw;

    // Take over the response — Fastify won't touch it after this
    reply.hijack();

    // Send SSE headers immediately
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    raw.write(':ok\n\n');

    let cleaned = false;
    const doCleanup = (): void => {
      if (cleaned) return;
      cleaned = true;
      clearInterval(heartbeat);
      opts.cleanupExecutor.unsubscribe(client);
    };

    const client: CleanupSseClient = {
      sendEvent(eventName: string, data: unknown): boolean {
        if (raw.destroyed || !raw.writable) return false;
        try {
          const json = JSON.stringify(data);
          return raw.write(`event: ${eventName}\ndata: ${json}\n\n`);
        } catch {
          return false;
        }
      },
      close(): void {
        doCleanup();
        if (!raw.destroyed) raw.end();
      },
    };

    opts.cleanupExecutor.subscribe(client);

    // Heartbeat every 30s to keep the connection alive through proxies
    // eslint-disable-next-line prefer-const
    let heartbeat: NodeJS.Timeout;
    heartbeat = setInterval(() => {
      if (raw.destroyed || !raw.writable) {
        doCleanup();
        return;
      }
      try {
        raw.write(':  \n\n');
      } catch {
        doCleanup();
      }
    }, 30_000);

    // Clean up on disconnect
    raw.on('close', () => {
      doCleanup();
    });
  });

  // GET /monitoring/artifacts/:projectId — streams job artifact data as NDJSON
  // Emits: { type: 'batch', jobs: GitLabJob[] }, { type: 'done', totalFetched: number },
  //        { type: 'error', message: string }
  fastify.get<{ Params: { projectId: string } }>('/artifacts/:projectId', async (request, reply) => {
    const projectId = parseInt(request.params.projectId, 10);
    if (isNaN(projectId) || projectId <= 0) {
      return reply.status(400).send({ success: false, error: 'Invalid projectId: must be a positive integer' });
    }

    if (!opts.artifactLoader) {
      return reply.status(501).send({ success: false, error: 'GitLab is not configured' });
    }

    const raw = reply.raw;
    reply.hijack();

    raw.writeHead(200, {
      'Content-Type': 'application/x-ndjson',
      'Transfer-Encoding': 'chunked',
      'Cache-Control': 'no-cache',
    });

    let totalFetched = 0;
    try {
      for await (const batch of opts.artifactLoader.getProjectJobs(projectId)) {
        totalFetched += batch.length;
        raw.write(JSON.stringify({ type: 'batch', jobs: batch }) + '\n');
      }
      raw.write(JSON.stringify({ type: 'done', totalFetched }) + '\n');
    } catch (err) {
      raw.write(JSON.stringify({ type: 'error', message: String(err) }) + '\n');
    } finally {
      raw.end();
    }
  });
}

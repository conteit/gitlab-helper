import type { FastifyInstance } from 'fastify';
import { GitLabApiError } from '../../gitlab/client.js';
import type { StorageScanner } from '../../services/storage-scanner.js';
import type { SidekiqMonitor } from '../../services/sidekiq-monitor.js';
import type { CleanupExecutor } from '../../services/cleanup-executor.js';

interface MonitoringRouteOpts {
  storageScanner: StorageScanner;
  sidekiqMonitor: SidekiqMonitor;
  cleanupExecutor: CleanupExecutor; // Used by Plan 03 routes; accepted now for wiring
}

export async function monitoringRoutes(
  fastify: FastifyInstance,
  opts: MonitoringRouteOpts
): Promise<void> {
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
}

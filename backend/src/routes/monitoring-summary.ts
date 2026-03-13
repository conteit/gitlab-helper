import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../middleware/require-auth.js';
import type { StorageScanner } from '../services/storage-scanner.js';
import { GitLabApiError } from '../gitlab/client.js';

interface MonitoringSummaryOpts {
  storageScanner: StorageScanner;
}

export async function monitoringSummaryRoutes(
  fastify: FastifyInstance,
  opts: MonitoringSummaryOpts
): Promise<void> {
  // All routes require authentication (any user, not just admin)
  fastify.addHook('preHandler', requireAuth);

  // GET /storage-summary — lightweight aggregate for Health Bar gauge
  // Returns total storage bytes and project count only (no per-project breakdown)
  fastify.get('/storage-summary', async (_request, reply) => {
    try {
      const projects = await opts.storageScanner.getAllProjects();
      const totalBytes = projects.reduce((sum, p) => sum + (p.statistics?.storage_size ?? 0), 0);
      return reply.send({
        success: true,
        data: {
          totalBytes,
          projectCount: projects.length,
          lastScannedAt: new Date().toISOString(),
        },
      });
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

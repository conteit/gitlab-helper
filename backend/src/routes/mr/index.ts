import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireMrMonitoring } from '../../middleware/require-mr-monitoring.js';
import { GitLabApiError } from '../../gitlab/client.js';
import { BodySizeLimitError } from '../../services/dependency-dashboard-service.js';
import type { GitLabClient } from '../../gitlab/client.js';
import type { MrService } from '../../services/mr-service.js';
import type { DependencyDashboardService } from '../../services/dependency-dashboard-service.js';

const unlockBodySchema = z.object({
  projectId: z.number().int().positive(),
  issueIid: z.number().int().positive(),
  mrIidsToUnlock: z.array(z.number().int().positive()).min(1),
});

export async function mrRoutes(
  fastify: FastifyInstance,
  opts: {
    gitLabClient: GitLabClient;
    mrService: MrService;
    dependencyDashboardService: DependencyDashboardService;
  }
): Promise<void> {
  // Gate all /api/mr routes: authenticated users when MR monitoring is enabled,
  // admin users always pass regardless of the enabled flag.
  fastify.addHook('preHandler', requireMrMonitoring);

  /**
   * GET /api/mr/summary
   * Returns aggregated MR counts per monitored project with Renovate vs standard breakdown.
   */
  fastify.get('/summary', async (_request, reply) => {
    try {
      const data = await opts.mrService.getSummary();
      return reply.send({ success: true, data });
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply.status(err.status).send({ success: false, error: err.message });
      }
      fastify.log.error(err, 'Unexpected error fetching MR summary');
      return reply.status(502).send({ success: false, error: 'Upstream error fetching MR data' });
    }
  });

  /**
   * GET /api/mr/projects/:id/mrs
   * Returns MR list for a single project with isRenovate classification.
   */
  fastify.get<{ Params: { id: string } }>('/projects/:id/mrs', async (request, reply) => {
    const id = parseInt(request.params.id, 10);
    if (isNaN(id) || id <= 0) {
      return reply.status(400).send({ success: false, error: 'Invalid project ID' });
    }

    try {
      const data = await opts.mrService.getProjectMrs(id);
      return reply.send({ success: true, data });
    } catch (err) {
      if (err instanceof GitLabApiError) {
        return reply.status(err.status).send({ success: false, error: err.message });
      }
      fastify.log.error(err, 'Unexpected error fetching project MRs');
      return reply.status(502).send({ success: false, error: 'Upstream error fetching MR data' });
    }
  });

  /**
   * PUT /api/mr/dependency-dashboard
   * Unlocks (ticks checkboxes) for specified MR IIDs in a Dependency Dashboard issue.
   */
  fastify.put('/dependency-dashboard', async (request, reply) => {
    const parseResult = unlockBodySchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply
        .status(400)
        .send({ success: false, error: 'Validation failed', details: parseResult.error.issues });
    }

    const { projectId, issueIid, mrIidsToUnlock } = parseResult.data;

    try {
      const data = await opts.dependencyDashboardService.unlock(
        projectId,
        issueIid,
        mrIidsToUnlock,
        request.session.user_id
      );
      return reply.send({ success: true, data });
    } catch (err) {
      if (err instanceof BodySizeLimitError) {
        return reply.status(422).send({ success: false, error: err.message });
      }
      if (err instanceof GitLabApiError) {
        return reply.status(err.status).send({ success: false, error: err.message });
      }
      fastify.log.error(err, 'Unexpected error unlocking dependency dashboard');
      return reply
        .status(502)
        .send({ success: false, error: 'Upstream error updating Dependency Dashboard' });
    }
  });
}

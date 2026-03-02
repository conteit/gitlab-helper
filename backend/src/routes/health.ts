import type { FastifyInstance } from 'fastify';
import { sqlite } from '../db/index.js';

const APP_VERSION = process.env.APP_VERSION ?? 'dev';

export async function healthRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/api/health', async (_request, reply) => {
    // Verify DB connectivity with a lightweight query
    try {
      sqlite.prepare('SELECT 1').get();
    } catch (err) {
      fastify.log.error({ err }, 'Health check: database not reachable');
      return reply.status(503).send({
        status: 'error',
        timestamp: new Date().toISOString(),
        error: 'Database unavailable',
      });
    }

    return reply.send({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: APP_VERSION,
    });
  });
}

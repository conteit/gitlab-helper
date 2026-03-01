import Fastify, { type FastifyInstance } from 'fastify';
import { healthRoutes } from './routes/health.js';

export async function buildServer(): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      // Redact sensitive fields so secrets never appear in logs
      redact: [
        'req.headers.authorization',
        'req.headers["x-gitlab-token"]',
        'req.body.password',
        'req.body.token',
      ],
    },
  });

  // Register routes
  await fastify.register(healthRoutes);

  return fastify;
}

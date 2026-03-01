import type { FastifyRequest, FastifyReply } from 'fastify';
import { requireAuth } from './require-auth.js';

export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);

  if (reply.sent) {
    return;
  }

  if (!request.session.is_admin) {
    return reply.status(403).send({ error: 'Forbidden' });
  }
}

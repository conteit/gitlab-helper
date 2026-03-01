import type { FastifyRequest, FastifyReply } from 'fastify';

const MUST_CHANGE_PASSWORD_EXEMPT_URLS = new Set([
  '/api/auth/change-password',
  '/api/auth/logout',
  '/api/auth/me',
]);

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.session.user_id) {
    return reply.status(401).send({ error: 'Unauthorized' });
  }

  if (
    request.session.must_change_password &&
    !MUST_CHANGE_PASSWORD_EXEMPT_URLS.has(request.url)
  ) {
    return reply.status(403).send({
      error: 'must_change_password',
      message: 'Password change required',
    });
  }
}

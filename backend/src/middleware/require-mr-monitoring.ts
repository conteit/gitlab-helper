import type { FastifyRequest, FastifyReply } from 'fastify';
import { eq } from 'drizzle-orm';
import { requireAuth } from './require-auth.js';
import { db } from '../db/index.js';
import { mrMonitoringSettings } from '../db/schema.js';

export async function requireMrMonitoring(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  await requireAuth(request, reply);

  if (reply.sent) {
    return;
  }

  // Admin bypass — admins always have access regardless of enabled flag
  if (request.session.is_admin) {
    return;
  }

  // Query singleton settings row
  const settings = db
    .select()
    .from(mrMonitoringSettings)
    .where(eq(mrMonitoringSettings.id, 1))
    .get();

  if (!settings?.enabled) {
    return reply.status(403).send({ error: 'MR Monitoring is not enabled' });
  }
}

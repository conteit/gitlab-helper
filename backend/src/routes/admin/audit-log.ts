import type { FastifyInstance } from 'fastify';
import { desc, lt, eq, gte, lte, like, and } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.js';
import { auditLog, users } from '../../db/schema.js';

const querySchema = z.object({
  cursor: z.string().regex(/^\d+$/).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
  user_id: z.string().regex(/^\d+$/).optional(),
  action_type: z.string().optional(),
  date_from: z.string().optional(),
  date_to: z.string().optional(),
});

export async function auditLogRoutes(fastify: FastifyInstance): Promise<void> {
  /**
   * GET /api/admin/audit-log — Paginated, filterable audit log with cursor-based pagination
   */
  fastify.get('/api/admin/audit-log', async (request, reply) => {
    const parsed = querySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Invalid query parameters', details: parsed.error.issues });
    }

    const { cursor, limit: limitStr, user_id, action_type, date_from, date_to } = parsed.data;

    const limit = Math.min(parseInt(limitStr ?? '50', 10), 100);

    const conditions: SQL[] = [];

    if (cursor) {
      conditions.push(lt(auditLog.id, parseInt(cursor, 10)));
    }
    if (user_id) {
      conditions.push(eq(auditLog.user_id, parseInt(user_id, 10)));
    }
    if (action_type) {
      conditions.push(like(auditLog.action, action_type + '%'));
    }
    if (date_from) {
      conditions.push(gte(auditLog.occurred_at, date_from));
    }
    if (date_to) {
      conditions.push(lte(auditLog.occurred_at, date_to));
    }

    const rows = await db
      .select({
        id: auditLog.id,
        occurred_at: auditLog.occurred_at,
        user_id: auditLog.user_id,
        username: users.username,
        action: auditLog.action,
        detail: auditLog.detail,
      })
      .from(auditLog)
      .leftJoin(users, eq(auditLog.user_id, users.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(auditLog.id))
      .limit(limit + 1); // Fetch one extra to detect hasMore

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? String(items[items.length - 1].id) : null;

    // Parse detail from JSON string to object
    const parsedItems = items.map((item) => ({
      ...item,
      detail: item.detail ? (() => {
        try {
          return JSON.parse(item.detail);
        } catch {
          return item.detail;
        }
      })() : null,
    }));

    return reply.send({ items: parsedItems, nextCursor, hasMore });
  });
}

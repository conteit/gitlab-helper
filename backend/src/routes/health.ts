import fs from 'fs';
import type { FastifyInstance } from 'fastify';
import { sqlite, getDbPath } from '../db/index.js';
import { countSseClients } from '../services/pipeline-poller.js';
import type { SqliteSessionStore } from '../auth/session-store.js';

const APP_VERSION = process.env.APP_VERSION ?? 'dev';

/** Get the size of a file in bytes, or -1 if it cannot be accessed. */
function fileSizeBytes(filePath: string): number {
  try {
    return fs.statSync(filePath).size;
  } catch {
    return -1;
  }
}

/** Convert bytes to megabytes string. */
function toMB(bytes: number): string {
  if (bytes < 0) return 'unavailable';
  return `${(bytes / 1024 / 1024).toFixed(2)}MB`;
}

export async function healthRoutes(
  fastify: FastifyInstance,
  opts: { sessionStore?: SqliteSessionStore } = {}
): Promise<void> {
  const { sessionStore } = opts;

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

  // GET /api/health/detailed — detailed runtime metrics for 24h monitoring.
  // Exposes memory, SSE client count, session count, and DB file sizes so
  // resource exhaustion can be diagnosed from logs or the health endpoint
  // without SSH access. Not behind auth — acceptable for internal deployments
  // where the port is not exposed externally (nginx only proxies /api/).
  fastify.get('/api/health/detailed', async (_request, reply) => {
    const mem = process.memoryUsage();
    const dbPath = getDbPath();
    const walPath = `${dbPath}-wal`;
    const shmPath = `${dbPath}-shm`;

    // SQLite page_count * page_size gives actual data size (excludes free pages)
    let dbPageSize = -1;
    let dbPageCount = -1;
    try {
      const pageSizeRow = sqlite.prepare('PRAGMA page_size').get() as { page_size: number } | undefined;
      const pageCountRow = sqlite.prepare('PRAGMA page_count').get() as { page_count: number } | undefined;
      dbPageSize = pageSizeRow?.page_size ?? -1;
      dbPageCount = pageCountRow?.page_count ?? -1;
    } catch {
      // Non-fatal — continue with -1 values
    }

    const dbFileSizeBytes = fileSizeBytes(dbPath);
    const walFileSizeBytes = fileSizeBytes(walPath);
    const shmFileSizeBytes = fileSizeBytes(shmPath);

    const sessionCount = sessionStore?.count() ?? -1;
    const sseClientCount = countSseClients();

    const uptime = process.uptime();
    const uptimeHours = (uptime / 3600).toFixed(2);

    return reply.send({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: APP_VERSION,
      uptime: {
        seconds: Math.floor(uptime),
        hours: uptimeHours,
      },
      memory: {
        heapUsed: toMB(mem.heapUsed),
        heapTotal: toMB(mem.heapTotal),
        rss: toMB(mem.rss),
        external: toMB(mem.external),
        arrayBuffers: toMB(mem.arrayBuffers),
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
        rssBytes: mem.rss,
      },
      sse: {
        activeClients: sseClientCount,
      },
      sessions: {
        count: sessionCount,
      },
      database: {
        path: dbPath,
        fileSizeBytes: dbFileSizeBytes,
        fileSize: toMB(dbFileSizeBytes),
        walFileSizeBytes: walFileSizeBytes,
        walFileSize: toMB(walFileSizeBytes),
        shmFileSizeBytes: shmFileSizeBytes,
        pageSize: dbPageSize,
        pageCount: dbPageCount,
        estimatedDataSize: dbPageSize > 0 && dbPageCount > 0
          ? toMB(dbPageSize * dbPageCount)
          : 'unavailable',
      },
    });
  });
}

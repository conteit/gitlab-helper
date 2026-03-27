import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the db module to control what settings are returned
vi.mock('../db/index.js', () => ({
  db: {
    select: vi.fn(),
  },
}));

// Mock require-auth so we can control its behavior in tests
vi.mock('./require-auth.js', () => ({
  requireAuth: vi.fn(),
}));

import { requireAuth } from './require-auth.js';
import { requireMrMonitoring } from './require-mr-monitoring.js';
import { db } from '../db/index.js';

const mockRequireAuth = vi.mocked(requireAuth);
const mockDb = vi.mocked(db);

function makeRequest(session: Record<string, unknown>, url = '/api/mr/something') {
  return { session, url } as unknown as import('fastify').FastifyRequest;
}

function makeReply(sent = false) {
  const reply = {
    sent,
    _status: 200,
    _body: null as unknown,
    status(code: number) { this._status = code; return this; },
    send(body: unknown) { this._body = body; this.sent = true; return this; },
  };
  return reply;
}

function setupDbMock(enabled: number | undefined) {
  const getMock = vi.fn().mockReturnValue(
    enabled !== undefined ? { id: 1, enabled } : undefined
  );
  const whereMock = vi.fn().mockReturnValue({ get: getMock });
  const fromMock = vi.fn().mockReturnValue({ where: whereMock });
  (mockDb.select as ReturnType<typeof vi.fn>).mockReturnValue({ from: fromMock });
}

describe('requireMrMonitoring middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when no session user_id (requireAuth rejects)', async () => {
    mockRequireAuth.mockImplementation(async (_req, reply) => {
      const r = reply as unknown as ReturnType<typeof makeReply>;
      r._status = 401;
      r._body = { error: 'Unauthorized' };
      r.sent = true;
    });

    const request = makeRequest({});
    const reply = makeReply();
    await requireMrMonitoring(request, reply as unknown as import('fastify').FastifyReply);

    expect(reply._status).toBe(401);
    expect(mockRequireAuth).toHaveBeenCalledOnce();
    // DB should not be queried when auth fails
    expect(mockDb.select).not.toHaveBeenCalled();
  });

  it('admin user bypasses enabled check when MR monitoring is disabled (enabled=0)', async () => {
    mockRequireAuth.mockResolvedValue(undefined);
    setupDbMock(0);

    const request = makeRequest({ user_id: 1, is_admin: 1 });
    const reply = makeReply();
    await requireMrMonitoring(request, reply as unknown as import('fastify').FastifyReply);

    // Admin bypasses — no 403 sent
    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });

  it('admin user passes when MR monitoring is enabled (enabled=1)', async () => {
    mockRequireAuth.mockResolvedValue(undefined);
    setupDbMock(1);

    const request = makeRequest({ user_id: 1, is_admin: 1 });
    const reply = makeReply();
    await requireMrMonitoring(request, reply as unknown as import('fastify').FastifyReply);

    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });

  it('non-admin user gets 403 when MR monitoring is disabled (enabled=0)', async () => {
    mockRequireAuth.mockResolvedValue(undefined);
    setupDbMock(0);

    const request = makeRequest({ user_id: 2, is_admin: 0 });
    const reply = makeReply();
    await requireMrMonitoring(request, reply as unknown as import('fastify').FastifyReply);

    expect(reply._status).toBe(403);
    expect((reply._body as Record<string, unknown>).error).toBe('MR Monitoring is not enabled');
  });

  it('non-admin user passes when MR monitoring is enabled (enabled=1)', async () => {
    mockRequireAuth.mockResolvedValue(undefined);
    setupDbMock(1);

    const request = makeRequest({ user_id: 2, is_admin: 0 });
    const reply = makeReply();
    await requireMrMonitoring(request, reply as unknown as import('fastify').FastifyReply);

    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });
});

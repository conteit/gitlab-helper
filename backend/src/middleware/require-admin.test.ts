import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock require-auth so we can control its behavior in tests
vi.mock('./require-auth.js', () => ({
  requireAuth: vi.fn(),
}));

import { requireAuth } from './require-auth.js';
import { requireAdmin } from './require-admin.js';

const mockRequireAuth = vi.mocked(requireAuth);

function makeRequest(session: Record<string, unknown>) {
  return { session } as unknown as import('fastify').FastifyRequest;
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

describe('requireAdmin middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when no session user_id (requireAuth rejects)', async () => {
    // requireAuth sends 401 and marks reply.sent
    mockRequireAuth.mockImplementation(async (_req, reply) => {
      (reply as unknown as ReturnType<typeof makeReply>)._status = 401;
      (reply as unknown as ReturnType<typeof makeReply>)._body = { error: 'Unauthorized' };
      (reply as unknown as ReturnType<typeof makeReply>).sent = true;
    });

    const request = makeRequest({});
    const reply = makeReply();
    await requireAdmin(request, reply as unknown as import('fastify').FastifyReply);

    expect(reply._status).toBe(401);
    expect(mockRequireAuth).toHaveBeenCalledOnce();
  });

  it('returns 403 when session.is_admin is false', async () => {
    // requireAuth passes through (does not set reply.sent)
    mockRequireAuth.mockResolvedValue(undefined);

    const request = makeRequest({ user_id: 1, is_admin: 0 });
    const reply = makeReply();
    await requireAdmin(request, reply as unknown as import('fastify').FastifyReply);

    expect(reply._status).toBe(403);
    expect((reply._body as Record<string, unknown>).error).toBe('Forbidden');
  });

  it('passes through when session.is_admin is true', async () => {
    mockRequireAuth.mockResolvedValue(undefined);

    const request = makeRequest({ user_id: 1, is_admin: 1 });
    const reply = makeReply();
    await requireAdmin(request, reply as unknown as import('fastify').FastifyReply);

    // Status should be untouched (200 default), body null
    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });
});

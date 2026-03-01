import { describe, it, expect, vi } from 'vitest';
import { requireAuth } from './require-auth.js';

function makeRequest(session: Record<string, unknown>, url = '/api/some/route') {
  return { session, url } as unknown as import('fastify').FastifyRequest;
}

function makeReply() {
  const reply = {
    _status: 200,
    _body: null as unknown,
    status(code: number) { this._status = code; return this; },
    send(body: unknown) { this._body = body; return this; },
  };
  return reply;
}

describe('requireAuth middleware', () => {
  it('returns 401 when no session user_id', async () => {
    const request = makeRequest({});
    const reply = makeReply();
    await requireAuth(request, reply as unknown as import('fastify').FastifyReply);
    expect(reply._status).toBe(401);
    expect((reply._body as Record<string, unknown>).error).toBe('Unauthorized');
  });

  it('passes through when session is valid and must_change_password is false', async () => {
    const request = makeRequest({ user_id: 1, must_change_password: false });
    const reply = makeReply();
    await requireAuth(request, reply as unknown as import('fastify').FastifyReply);
    expect(reply._status).toBe(200); // unchanged — not called
    expect(reply._body).toBeNull();
  });

  it('returns 403 with must_change_password error when flag is true and not on exempt routes', async () => {
    const request = makeRequest({ user_id: 1, must_change_password: true }, '/api/actions');
    const reply = makeReply();
    await requireAuth(request, reply as unknown as import('fastify').FastifyReply);
    expect(reply._status).toBe(403);
    expect((reply._body as Record<string, unknown>).error).toBe('must_change_password');
  });

  it('passes through must_change_password on /api/auth/change-password', async () => {
    const request = makeRequest({ user_id: 1, must_change_password: true }, '/api/auth/change-password');
    const reply = makeReply();
    await requireAuth(request, reply as unknown as import('fastify').FastifyReply);
    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });

  it('passes through must_change_password on /api/auth/logout', async () => {
    const request = makeRequest({ user_id: 1, must_change_password: true }, '/api/auth/logout');
    const reply = makeReply();
    await requireAuth(request, reply as unknown as import('fastify').FastifyReply);
    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });

  it('passes through must_change_password on /api/auth/me', async () => {
    const request = makeRequest({ user_id: 1, must_change_password: true }, '/api/auth/me');
    const reply = makeReply();
    await requireAuth(request, reply as unknown as import('fastify').FastifyReply);
    expect(reply._status).toBe(200);
    expect(reply._body).toBeNull();
  });
});

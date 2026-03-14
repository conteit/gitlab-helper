import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { SqliteSessionStore } from './session-store.js';

let db: InstanceType<typeof Database>;
let store: SqliteSessionStore;

beforeEach(() => {
  db = new Database(':memory:');
  // Create the sessions table as the migration would
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      user_id INTEGER,
      expires TEXT NOT NULL,
      data TEXT NOT NULL
    );
  `);
  store = new SqliteSessionStore(db);
});

afterEach(() => {
  db.close();
});

describe('SqliteSessionStore.set and get', () => {
  it('stores and retrieves a session', async () => {
    const session = { user_id: 1, cookie: { _expires: new Date(Date.now() + 60 * 60 * 1000) } };
    await new Promise<void>((resolve, reject) =>
      store.set('sid1', session as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    const retrieved = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid1', (err, s) => err ? reject(err) : resolve(s))
    );
    expect(retrieved).not.toBeNull();
    expect((retrieved as Record<string, unknown>).user_id).toBe(1);
  });

  it('returns null for expired sessions', async () => {
    const session = { user_id: 1, cookie: { _expires: new Date(Date.now() - 1000) } };
    await new Promise<void>((resolve, reject) =>
      store.set('sid2', session as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    const retrieved = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid2', (err, s) => err ? reject(err) : resolve(s))
    );
    expect(retrieved).toBeNull();
  });

  it('returns null for non-existent session', async () => {
    const retrieved = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('nonexistent', (err, s) => err ? reject(err) : resolve(s))
    );
    expect(retrieved).toBeNull();
  });
});

describe('SqliteSessionStore.destroy', () => {
  it('removes a session by sid', async () => {
    const session = { user_id: 1, cookie: { _expires: new Date(Date.now() + 60 * 60 * 1000) } };
    await new Promise<void>((resolve, reject) =>
      store.set('sid3', session as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    await new Promise<void>((resolve, reject) =>
      store.destroy('sid3', (err) => err ? reject(err) : resolve())
    );

    const retrieved = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid3', (err, s) => err ? reject(err) : resolve(s))
    );
    expect(retrieved).toBeNull();
  });
});

describe('SqliteSessionStore.destroyByUserId', () => {
  it('removes all sessions for a given user_id', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const session1 = { user_id: 42, cookie: { _expires: future } };
    const session2 = { user_id: 42, cookie: { _expires: future } };
    const session3 = { user_id: 99, cookie: { _expires: future } };

    await new Promise<void>((resolve, reject) =>
      store.set('sid-a', session1 as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );
    await new Promise<void>((resolve, reject) =>
      store.set('sid-b', session2 as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );
    await new Promise<void>((resolve, reject) =>
      store.set('sid-c', session3 as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    store.destroyByUserId(42);

    const r1 = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid-a', (err, s) => err ? reject(err) : resolve(s))
    );
    const r2 = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid-b', (err, s) => err ? reject(err) : resolve(s))
    );
    const r3 = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid-c', (err, s) => err ? reject(err) : resolve(s))
    );

    expect(r1).toBeNull();
    expect(r2).toBeNull();
    expect(r3).not.toBeNull(); // user 99 sessions not affected
  });
});

describe('SqliteSessionStore.pruneExpired', () => {
  it('removes expired sessions and leaves active ones intact', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const past = new Date(Date.now() - 1000);
    const activeSession = { user_id: 1, cookie: { _expires: future } };
    const expiredSession = { user_id: 2, cookie: { _expires: past } };

    await new Promise<void>((resolve, reject) =>
      store.set('sid-active', activeSession as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );
    await new Promise<void>((resolve, reject) =>
      store.set('sid-expired', expiredSession as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    const pruned = store.pruneExpired();
    expect(pruned).toBe(1);

    // Active session still retrievable
    const active = await new Promise<Record<string, unknown> | null>((resolve, reject) =>
      store.get('sid-active', (err, s) => err ? reject(err) : resolve(s))
    );
    expect(active).not.toBeNull();

    // Expired session gone from DB (not just from get() which does a runtime check)
    const row = db.prepare('SELECT sid FROM sessions WHERE sid = ?').get('sid-expired');
    expect(row).toBeUndefined();
  });

  it('returns 0 when no expired sessions exist', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const activeSession = { user_id: 1, cookie: { _expires: future } };
    await new Promise<void>((resolve, reject) =>
      store.set('sid-only', activeSession as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    const pruned = store.pruneExpired();
    expect(pruned).toBe(0);
  });
});

describe('SqliteSessionStore.count', () => {
  it('returns 0 for an empty store', () => {
    expect(store.count()).toBe(0);
  });

  it('counts all sessions including expired ones', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const past = new Date(Date.now() - 1000);
    const s1 = { user_id: 1, cookie: { _expires: future } };
    const s2 = { user_id: 2, cookie: { _expires: past } };

    await new Promise<void>((resolve, reject) =>
      store.set('count-sid-1', s1 as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );
    await new Promise<void>((resolve, reject) =>
      store.set('count-sid-2', s2 as Record<string, unknown>, (err) => err ? reject(err) : resolve())
    );

    // count() reports raw DB rows including expired (gives true picture of table growth)
    expect(store.count()).toBe(2);

    store.pruneExpired();
    expect(store.count()).toBe(1);
  });
});

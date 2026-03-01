import type { Database, Statement } from 'better-sqlite3';
import { EventEmitter } from 'events';

// Use the same callback types as @fastify/session expects
type Callback = (err?: Error) => void;
// The session parameter type is intentionally loose for JSON serialization compatibility
// @fastify/session will validate the actual session structure
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SessionData = any;
type GetCallback = (err: Error | null, session: SessionData | null) => void;

export class SqliteSessionStore extends EventEmitter {
  private set_stmt: Statement;
  private get_stmt: Statement;
  private destroy_stmt: Statement;
  private destroy_by_user_stmt: Statement;

  constructor(db: Database) {
    super();

    // Cleanup expired sessions on startup (good hygiene for small user bases)
    db.exec(`DELETE FROM sessions WHERE expires < datetime('now')`);

    this.set_stmt = db.prepare(
      `INSERT INTO sessions (sid, user_id, expires, data)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET
         user_id = excluded.user_id,
         data = excluded.data,
         expires = excluded.expires`
    );
    this.get_stmt = db.prepare(`SELECT data, expires FROM sessions WHERE sid = ?`);
    this.destroy_stmt = db.prepare(`DELETE FROM sessions WHERE sid = ?`);
    this.destroy_by_user_stmt = db.prepare(`DELETE FROM sessions WHERE user_id = ?`);
  }

  set(sid: string, session: SessionData, callback: Callback): void {
    try {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      const cookieExpires = session?.cookie?._expires as Date | undefined;
      const expires = cookieExpires instanceof Date
        ? cookieExpires.toISOString()
        : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      const userId = (session?.user_id as number | null) ?? null;
      this.set_stmt.run(sid, userId, expires, JSON.stringify(session));
      callback();
    } catch (err) {
      callback(err as Error);
    }
  }

  get(sid: string, callback: GetCallback): void {
    try {
      const row = this.get_stmt.get(sid) as { data: string; expires: string } | undefined;
      if (!row) return callback(null, null);
      if (new Date() >= new Date(row.expires)) return callback(null, null);
      callback(null, JSON.parse(row.data) as SessionData);
    } catch (err) {
      callback(err as Error, null);
    }
  }

  destroy(sid: string, callback: Callback): void {
    try {
      this.destroy_stmt.run(sid);
      callback();
    } catch (err) {
      callback(err as Error);
    }
  }

  /** Invalidate all sessions for a user (called on password reset). Synchronous — uses better-sqlite3 sync API. */
  destroyByUserId(userId: number): void {
    this.destroy_by_user_stmt.run(userId);
  }
}

import type { Database } from 'better-sqlite3';
import { EventEmitter } from 'events';

type SessionData = Record<string, unknown>;
type Callback = (err?: Error) => void;
type GetCallback = (err: Error | null, session: SessionData | null) => void;

export class SqliteSessionStore extends EventEmitter {
  private set_stmt: ReturnType<Database['prepare']>;
  private get_stmt: ReturnType<Database['prepare']>;
  private destroy_stmt: ReturnType<Database['prepare']>;
  private destroy_by_user_stmt: ReturnType<Database['prepare']>;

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
      const cookieExpires = (session.cookie as { _expires?: Date } | undefined)?._expires;
      const expires = cookieExpires instanceof Date
        ? cookieExpires.toISOString()
        : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      const userId = (session as { user_id?: number | null }).user_id ?? null;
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

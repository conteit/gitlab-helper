import type { Database, Statement } from 'better-sqlite3';
import { EventEmitter } from 'events';

// Use the same callback types as @fastify/session expects
type Callback = (err?: Error) => void;
// The session parameter type is intentionally loose for JSON serialization compatibility
// @fastify/session will validate the actual session structure
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SessionData = any;
type GetCallback = (err: Error | null, session: SessionData | null) => void;

// How often to prune expired sessions from the DB.
// rolling:true causes a DB write on every authenticated request to refresh the expiry,
// so expired rows accumulate continuously between server restarts. A periodic cleanup
// prevents unbounded table growth that would otherwise require a restart to clear.
const SESSION_PRUNE_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

export class SqliteSessionStore extends EventEmitter {
  private set_stmt: Statement;
  private get_stmt: Statement;
  private destroy_stmt: Statement;
  private destroy_by_user_stmt: Statement;
  private count_stmt: Statement;
  private prune_stmt: Statement;
  private pruneTimer: NodeJS.Timeout | undefined;

  constructor(db: Database) {
    super();

    // Cleanup expired sessions on startup.
    // Use strftime with ISO 8601 format to match how expires is stored (e.g. '2026-03-07T12:00:00.000Z').
    // datetime('now') returns '2026-03-07 12:00:00' (space separator, no Z) which compares
    // as GREATER than ISO strings in SQLite string comparison due to 'T' > ' ' in ASCII.
    // strftime('%Y-%m-%dT%H:%M:%fZ', 'now') produces the same format as stored values.
    db.exec(`DELETE FROM sessions WHERE expires < strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`);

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
    this.count_stmt = db.prepare(`SELECT COUNT(*) as count FROM sessions`);
    this.prune_stmt = db.prepare(`DELETE FROM sessions WHERE expires < strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`);

    // Schedule periodic pruning so expired sessions do not accumulate indefinitely.
    // rolling:true means every authenticated request upserts the session row; without
    // periodic pruning the sessions table grows without bound between restarts.
    this.pruneTimer = setInterval(() => {
      this.pruneExpired();
    }, SESSION_PRUNE_INTERVAL_MS);

    // Allow the process to exit without waiting for this timer
    this.pruneTimer.unref();
  }

  /** Remove all expired sessions. Called periodically and exposed for diagnostics. */
  pruneExpired(): number {
    try {
      const result = this.prune_stmt.run();
      const pruned = result.changes;
      if (pruned > 0) {
        console.log(`[session-store] Pruned ${pruned} expired session(s)`);
      }
      return pruned;
    } catch (err) {
      console.error('[session-store] Failed to prune expired sessions:', err);
      return 0;
    }
  }

  /** Count total sessions in the store (for diagnostics / health endpoint). */
  count(): number {
    try {
      const row = this.count_stmt.get() as { count: number } | undefined;
      return row?.count ?? 0;
    } catch {
      return -1;
    }
  }

  /** Stop the periodic prune timer (call on server shutdown). */
  stop(): void {
    if (this.pruneTimer) {
      clearInterval(this.pruneTimer);
      this.pruneTimer = undefined;
    }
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

import Database, { type Database as DatabaseType } from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import path from 'path';
import * as schema from './schema.js';

const dbPath = process.env.SQLITE_PATH ?? path.join(process.cwd(), 'data', 'app.db');

// Open the database — WAL mode and pragmas MUST be set before first query
export const sqlite: DatabaseType = new Database(dbPath);
sqlite.pragma('journal_mode = WAL');
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('busy_timeout = 5000');

// Cap WAL auto-checkpoint at 500 pages (~2MB) instead of the SQLite default of 1000.
// This keeps the WAL file small and ensures checkpoints happen frequently.
// Under disk pressure, the WAL can grow unboundedly if checkpoints are deferred;
// a lower threshold reduces the risk window.
sqlite.pragma('wal_autocheckpoint = 500');

export const db = drizzle({ client: sqlite, schema });

/** Return the DB file path for health/monitoring use. */
export function getDbPath(): string {
  return dbPath;
}

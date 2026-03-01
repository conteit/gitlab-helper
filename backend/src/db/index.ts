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

export const db = drizzle({ client: sqlite, schema });

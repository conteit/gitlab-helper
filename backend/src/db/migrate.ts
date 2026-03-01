import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sqlite } from './index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Ensure the migrations tracking table exists.
 */
function ensureMigrationsTable(): void {
  sqlite
    .prepare(
      `CREATE TABLE IF NOT EXISTS _migrations (
        name       TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      )`
    )
    .run();
}

/**
 * Return the set of already-applied migration names.
 */
function getAppliedMigrations(): Set<string> {
  const rows = sqlite.prepare('SELECT name FROM _migrations').all() as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
}

/**
 * Verify that the audit_log append-only triggers exist after migration.
 * Throws if they are missing — fast-fail to catch deployment issues early.
 */
function verifyAuditTriggers(): void {
  const rows = sqlite
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'trigger' AND tbl_name = 'audit_log'`
    )
    .all() as Array<{ name: string }>;

  const names = new Set(rows.map((r) => r.name));
  if (!names.has('audit_log_no_update') || !names.has('audit_log_no_delete')) {
    throw new Error(
      'audit_log append-only triggers are missing after migration. ' +
        'Check that 0002_audit_triggers.sql was applied correctly.'
    );
  }
}

/**
 * Run all pending SQL migrations from the migrations/ directory.
 * Files are applied in sorted (lexicographic) order and tracked in _migrations.
 */
export async function runMigrations(): Promise<void> {
  ensureMigrationsTable();
  const applied = getAppliedMigrations();

  const migrationsDir = path.join(__dirname, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    if (applied.has(file)) {
      continue; // Already applied
    }

    const sqlContent = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');

    // Execute all statements in the migration file
    sqlite.exec(sqlContent);

    // Record as applied
    sqlite.prepare('INSERT INTO _migrations (name) VALUES (?)').run(file);
    console.log(`Migration applied: ${file}`);
  }

  verifyAuditTriggers();
}

// Allow direct execution: tsx src/db/migrate.ts
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then(() => {
      console.log('Migrations complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

import crypto from 'crypto';
import { buildServer } from './server.js';
import { loadConfig, loadGitLabToken } from './config/index.js';
import { runMigrations } from './db/migrate.js';
import { db, sqlite } from './db/index.js';
import { users } from './db/schema.js';
import { eq } from 'drizzle-orm';
import { AuthService } from './auth/service.js';
import { LdapService } from './auth/ldap.js';
import { SqliteSessionStore } from './auth/session-store.js';
import { GitLabClient } from './gitlab/client.js';
import type { AppConfig } from './config/schema.js';

const PORT = parseInt(process.env.PORT ?? '3000', 10);
const HOST = '0.0.0.0';
const APP_VERSION = process.env.APP_VERSION ?? 'dev';

/**
 * Bootstrap the admin account on first startup.
 * If config.admin.username does not exist in DB, creates it with a random password
 * printed once to stdout (must_change_password=1).
 * If the username changes in config, ensures the new username has is_admin=1.
 */
async function bootstrapAdmin(config: AppConfig, authService: AuthService): Promise<void> {
  const adminUsername = config.admin.username.toLowerCase();

  const existingAdmin = db
    .select()
    .from(users)
    .where(eq(users.username, adminUsername))
    .get();

  if (!existingAdmin) {
    const randomPassword = crypto.randomBytes(16).toString('hex');
    const hash = await authService.hashPassword(randomPassword);

    db.insert(users).values({
      username: adminUsername,
      password_hash: hash,
      is_admin: 1,
      must_change_password: 1,
      auth_source: 'local',
    }).run();

    // Print once to stdout — matches Docker first-run credential pattern
    console.log('\n>>> ADMIN BOOTSTRAP <<<');
    console.log(`>>> username: "${adminUsername}"`);
    console.log(`>>> password: "${randomPassword}"`);
    console.log('>>> Change this password immediately after first login. <<<\n');
  } else if (!existingAdmin.is_admin) {
    // Promote to admin if config declares this username as admin but DB has is_admin=0
    db.update(users)
      .set({ is_admin: 1, updated_at: new Date().toISOString() })
      .where(eq(users.username, adminUsername))
      .run();
  }
}

async function main(): Promise<void> {
  // 1. Load config (required — throws on invalid or missing file)
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    // In development without a config.yaml, warn but continue
    if (process.env.NODE_ENV === 'production') {
      console.error('FATAL: Failed to load config.yaml:', err);
      process.exit(1);
    } else {
      console.warn('WARNING: config.yaml not found or invalid — running in dev mode without config');
      console.warn(String(err));
    }
  }

  // 2. Load GitLab token and create client (graceful fallback in dev)
  let gitLabClient: GitLabClient | undefined;
  if (config?.gitlab?.base_url) {
    try {
      const token = loadGitLabToken();
      gitLabClient = new GitLabClient(config.gitlab.base_url, token);
    } catch (err) {
      if (process.env.NODE_ENV === 'production') {
        console.error('FATAL: Failed to load GitLab token:', err);
        process.exit(1);
      } else {
        console.warn(
          'WARNING: GitLab token not available — set GITLAB_TOKEN_FILE or mount Docker secret'
        );
      }
    }
  } else {
    // No gitlab config section — warn in dev, skip GitLab features
    if (process.env.NODE_ENV !== 'production') {
      console.warn('WARNING: No gitlab.base_url in config — GitLab features disabled');
    }
  }

  // 3. Run database migrations
  await runMigrations();

  // 4. Create service instances
  const authService = new AuthService();
  const ldapService = new LdapService(
    config?.ldap ?? { enabled: false, username_attribute: 'sAMAccountName', display_name_attribute: 'cn' },
    authService
  );
  const sessionStore = new SqliteSessionStore(sqlite);

  // 5. Bootstrap admin account (requires migrations to have run first)
  if (config) {
    await bootstrapAdmin(config, authService);
  }

  // 6. Start server
  const server = await buildServer(config, authService, ldapService, sessionStore, gitLabClient);
  await server.listen({ port: PORT, host: HOST });

  // Suppress config in logs — only log the path, never the values
  if (config) {
    server.log.info({ base_url: config.app.base_url }, 'Config loaded');
  }
  server.log.info({ version: APP_VERSION }, 'App version');

  // Graceful shutdown
  const shutdown = async (signal: string): Promise<void> => {
    server.log.info(`Received ${signal}, shutting down gracefully`);
    await server.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Startup failed:', err);
  process.exit(1);
});

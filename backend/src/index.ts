import { buildServer } from './server.js';
import { loadConfig, loadGitLabToken } from './config/index.js';
import { runMigrations } from './db/migrate.js';

const PORT = parseInt(process.env.PORT ?? '3000', 10);
const HOST = '0.0.0.0';

async function main(): Promise<void> {
  // 1. Load config (required — throws on invalid or missing file)
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    // In development without a config.yaml, warn but continue
    // config is not used for basic health checks in Phase 1
    if (process.env.NODE_ENV === 'production') {
      console.error('FATAL: Failed to load config.yaml:', err);
      process.exit(1);
    } else {
      console.warn('WARNING: config.yaml not found or invalid — running in dev mode without config');
      console.warn(String(err));
    }
  }

  // 2. Load GitLab token (graceful fallback in dev)
  try {
    loadGitLabToken();
    // Token loaded successfully — do not log its value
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

  // 3. Run database migrations
  await runMigrations();

  // 4. Start server
  const server = await buildServer();
  await server.listen({ port: PORT, host: HOST });

  // Suppress config in logs — only log the path, never the values
  if (config) {
    server.log.info({ base_url: config.app.base_url }, 'Config loaded');
  }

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

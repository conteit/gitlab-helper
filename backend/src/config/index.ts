import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';
import { appConfigSchema, type AppConfig } from './schema.js';

/**
 * Load and validate config.yaml.
 * In production, config is mounted at /app/config.yaml.
 * In development, falls back to ./config.yaml relative to cwd.
 * Throws a descriptive error if the file is missing or invalid.
 */
export function loadConfig(configPath?: string): AppConfig {
  const candidates = configPath
    ? [configPath]
    : ['/app/config.yaml', path.join(process.cwd(), 'config.yaml')];

  let rawContent: string | undefined;
  let usedPath: string | undefined;

  for (const candidate of candidates) {
    try {
      rawContent = fs.readFileSync(candidate, 'utf-8');
      usedPath = candidate;
      break;
    } catch {
      // Try next candidate
    }
  }

  if (rawContent === undefined || usedPath === undefined) {
    throw new Error(
      `config.yaml not found. Tried: ${candidates.join(', ')}. ` +
        'Copy config.yaml.example to config.yaml and fill in your values.'
    );
  }

  let parsed: unknown;
  try {
    parsed = yaml.load(rawContent);
  } catch (err) {
    throw new Error(`Failed to parse config.yaml at ${usedPath}: ${String(err)}`);
  }

  const result = appConfigSchema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid config.yaml at ${usedPath}:\n${issues}`);
  }

  const config = result.data;

  // Override LDAP bind credentials from env vars (secrets should not live in config.yaml)
  if (process.env.LDAP_BIND_DN) {
    config.ldap.bind_dn = process.env.LDAP_BIND_DN;
  }
  if (process.env.LDAP_BIND_PASSWORD) {
    config.ldap.bind_password = process.env.LDAP_BIND_PASSWORD;
  }

  return config;
}

/**
 * Load the GitLab API token from a Docker secret file.
 * Reads from /run/secrets/gitlab_token by default, or from the path
 * specified in the GITLAB_TOKEN_FILE environment variable.
 *
 * SECURITY: The token value is NEVER logged. Only the path is logged.
 */
export function loadGitLabToken(): string {
  const secretPath = '/run/secrets/gitlab_token';
  const envPath = process.env.GITLAB_TOKEN_FILE;
  const tokenPath = envPath ?? secretPath;

  try {
    const token = fs.readFileSync(tokenPath, 'utf-8').trim();
    if (!token) {
      throw new Error('Token file exists but is empty');
    }
    return token;
  } catch (err) {
    throw new Error(
      `GitLab token not found at ${tokenPath}. ` +
        'Ensure the Docker secret is mounted or set GITLAB_TOKEN_FILE. ' +
        `Detail: ${String(err)}`
    );
  }
}

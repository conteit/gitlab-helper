import { Client } from 'ldapts';
import pino from 'pino';
import type { AppConfig } from '../config/schema.js';
import { AuthService } from './service.js';

export interface LdapUser {
  username: string;
  displayName: string;
}

type LdapConfig = AppConfig['ldap'];

export interface Logger {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
  error(obj: Record<string, unknown>, msg: string): void;
  debug(obj: Record<string, unknown>, msg: string): void;
}

export class LdapService {
  private config: LdapConfig;
  private authService: AuthService;
  private log: Logger;

  constructor(config: LdapConfig, authService: AuthService, logger?: Logger) {
    this.config = config;
    this.authService = authService;
    this.log = logger ?? pino({ name: 'ldap' });
  }

  /**
   * Authenticate a user against LDAP using the bind-then-search pattern.
   * Returns the user's username and display name on success, or null on any failure.
   * Never throws — returns null on error to prevent account enumeration.
   */
  async authenticate(username: string, password: string): Promise<LdapUser | null> {
    // If LDAP is disabled, always return null
    if (!this.config.enabled) {
      this.log.debug({}, 'LDAP authentication skipped — LDAP is disabled');
      return null;
    }

    const {
      url,
      bind_dn,
      bind_password,
      search_base,
      search_filter,
      username_attribute,
      display_name_attribute,
    } = this.config;

    // All fields are required when enabled
    if (!url || !bind_dn || !bind_password || !search_base || !search_filter) {
      this.log.warn({}, 'LDAP authentication skipped — missing required config fields');
      return null;
    }

    const client = new Client({
      url,
      connectTimeout: 5000,
      timeout: 10000,
    });

    try {
      // Step 1: Bind as service account to search directory
      this.log.debug({ url, bind_dn }, 'LDAP service bind attempt');
      await client.bind(bind_dn, bind_password);
      this.log.debug({}, 'LDAP service bind successful');

      // Step 2: Search for user — escape username to prevent LDAP injection
      const escapedUsername = this.authService.escapeLdapFilter(username);
      const filter = search_filter.replace('{{username}}', escapedUsername);

      this.log.debug({ search_base, filter }, 'LDAP user search');
      const { searchEntries } = await client.search(search_base, {
        scope: 'sub',
        filter,
        attributes: ['dn', username_attribute, display_name_attribute],
      });

      if (searchEntries.length === 0) {
        this.log.warn({ username }, 'LDAP authentication failed — user not found');
        return null;
      }

      const entry = searchEntries[0];
      const userDn = entry.dn;

      // Step 3: Bind as user to validate their password
      this.log.debug({ userDn }, 'LDAP user bind attempt');
      await client.bind(userDn, password);

      this.log.info({ username }, 'LDAP authentication successful');
      return {
        username: String(entry[username_attribute] ?? username),
        displayName: String(entry[display_name_attribute] ?? username),
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.log.error({ username, error: errorMessage }, 'LDAP authentication failed');
      return null;
    } finally {
      try {
        await client.unbind();
      } catch {
        // Ignore unbind errors
      }
    }
  }
}

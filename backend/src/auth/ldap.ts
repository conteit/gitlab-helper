import { Client } from 'ldapts';
import type { AppConfig } from '../config/schema.js';
import { AuthService } from './service.js';

export interface LdapUser {
  username: string;
  displayName: string;
}

type LdapConfig = AppConfig['ldap'];

export class LdapService {
  private config: LdapConfig;
  private authService: AuthService;

  constructor(config: LdapConfig, authService: AuthService) {
    this.config = config;
    this.authService = authService;
  }

  /**
   * Authenticate a user against LDAP using the bind-then-search pattern.
   * Returns the user's username and display name on success, or null on any failure.
   * Never throws — returns null on error to prevent account enumeration.
   */
  async authenticate(username: string, password: string): Promise<LdapUser | null> {
    // If LDAP is disabled, always return null
    if (!this.config.enabled) {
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
      return null;
    }

    const client = new Client({
      url,
      connectTimeout: 5000,
      timeout: 10000,
    });

    try {
      // Step 1: Bind as service account to search directory
      await client.bind(bind_dn, bind_password);

      // Step 2: Search for user — escape username to prevent LDAP injection
      const escapedUsername = this.authService.escapeLdapFilter(username);
      const filter = search_filter.replace('{{username}}', escapedUsername);

      const { searchEntries } = await client.search(search_base, {
        scope: 'sub',
        filter,
        attributes: ['dn', username_attribute, display_name_attribute],
      });

      if (searchEntries.length === 0) return null;

      const entry = searchEntries[0];
      const userDn = entry.dn;

      // Step 3: Bind as user to validate their password
      await client.bind(userDn, password);

      return {
        username: String(entry[username_attribute] ?? username),
        displayName: String(entry[display_name_attribute] ?? username),
      };
    } catch {
      // Return null for all errors — invalid credentials, connection errors, etc.
      // No account enumeration possible.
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

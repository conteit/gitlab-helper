import type { GitLabClient } from '../gitlab/client.js';

/**
 * Stub for Plan 03. Plan 03 replaces this with the full batch cleanup implementation.
 */
export class CleanupExecutor {
  constructor(private readonly gitLabClient: GitLabClient) {}

  abort(): void {
    // no-op until Plan 03
  }
}

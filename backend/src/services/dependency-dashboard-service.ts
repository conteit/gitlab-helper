import { db } from '../db/index.js';
import { auditLog } from '../db/schema.js';
import type { GitLabClient } from '../gitlab/client.js';

const BODY_SIZE_LIMIT = 900_000;

/**
 * Error thrown when the modified issue body would exceed the 900K character limit.
 */
export class BodySizeLimitError extends Error {
  constructor() {
    super(`Issue body would exceed ${BODY_SIZE_LIMIT} character limit after modification`);
    this.name = 'BodySizeLimitError';
  }
}

/**
 * DependencyDashboardService handles safe read-modify-write operations on
 * GitLab Dependency Dashboard issues.
 *
 * Safety properties:
 * - Always re-reads the issue body immediately before writing (inside lock)
 * - Serializes concurrent writes to the same issue via per-issue write lock
 * - Rejects modifications that would produce a body > 900K chars
 * - Writes an audit log entry for every successful unlock operation
 */
export class DependencyDashboardService {
  private readonly writeLocks = new Map<string, Promise<void>>();

  constructor(private readonly gitLabClient: GitLabClient) {}

  /**
   * Serializes async operations on a per-key basis. Any concurrent call with
   * the same key waits for the previous operation to complete before starting.
   */
  private async withIssueLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.writeLocks.get(key) ?? Promise.resolve();

    let resolveRelease!: () => void;
    const release = new Promise<void>((res) => { resolveRelease = res; });

    // Queue: wait for the previous lock holder to finish, then run fn, then release
    const current = previous.then(async () => {
      // Release handled after fn completes (in the outer finally below)
    });

    // We need a slightly different pattern: chain the actual work onto previous
    let result!: T;
    let error: unknown;

    const chain = previous.then(async () => {
      try {
        result = await fn();
      } catch (e) {
        error = e;
      } finally {
        resolveRelease();
      }
    });

    // Store the chain (not the release) so next caller waits on chain completion
    this.writeLocks.set(key, release);

    await chain;

    if (error !== undefined) {
      throw error;
    }

    return result;
  }

  /**
   * Unlocks (ticks checkboxes) for the specified MR IIDs in the Dependency
   * Dashboard issue. Performs re-read inside write lock, enforces 900K ceiling,
   * and writes an audit log entry.
   */
  async unlock(
    projectId: number,
    issueIid: number,
    mrIidsToUnlock: number[],
    userId: number
  ): Promise<{ unlockedCount: number }> {
    const lockKey = `${projectId}:${issueIid}`;

    return this.withIssueLock(lockKey, async () => {
      // 1. Re-read issue body inside lock
      const issue = await this.gitLabClient.get<{ description: string }>(
        `/projects/${projectId}/issues/${issueIid}`
      );

      const originalBody = issue.description ?? '';

      // 2. Tick checkboxes for each specified MR IID
      let unlockedCount = 0;
      let newBody = originalBody;

      for (const mrIid of mrIidsToUnlock) {
        // Match: "- [ ] <!-- rebase-check -->...content...(#IID)" on a single line
        const pattern = new RegExp(
          `(- \\[ \\] <!-- rebase-check -->.*?\\(#${mrIid}\\))`,
          'g'
        );
        const updated = newBody.replace(pattern, (match) => {
          unlockedCount++;
          return match.replace('- [ ]', '- [x]');
        });
        newBody = updated;
      }

      // 3. Enforce 900K character ceiling
      if (newBody.length > BODY_SIZE_LIMIT) {
        throw new BodySizeLimitError();
      }

      // 4. Write updated body to GitLab
      await this.gitLabClient.put(
        `/projects/${projectId}/issues/${issueIid}`,
        { description: newBody }
      );

      // 5. Write audit log
      db.insert(auditLog).values({
        user_id: userId,
        action: 'dependency_dashboard_unlock',
        detail: JSON.stringify({
          project_id: projectId,
          issue_iid: issueIid,
          mr_iids_unlocked: mrIidsToUnlock,
        }),
      }).run();

      return { unlockedCount };
    });
  }
}

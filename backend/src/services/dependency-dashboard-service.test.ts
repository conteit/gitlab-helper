import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests for DependencyDashboardService
// Tests cover: unlock re-reads inside lock, ticks checkboxes, 900K ceiling,
// audit log, and concurrency serialization
// ─────────────────────────────────────────────────────────────────────────────

// Mock the db module
vi.mock('../db/index.js', () => ({
  db: {
    insert: vi.fn(),
  },
}));

import { db } from '../db/index.js';
import { DependencyDashboardService } from './dependency-dashboard-service.js';
import type { GitLabClient } from '../gitlab/client.js';

const mockDb = vi.mocked(db);

function makeGitLabClient(): GitLabClient {
  return {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
    graphql: vi.fn(),
  } as unknown as GitLabClient;
}

// A minimal Dependency Dashboard body with a Rate Limited section
const SAMPLE_BODY = `# Dependency Dashboard

## Rate Limited

These updates are currently rate limited.

- [ ] <!-- rebase-check -->**Merge Request**: [Update lodash](http://gitlab.example.com/mr/101) (#101)
- [ ] <!-- rebase-check -->**Merge Request**: [Update axios](http://gitlab.example.com/mr/202) (#202)
- [ ] <!-- rebase-check -->**Merge Request**: [Update react](http://gitlab.example.com/mr/303) (#303)

## Open

Nothing here.
`;

describe('DependencyDashboardService', () => {
  let client: GitLabClient;
  let service: DependencyDashboardService;

  beforeEach(() => {
    vi.clearAllMocks();
    client = makeGitLabClient();
    service = new DependencyDashboardService(client);

    // Default db.insert mock — chain: insert().values().run()
    const runMock = vi.fn();
    const valuesMock = vi.fn().mockReturnValue({ run: runMock });
    (mockDb.insert as ReturnType<typeof vi.fn>).mockReturnValue({ values: valuesMock });
  });

  // ── Re-read before write ───────────────────────────────────────────────────

  it('re-reads issue body from GitLab before writing (get called before put)', async () => {
    const calls: string[] = [];

    vi.mocked(client.get).mockImplementation(async () => {
      calls.push('get');
      return { description: SAMPLE_BODY };
    });

    vi.mocked(client.put).mockImplementation(async () => {
      calls.push('put');
      return {};
    });

    await service.unlock(10, 5, [101], 1);

    expect(calls[0]).toBe('get');
    expect(calls[1]).toBe('put');
    expect(vi.mocked(client.get)).toHaveBeenCalledWith('/projects/10/issues/5');
  });

  // ── Checkbox ticking ───────────────────────────────────────────────────────

  it('ticks checkboxes for specified MR IIDs only', async () => {
    vi.mocked(client.get).mockResolvedValue({ description: SAMPLE_BODY });

    let capturedBody: string | undefined;
    vi.mocked(client.put).mockImplementation(async (_path, body) => {
      capturedBody = (body as { description: string }).description;
      return {};
    });

    const result = await service.unlock(10, 5, [101, 303], 1);

    expect(result.unlockedCount).toBe(2);
    expect(capturedBody).toContain('- [x] <!-- rebase-check -->**Merge Request**: [Update lodash](http://gitlab.example.com/mr/101) (#101)');
    expect(capturedBody).toContain('- [x] <!-- rebase-check -->**Merge Request**: [Update react](http://gitlab.example.com/mr/303) (#303)');
    // MR 202 was NOT in the list — must remain unchecked
    expect(capturedBody).toContain('- [ ] <!-- rebase-check -->**Merge Request**: [Update axios](http://gitlab.example.com/mr/202) (#202)');
  });

  it('returns unlockedCount = 0 when no MR IIDs match', async () => {
    vi.mocked(client.get).mockResolvedValue({ description: SAMPLE_BODY });
    vi.mocked(client.put).mockResolvedValue({});

    const result = await service.unlock(10, 5, [999], 1);

    expect(result.unlockedCount).toBe(0);
  });

  // ── 900K ceiling ──────────────────────────────────────────────────────────

  it('rejects with error when modified body would exceed 900K chars', async () => {
    // Build a description that is already close to the limit
    const bigBody = 'x'.repeat(900_001);
    vi.mocked(client.get).mockResolvedValue({ description: bigBody });

    await expect(service.unlock(10, 5, [101], 1)).rejects.toThrow();

    // put must NOT have been called
    expect(vi.mocked(client.put)).not.toHaveBeenCalled();
  });

  // ── Audit log ─────────────────────────────────────────────────────────────

  it('writes audit log entry with correct action type and detail', async () => {
    vi.mocked(client.get).mockResolvedValue({ description: SAMPLE_BODY });
    vi.mocked(client.put).mockResolvedValue({});

    const runMock = vi.fn();
    const valuesMock = vi.fn().mockReturnValue({ run: runMock });
    (mockDb.insert as ReturnType<typeof vi.fn>).mockReturnValue({ values: valuesMock });

    await service.unlock(10, 5, [101, 202], 42);

    expect(mockDb.insert).toHaveBeenCalled();
    const insertedValues = valuesMock.mock.calls[0][0] as Record<string, unknown>;
    expect(insertedValues.action).toBe('dependency_dashboard_unlock');
    expect(insertedValues.user_id).toBe(42);

    const detail = JSON.parse(insertedValues.detail as string) as Record<string, unknown>;
    expect(detail.project_id).toBe(10);
    expect(detail.issue_iid).toBe(5);
    expect(detail.mr_iids_unlocked).toEqual([101, 202]);
  });

  // ── Concurrency serialization ─────────────────────────────────────────────

  it('serializes concurrent unlock calls to the same issue', async () => {
    const order: number[] = [];

    let resolveFirst!: () => void;
    const firstGetPromise = new Promise<void>((res) => { resolveFirst = res; });

    let callIndex = 0;
    vi.mocked(client.get).mockImplementation(async () => {
      const idx = ++callIndex;
      if (idx === 1) {
        // First call: wait until we allow it to proceed
        await firstGetPromise;
      }
      order.push(idx);
      return { description: SAMPLE_BODY };
    });

    vi.mocked(client.put).mockResolvedValue({});

    // Start two concurrent unlock calls to the same issue
    const p1 = service.unlock(10, 5, [101], 1);
    const p2 = service.unlock(10, 5, [202], 1);

    // Allow first to proceed now
    resolveFirst();

    await Promise.all([p1, p2]);

    // Both calls should complete; the second should have run after the first
    expect(order).toEqual([1, 2]);
  });
});

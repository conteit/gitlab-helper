import { beforeEach, describe, expect, test, vi } from 'vitest';
import { CleanupExecutor } from './cleanup-executor.js';
import type { GitLabClient } from '../gitlab/client.js';

function makeMockGitLabClient(): GitLabClient {
  return {
    graphql: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
  } as unknown as GitLabClient;
}

describe('CleanupExecutor — isActive / getActiveCleanupContext', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
  });

  test('isActive() returns false when no cleanup is running', () => {
    expect(executor.isActive()).toBe(false);
  });

  test('getActiveCleanupContext() returns null when idle', () => {
    expect(executor.getActiveCleanupContext()).toBeNull();
  });

  test('isActive() returns true while a cleanup is running', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    // Slow response — keeps executor in active state during check
    let resolveGraphql!: () => void;
    graphqlMock.mockImplementation(
      () => new Promise<void>((resolve) => { resolveGraphql = resolve; })
    );

    const startPromise = executor.start({
      projectId: 1,
      projectName: 'test-project',
      artifactIds: [10, 20],
      startedBy: 99,
      batchSize: 2,
      interBatchDelayMs: 0,
    });

    // Give the event loop a tick so start() can set activeCleanup
    await new Promise((r) => setTimeout(r, 0));
    expect(executor.isActive()).toBe(true);

    resolveGraphql();
    await startPromise;
  });

  test('getActiveCleanupContext() returns context while active', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    let resolveGraphql!: () => void;
    graphqlMock.mockImplementation(
      () => new Promise<void>((resolve) => { resolveGraphql = resolve; })
    );

    const startPromise = executor.start({
      projectId: 42,
      projectName: 'my-project',
      artifactIds: [1],
      startedBy: 7,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    await new Promise((r) => setTimeout(r, 0));
    const ctx = executor.getActiveCleanupContext();
    expect(ctx).not.toBeNull();
    expect(ctx!.projectId).toBe(42);
    expect(ctx!.projectName).toBe('my-project');
    expect(ctx!.startedBy).toBe(7);
    expect(ctx!.startedAt).toBeInstanceOf(Date);

    resolveGraphql();
    await startPromise;
  });
});

describe('CleanupExecutor — concurrency guard', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
  });

  test('start() while active throws Error("Cleanup already active")', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    let resolveGraphql!: () => void;
    graphqlMock.mockImplementation(
      () => new Promise<void>((resolve) => { resolveGraphql = resolve; })
    );

    const firstStart = executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    await new Promise((r) => setTimeout(r, 0));

    await expect(
      executor.start({
        projectId: 2,
        projectName: 'other',
        artifactIds: [2],
        startedBy: 1,
        batchSize: 1,
        interBatchDelayMs: 0,
      })
    ).rejects.toThrow('Cleanup already active');

    resolveGraphql();
    await firstStart;
  });
});

describe('CleanupExecutor — finally-block cleanup', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
  });

  test('isActive() is false after successful completion', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    graphqlMock.mockResolvedValue({
      bulkDestroyJobArtifacts: { destroyedCount: 1, destroyedIds: ['gid://gitlab/Ci::JobArtifact/1'], errors: [] },
    });

    await executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    expect(executor.isActive()).toBe(false);
    expect(executor.getActiveCleanupContext()).toBeNull();
  });

  test('isActive() is false after execution error', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    graphqlMock.mockRejectedValue(new Error('Network error'));

    await executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    expect(executor.isActive()).toBe(false);
  });
});

describe('CleanupExecutor — abort', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
  });

  test('abort() when no cleanup active returns false', () => {
    expect(executor.abort()).toBe(false);
  });

  test('abort() when active returns true and isActive becomes false after loop ends', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    let resolveGraphql!: () => void;
    graphqlMock.mockImplementation(
      () => new Promise<void>((resolve) => { resolveGraphql = resolve; })
    );

    const startPromise = executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1, 2, 3, 4],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    await new Promise((r) => setTimeout(r, 0));
    const abortResult = executor.abort();
    expect(abortResult).toBe(true);

    resolveGraphql();
    await startPromise;
    expect(executor.isActive()).toBe(false);
  });

  test('abort() stops batch loop before processing remaining batches', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;

    let batchCount = 0;
    let firstBatchResolve!: () => void;

    // First batch blocks until we manually resolve it (giving us control to call abort first)
    graphqlMock.mockImplementation(async () => {
      batchCount++;
      if (batchCount === 1) {
        await new Promise<void>((resolve) => { firstBatchResolve = resolve; });
      }
      return {
        bulkDestroyJobArtifacts: { destroyedCount: 1, destroyedIds: [], errors: [] },
      };
    });

    const startPromise = executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1, 2, 3, 4, 5, 6],
      startedBy: 1,
      batchSize: 2,
      interBatchDelayMs: 0,
    });

    // Wait for first batch to start (firstBatchResolve will be set)
    await new Promise((r) => setTimeout(r, 0));
    // Abort while first batch is in-flight
    executor.abort();
    // Let first batch complete
    firstBatchResolve!();

    await startPromise;

    // Abort check fires before second batch — only 1 batch processed
    expect(batchCount).toBe(1);
  });
});

describe('CleanupExecutor — SSE client subscribe/unsubscribe', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
  });

  test('subscribed client receives broadcast events', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    graphqlMock.mockResolvedValue({
      bulkDestroyJobArtifacts: { destroyedCount: 2, destroyedIds: [], errors: [] },
    });

    const receivedEvents: Array<{ eventName: string; data: unknown }> = [];
    const mockClient = {
      sendEvent: vi.fn((eventName: string, data: unknown) => {
        receivedEvents.push({ eventName, data });
        return true;
      }),
      close: vi.fn(),
    };

    executor.subscribe(mockClient);

    await executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1, 2],
      startedBy: 1,
      batchSize: 2,
      interBatchDelayMs: 0,
    });

    // Should have received batch:progress and cleanup:complete
    const eventNames = receivedEvents.map((e) => e.eventName);
    expect(eventNames).toContain('batch:progress');
    expect(eventNames).toContain('cleanup:complete');
  });

  test('unsubscribed client does not receive events', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    graphqlMock.mockResolvedValue({
      bulkDestroyJobArtifacts: { destroyedCount: 1, destroyedIds: [], errors: [] },
    });

    const sendEventMock = vi.fn(() => true);
    const mockClient = {
      sendEvent: sendEventMock,
      close: vi.fn(),
    };

    executor.subscribe(mockClient);
    executor.unsubscribe(mockClient);

    await executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    expect(sendEventMock).not.toHaveBeenCalled();
  });

  test('client.close() is called after terminal cleanup:complete event', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    graphqlMock.mockResolvedValue({
      bulkDestroyJobArtifacts: { destroyedCount: 1, destroyedIds: [], errors: [] },
    });

    const closeMock = vi.fn();
    const mockClient = {
      sendEvent: vi.fn(() => true),
      close: closeMock,
    };

    executor.subscribe(mockClient);

    await executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    expect(closeMock).toHaveBeenCalledOnce();
  });

  test('client that returns false from sendEvent is evicted', async () => {
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;
    graphqlMock.mockResolvedValue({
      bulkDestroyJobArtifacts: { destroyedCount: 1, destroyedIds: [], errors: [] },
    });

    let callCount = 0;
    const badClient = {
      sendEvent: vi.fn(() => {
        callCount++;
        return false; // signals disconnected
      }),
      close: vi.fn(),
    };

    const goodClient = {
      sendEvent: vi.fn(() => true),
      close: vi.fn(),
    };

    executor.subscribe(badClient);
    executor.subscribe(goodClient);

    await executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    // badClient was evicted after first false return — should only be called once
    expect(badClient.sendEvent).toHaveBeenCalledOnce();
    // goodClient received all events
    expect(goodClient.sendEvent.mock.calls.length).toBeGreaterThan(0);
  });
});

describe('CleanupExecutor — rate limiting with exponential backoff', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('broadcasts rate:limited event on 429 and retries after backoff', async () => {
    const { GitLabApiError } = await import('../gitlab/client.js');
    const graphqlMock = client.graphql as ReturnType<typeof vi.fn>;

    // First call returns 429, second succeeds
    graphqlMock
      .mockRejectedValueOnce(new GitLabApiError(429, 'Too Many Requests'))
      .mockResolvedValueOnce({
        bulkDestroyJobArtifacts: { destroyedCount: 1, destroyedIds: [], errors: [] },
      });

    const receivedEvents: string[] = [];
    const mockClient = {
      sendEvent: vi.fn((name: string) => { receivedEvents.push(name); return true; }),
      close: vi.fn(),
    };
    executor.subscribe(mockClient);

    const startPromise = executor.start({
      projectId: 1,
      projectName: 'project',
      artifactIds: [1],
      startedBy: 1,
      batchSize: 1,
      interBatchDelayMs: 0,
    });

    // Advance time past the first backoff delay (1000ms)
    await vi.runAllTimersAsync();

    await startPromise;

    expect(receivedEvents).toContain('rate:limited');
    expect(receivedEvents).toContain('cleanup:complete');
    expect(graphqlMock).toHaveBeenCalledTimes(2);
  });
});

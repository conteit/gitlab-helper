import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CleanupExecutor } from './cleanup-executor.js';
import type { GitLabClient } from '../gitlab/client.js';

function makeMockGitLabClient(): GitLabClient {
  return {
    graphql: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as GitLabClient;
}

const DEFAULT_PARAMS = {
  projectId: 1,
  projectName: 'test-project',
  jobIds: [100],
  startedBy: 1,
  interBatchDelayMs: 0,
} as const;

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
    const deleteMock = client.delete as ReturnType<typeof vi.fn>;
    let resolveDelete!: () => void;
    deleteMock.mockImplementation(() => new Promise<void>((resolve) => { resolveDelete = resolve; }));

    const startPromise = executor.start({ ...DEFAULT_PARAMS });

    await new Promise((r) => setTimeout(r, 10));
    expect(executor.isActive()).toBe(true);

    resolveDelete();
    await startPromise;
  });

  test('getActiveCleanupContext() returns context while active', async () => {
    const deleteMock = client.delete as ReturnType<typeof vi.fn>;
    let resolveDelete!: () => void;
    deleteMock.mockImplementation(() => new Promise<void>((resolve) => { resolveDelete = resolve; }));

    const startPromise = executor.start({
      projectId: 42,
      projectName: 'my-project',
      jobIds: [100],
      startedBy: 7,
      interBatchDelayMs: 0,
    });

    await new Promise((r) => setTimeout(r, 10));
    const ctx = executor.getActiveCleanupContext();
    expect(ctx).not.toBeNull();
    expect(ctx!.projectId).toBe(42);
    expect(ctx!.projectName).toBe('my-project');
    expect(ctx!.startedBy).toBe(7);
    expect(ctx!.startedAt).toBeInstanceOf(Date);

    resolveDelete();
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
    const deleteMock = client.delete as ReturnType<typeof vi.fn>;
    let resolveDelete!: () => void;
    deleteMock.mockImplementation(() => new Promise<void>((resolve) => { resolveDelete = resolve; }));

    const firstStart = executor.start({ ...DEFAULT_PARAMS });

    await new Promise((r) => setTimeout(r, 10));

    await expect(
      executor.start({ ...DEFAULT_PARAMS, projectId: 2, projectName: 'other' })
    ).rejects.toThrow('Cleanup already active');

    resolveDelete();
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
    await executor.start({ ...DEFAULT_PARAMS });
    expect(executor.isActive()).toBe(false);
    expect(executor.getActiveCleanupContext()).toBeNull();
  });

  test('isActive() is false after execution error', async () => {
    (client.delete as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network error'));
    await executor.start({ ...DEFAULT_PARAMS });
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
    const deleteMock = client.delete as ReturnType<typeof vi.fn>;
    let resolveDelete!: () => void;
    deleteMock.mockImplementation(() => new Promise<void>((resolve) => { resolveDelete = resolve; }));

    const startPromise = executor.start({
      ...DEFAULT_PARAMS,
      jobIds: [100, 200, 300, 400],
    });

    await new Promise((r) => setTimeout(r, 10));
    const abortResult = executor.abort();
    expect(abortResult).toBe(true);

    resolveDelete();
    await startPromise;
    expect(executor.isActive()).toBe(false);
  });

  test('abort() stops loop before processing remaining jobs', async () => {
    const deleteMock = client.delete as ReturnType<typeof vi.fn>;
    let callCount = 0;
    let firstResolve!: () => void;

    deleteMock.mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        await new Promise<void>((resolve) => { firstResolve = resolve; });
      }
    });

    const startPromise = executor.start({
      ...DEFAULT_PARAMS,
      jobIds: [100, 200, 300],
    });

    await new Promise((r) => setTimeout(r, 10));
    executor.abort();
    firstResolve!();

    await startPromise;
    // First job was in-flight when abort was requested, abort checked before second job
    expect(callCount).toBe(1);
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
      ...DEFAULT_PARAMS,
      jobIds: [100, 200],
    });

    const eventNames = receivedEvents.map((e) => e.eventName);
    expect(eventNames).toContain('batch:progress');
    expect(eventNames).toContain('cleanup:complete');
  });

  test('unsubscribed client does not receive events', async () => {
    const sendEventMock = vi.fn(() => true);
    const mockClient = {
      sendEvent: sendEventMock,
      close: vi.fn(),
    };

    executor.subscribe(mockClient);
    executor.unsubscribe(mockClient);

    await executor.start({ ...DEFAULT_PARAMS });

    expect(sendEventMock).not.toHaveBeenCalled();
  });

  test('client.close() is called after terminal cleanup:complete event', async () => {
    const closeMock = vi.fn();
    const mockClient = {
      sendEvent: vi.fn(() => true),
      close: closeMock,
    };

    executor.subscribe(mockClient);

    await executor.start({ ...DEFAULT_PARAMS });

    expect(closeMock).toHaveBeenCalledOnce();
  });

  test('client that returns false from sendEvent is evicted', async () => {
    const badClient = {
      sendEvent: vi.fn(() => false),
      close: vi.fn(),
    };

    const goodClient = {
      sendEvent: vi.fn(() => true),
      close: vi.fn(),
    };

    executor.subscribe(badClient);
    executor.subscribe(goodClient);

    await executor.start({ ...DEFAULT_PARAMS });

    expect(badClient.sendEvent).toHaveBeenCalledOnce();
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
    const deleteMock = client.delete as ReturnType<typeof vi.fn>;

    deleteMock
      .mockRejectedValueOnce(new GitLabApiError(429, 'Too Many Requests'))
      .mockResolvedValueOnce(undefined);

    const receivedEvents: string[] = [];
    const mockClient = {
      sendEvent: vi.fn((name: string) => { receivedEvents.push(name); return true; }),
      close: vi.fn(),
    };
    executor.subscribe(mockClient);

    const startPromise = executor.start({ ...DEFAULT_PARAMS });

    await vi.runAllTimersAsync();

    await startPromise;

    expect(receivedEvents).toContain('rate:limited');
    expect(receivedEvents).toContain('cleanup:complete');
    expect(deleteMock).toHaveBeenCalledTimes(2);
  });
});

describe('CleanupExecutor — 404 handling', () => {
  let client: GitLabClient;
  let executor: CleanupExecutor;

  beforeEach(() => {
    client = makeMockGitLabClient();
    executor = new CleanupExecutor(client);
  });

  test('404 response counts as skipped (artifacts already gone)', async () => {
    const { GitLabApiError } = await import('../gitlab/client.js');
    (client.delete as ReturnType<typeof vi.fn>).mockRejectedValue(new GitLabApiError(404, 'Not Found'));

    const receivedEvents: Array<{ eventName: string; data: unknown }> = [];
    const mockClient = {
      sendEvent: vi.fn((eventName: string, data: unknown) => {
        receivedEvents.push({ eventName, data });
        return true;
      }),
      close: vi.fn(),
    };
    executor.subscribe(mockClient);

    await executor.start({ ...DEFAULT_PARAMS });

    const complete = receivedEvents.find((e) => e.eventName === 'cleanup:complete');
    expect(complete).toBeDefined();
    const data = complete!.data as { totalSkipped: number; totalConfirmed: number };
    expect(data.totalSkipped).toBe(1);
    expect(data.totalConfirmed).toBe(0);
  });
});

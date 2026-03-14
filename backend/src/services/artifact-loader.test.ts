import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ArtifactLoader } from './artifact-loader.js';
import { GitLabApiError } from '../gitlab/client.js';
import type { GitLabClient } from '../gitlab/client.js';

function makeMockGitLabClient(): GitLabClient {
  return {
    graphql: vi.fn(),
    get: vi.fn(),
    post: vi.fn(),
  } as unknown as GitLabClient;
}

function makeJob(id: number, hasArtifacts = true) {
  return {
    id,
    name: `job-${id}`,
    status: 'success',
    created_at: '2024-01-01T00:00:00.000Z',
    artifacts: hasArtifacts ? [{ file_type: 'archive', size: 1000, filename: 'artifacts.zip' }] : [],
    artifacts_file: hasArtifacts ? { filename: 'artifacts.zip', size: 1000 } : null,
  };
}

describe('ArtifactLoader.getProjectJobs', () => {
  let client: GitLabClient;
  let loader: ArtifactLoader;

  beforeEach(() => {
    client = makeMockGitLabClient();
    loader = new ArtifactLoader(client);
  });

  test('single-page result (< 100 jobs) yields one batch then stops', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    const jobs = Array.from({ length: 50 }, (_, i) => makeJob(100 - i));
    getMock.mockResolvedValueOnce(jobs);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(42)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(50);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith(
      '/projects/42/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc'
    );
  });

  test('multi-page result yields two batches with correct keyset cursor', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    const firstPage = Array.from({ length: 100 }, (_, i) => makeJob(1000 - i));
    const secondPage = Array.from({ length: 50 }, (_, i) => makeJob(900 - i));
    getMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(secondPage);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(7)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(100);
    expect(batches[1]).toHaveLength(50);
    expect(getMock).toHaveBeenCalledTimes(2);
    // Second page uses id_before cursor = last ID of first page = 1000 - 99 = 901
    const lastIdFirstPage = firstPage[firstPage.length - 1].id;
    expect(getMock).toHaveBeenNthCalledWith(
      2,
      `/projects/7/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&id_before=${lastIdFirstPage}`
    );
  });

  test('jobs with no artifacts are filtered out of yielded batches', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    const jobs = [
      makeJob(10, true),
      makeJob(9, false),
      makeJob(8, true),
      makeJob(7, false),
    ];
    getMock.mockResolvedValueOnce(jobs);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(5)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(2);
    const batchIds = (batches[0] as Array<{ id: number }>).map((j) => j.id);
    expect(batchIds).toEqual([10, 8]);
  });

  test('all jobs in batch have no artifacts — batch is not yielded but pagination continues', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    // First page: 100 jobs all with no artifacts (full page so pagination continues)
    const firstPage = Array.from({ length: 100 }, (_, i) => makeJob(1000 - i, false));
    // Second page: 2 jobs with artifacts
    const secondPage = [makeJob(50, true), makeJob(49, true)];
    getMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(secondPage);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(3)) {
      batches.push(batch);
    }

    // First page yields nothing (all filtered), second page yields 2 jobs
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(2);
    expect(getMock).toHaveBeenCalledTimes(2);
  });

  test('GitLabApiError from client propagates to caller', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    getMock.mockRejectedValueOnce(new GitLabApiError(404, 'Project not found'));

    await expect(async () => {
      for await (const _batch of loader.getProjectJobs(999)) {
        // should not reach here
      }
    }).rejects.toThrow(GitLabApiError);
  });

  test('empty response from single call stops iteration', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    getMock.mockResolvedValueOnce([]);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(1)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(0);
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});

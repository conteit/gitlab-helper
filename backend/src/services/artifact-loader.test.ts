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

const BASE_PATH = '/projects/42/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&scope[]=success&scope[]=failed';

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
    expect(getMock).toHaveBeenCalledWith(BASE_PATH);
  });

  test('multi-page result yields two batches with correct keyset cursor', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    const firstPage = Array.from({ length: 100 }, (_, i) => makeJob(1000 - i));
    const secondPage = Array.from({ length: 50 }, (_, i) => makeJob(900 - i));
    getMock.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(secondPage);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(42)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(100);
    expect(batches[1]).toHaveLength(50);
    expect(getMock).toHaveBeenCalledTimes(2);
    const lastIdFirstPage = firstPage[firstPage.length - 1].id;
    expect(getMock).toHaveBeenNthCalledWith(
      2,
      `${BASE_PATH}&id_before=${lastIdFirstPage}`
    );
  });

  test('uses scope=artifacts to only fetch jobs with artifacts from GitLab', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    getMock.mockResolvedValueOnce([makeJob(1)]);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(42)) {
      batches.push(batch);
    }

    expect(getMock).toHaveBeenCalledWith(expect.stringContaining('scope[]=success&scope[]=failed'));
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
    for await (const batch of loader.getProjectJobs(42)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(2);
    const batchIds = (batches[0] as Array<{ id: number }>).map((j) => j.id);
    expect(batchIds).toEqual([10, 8]);
  });

  test('iterates through all pages without artificial cap', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    // 3 full pages + 1 partial = 4 pages total
    for (let i = 0; i < 3; i++) {
      const page = Array.from({ length: 100 }, (_, j) => makeJob(10000 - i * 100 - j));
      getMock.mockResolvedValueOnce(page);
    }
    getMock.mockResolvedValueOnce(Array.from({ length: 30 }, (_, j) => makeJob(100 - j)));

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(42)) {
      batches.push(batch);
    }

    expect(getMock).toHaveBeenCalledTimes(4);
    expect(batches).toHaveLength(4);
  });

  test('GitLabApiError from client propagates to caller', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    getMock.mockRejectedValueOnce(new GitLabApiError(404, 'Project not found'));

    await expect(async () => {
      for await (const _batch of loader.getProjectJobs(42)) {
        // should not reach here
      }
    }).rejects.toThrow(GitLabApiError);
  });

  test('empty response from single call stops iteration', async () => {
    const getMock = client.get as ReturnType<typeof vi.fn>;
    getMock.mockResolvedValueOnce([]);

    const batches: unknown[][] = [];
    for await (const batch of loader.getProjectJobs(42)) {
      batches.push(batch);
    }

    expect(batches).toHaveLength(0);
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});

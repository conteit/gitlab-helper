import type { GitLabClient } from '../gitlab/client.js';

export interface GitLabJobArtifact {
  file_type: string;
  size: number;
  filename: string;
}

export interface GitLabJob {
  id: number;
  name: string;
  status: string;
  created_at: string;
  artifacts: GitLabJobArtifact[];
  artifacts_file: { filename: string; size: number } | null;
}

export class ArtifactLoader {
  constructor(private readonly gitLabClient: GitLabClient) {}

  async *getProjectJobs(projectId: number): AsyncGenerator<GitLabJob[]> {
    let cursor: number | null = null;
    let hasMore = true;

    while (hasMore) {
      // Use scope=artifacts to only fetch jobs that have artifacts —
      // avoids downloading 40k+ jobs just to filter client-side
      const base = `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&scope=artifacts`;
      const path = cursor ? `${base}&id_before=${cursor}` : base;

      const jobs: GitLabJob[] = await this.gitLabClient.get(path);

      if (jobs.length > 0) {
        yield jobs;
      }

      hasMore = jobs.length === 100;
      if (hasMore) {
        cursor = jobs[jobs.length - 1].id;
      }
    }
  }
}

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
      const path = cursor
        ? `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&id_before=${cursor}`
        : `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc`;

      const jobs: GitLabJob[] = await this.gitLabClient.get(path);

      // Filter out jobs with no artifacts
      const withArtifacts = jobs.filter(
        (j) => j.artifacts.length > 0 || j.artifacts_file !== null
      );

      if (withArtifacts.length > 0) {
        yield withArtifacts;
      }

      hasMore = jobs.length === 100;
      if (hasMore) {
        cursor = jobs[jobs.length - 1].id;
      }
    }
  }
}

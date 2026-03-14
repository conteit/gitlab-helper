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

  /**
   * Yields batches of jobs that have artifacts for the given project.
   *
   * Only fetches jobs with status success/failed (running/pending/created
   * jobs cannot have artifacts). Results stream progressively — the frontend
   * renders each batch as it arrives.
   */
  async *getProjectJobs(projectId: number): AsyncGenerator<GitLabJob[]> {
    let cursor: number | null = null;
    let hasMore = true;

    while (hasMore) {
      // scope[]=success&scope[]=failed skips running/pending/created jobs
      // which cannot have artifacts, significantly reducing the result set
      const base = `/projects/${projectId}/jobs?per_page=100&pagination=keyset&order_by=id&sort=desc&scope[]=success&scope[]=failed`;
      const path = cursor ? `${base}&id_before=${cursor}` : base;

      const jobs: GitLabJob[] = await this.gitLabClient.get(path);

      // Filter out jobs with no reclaimable artifacts
      const withArtifacts = jobs.filter((j) => {
        const artifactSize = j.artifacts.reduce((sum, a) => sum + a.size, 0);
        const fileSize = j.artifacts_file?.size ?? 0;
        return Math.max(artifactSize, fileSize) > 0;
      });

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
